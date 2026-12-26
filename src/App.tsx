import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardList, RefreshCw, Route as RouteIcon } from 'lucide-react';
import type { Depot, DepotOption, Order, Plan, ProgressState, Settings } from './types';
import {
  DEFAULT_SETTINGS,
  SAMPLE_META,
  createSampleDepot,
  createSampleDepots,
  createSampleOrders,
} from './data/sample';
import {
  buildEstimatedPath,
  buildInputSignature,
  buildPlan,
  groupOrdersForGeocode,
  groupOrdersIntoStops,
} from './lib/planner';
import {
  PlanCancelledError,
  buildRealPlan,
  countGroupsToGeocode,
  geocodeSelection,
  type GeoFailure,
} from './lib/runner';
import {
  DEFAULT_AMAP_KEY,
  clearAppState,
  clearGeocodeCache,
  loadAmapConfig,
  loadAppState,
  saveAmapConfig,
  saveAppState,
  type AppTab,
} from './lib/storage';
import { parseOrderFileFromBrowser } from './lib/importer';
import { exportPlanWorkbook } from './lib/export';
import { Header } from './components/Header';
import { EmptyState } from './components/EmptyState';
import { SummaryBar } from './components/SummaryBar';
import { PlanSettings } from './components/PlanSettings';
import { MapPanel, type MapFocus } from './components/MapPanel';
import { RouteDetail } from './components/RouteDetail';
import { PlanRail } from './components/PlanRail';
import { LoadingSheets } from './components/LoadingSheets';
import { OrdersTable } from './components/OrdersTable';
import { PlanPlaceholder } from './components/PlanPlaceholder';
import { PrintSheets, type PrintJob } from './components/PrintSheets';
import { SettingsModal } from './components/SettingsModal';
import { OrderEditModal } from './components/OrderEditModal';
import { GeoFailureModal } from './components/GeoFailureModal';
import { ConfirmModal, type ConfirmRequest } from './components/Modal';
import { ProgressOverlay, ToastStack, type ToastItem } from './components/Overlays';

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function hasDemoCoords(o: Order): boolean {
  return (
    o.coordSource === 'demo' &&
    typeof o.lng === 'number' &&
    typeof o.lat === 'number' &&
    Number.isFinite(o.lng) &&
    Number.isFinite(o.lat)
  );
}

export default function App() {
  const [boot] = useState(() => loadAppState());

  const [orders, setOrders] = useState<Order[]>(() => boot?.orders ?? []);
  const [depots, setDepots] = useState<DepotOption[]>(() => boot?.depots ?? []);
  const [depot, setDepot] = useState<Depot | null>(() => boot?.depot ?? null);
  const [depotOptionId, setDepotOptionId] = useState<string | null>(() => {
    const list = boot?.depots ?? [];
    if (!list.length) return null;
    const match = list.find((d) => d.name === boot?.depot?.name && d.address === boot?.depot?.address);
    return match?.id ?? list[0].id;
  });
  const [settings, setSettings] = useState<Settings>(() => ({ ...DEFAULT_SETTINGS, ...(boot?.settings ?? {}) }));
  const [plan, setPlan] = useState<Plan | null>(() => boot?.plan ?? null);
  const [importSource, setImportSource] = useState<'sample' | 'file' | null>(() => boot?.importSource ?? null);
  const [activeTab, setActiveTab] = useState<AppTab>(() => boot?.activeTab ?? 'plan');
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(() => boot?.selectedRouteId ?? null);
  const [loadingVehicleId, setLoadingVehicleId] = useState<string>(() => boot?.plan?.routes[0]?.id ?? '');
  const [mapFilter, setMapFilter] = useState<string>('all');
  const [selectedStopKey, setSelectedStopKey] = useState<string | null>(null);
  const [mapFocus, setMapFocus] = useState<MapFocus>({ kind: 'all', nonce: 0 });
  const [amapKey, setAmapKey] = useState<string>(() => loadAmapConfig().key);

  const [progress, setProgress] = useState<ProgressState | null>(null);
  const [failures, setFailures] = useState<GeoFailure[] | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);

  const jobRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const toastSeq = useRef(0);
  const tabMounted = useRef(false);
  const busy = progress !== null;

  /* --------------------------------- toasts --------------------------------- */
  const dismissToast = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  const pushToast = useCallback((kind: ToastItem['kind'], message: string) => {
    const id = ++toastSeq.current;
    setToasts((t) => [...t.slice(-2), { id, kind, message }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 7000 : 4600);
  }, []);

  /* -------------------------------- persistence ------------------------------ */
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveAppState({
        version: 1,
        orders,
        depots,
        depot,
        settings,
        plan,
        importSource,
        activeTab,
        selectedRouteId,
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [orders, depots, depot, settings, plan, importSource, activeTab, selectedRouteId]);

  /* --------------------------- keep selection in sync ------------------------ */
  const planId = plan?.id ?? null;
  useEffect(() => {
    if (!plan) {
      setSelectedRouteId(null);
      setSelectedStopKey(null);
      return;
    }
    setSelectedRouteId((prev) => (prev && plan.routes.some((r) => r.id === prev) ? prev : (plan.routes[0]?.id ?? null)));
    setLoadingVehicleId((prev) =>
      prev === 'all' || (prev && plan.routes.some((r) => r.id === prev)) ? prev : (plan.routes[0]?.id ?? 'all'),
    );
    setMapFilter('all');
    setSelectedStopKey(null);
    setMapFocus((f) => ({ kind: 'all', nonce: f.nonce + 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId]);

  /* ------------------------------ scroll to top ----------------------------- */
  useEffect(() => {
    if (!tabMounted.current) {
      tabMounted.current = true;
      return;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeTab]);

  /* -------------------------------- derived --------------------------------- */
  const dirty = useMemo(() => {
    if (!plan) return false;
    return buildInputSignature(orders, depot, settings) !== plan.inputSignature;
  }, [orders, depot, settings, plan]);

  const selectedOrders = useMemo(() => orders.filter((o) => o.selected), [orders]);
  const selectedCount = selectedOrders.length;
  const poolStats = useMemo(() => {
    const groups = groupOrdersForGeocode(orders.filter((o) => o.selected));
    return {
      stopCount: groups.length,
      selectedVolume: round3(groups.reduce((s, g) => s + g.orders.reduce((x, o) => x + (Number(o.volume) || 0), 0), 0)),
    };
  }, [orders]);

  const activeRoute = useMemo(() => {
    if (!plan) return null;
    return plan.routes.find((r) => r.id === selectedRouteId) ?? plan.routes[0] ?? null;
  }, [plan, selectedRouteId]);

  const editingOrder = useMemo(
    () => (editingUid ? (orders.find((o) => o.uid === editingUid) ?? null) : null),
    [orders, editingUid],
  );

  const fallbackPrintIds = useMemo(() => {
    if (!plan) return [];
    if (loadingVehicleId === 'all') return plan.routes.map((r) => r.id);
    return plan.routes.some((r) => r.id === loadingVehicleId) ? [loadingVehicleId] : plan.routes.map((r) => r.id);
  }, [plan, loadingVehicleId]);

  /* ------------------------------ plan builders ----------------------------- */
  const makeDemoPlan = useCallback((ords: Order[], dep: Depot, st: Settings): Plan => {
    if (typeof dep.lng !== 'number' || typeof dep.lat !== 'number') throw new Error('演示集货点缺少坐标');
    const stops = groupOrdersIntoStops(ords);
    if (!stops.length) throw new Error('请至少勾选一个订单');
    const depotInfo = { name: dep.name, address: dep.address, lng: dep.lng, lat: dep.lat };
    const sig = buildInputSignature(ords, dep, st);
    const base = buildPlan({
      stops,
      depot: depotInfo,
      capacity: st.capacity,
      returnToDepot: st.returnToDepot,
      departureTime: st.departureTime,
      serviceMinutes: st.serviceMinutes,
      inputSignature: sig,
      demo: true,
    });
    return {
      ...base,
      routes: base.routes.map((r) => ({
        ...r,
        path: buildEstimatedPath(r.stops, depotInfo, st.returnToDepot),
      })),
    };
  }, []);

  const performLoadSample = useCallback(() => {
    jobRef.current += 1;
    setProgress(null);
    setFailures(null);
    const sampleOrders = createSampleOrders();
    const sampleDepot = createSampleDepot();
    const sampleDepots = createSampleDepots();
    const st: Settings = { ...DEFAULT_SETTINGS };
    try {
      const demoPlan = makeDemoPlan(sampleOrders, sampleDepot, st);
      setOrders(sampleOrders);
      setDepots(sampleDepots);
      setDepotOptionId(sampleDepots[0]?.id ?? null);
      setDepot(sampleDepot);
      setSettings(st);
      setImportSource('sample');
      setPlan(demoPlan);
      setActiveTab('plan');
      pushToast('success', `示例数据已加载：${demoPlan.metrics.orders} 个订单合并为 ${demoPlan.metrics.stops} 站，规划 ${demoPlan.metrics.vehicles} 辆车`);
    } catch (e) {
      pushToast('error', errText(e));
    }
  }, [makeDemoPlan, pushToast]);

  /* ------------------------------- real planning ----------------------------- */
  interface RealPlanOverrides {
    orders?: Order[];
    depotOption?: DepotOption | null;
    existingDepot?: Depot | null;
    settings?: Settings;
  }

  const runRealPlan = async (ov: RealPlanOverrides = {}) => {
    const baseOrders = ov.orders ?? orders;
    const st = ov.settings ?? settings;
    const depotOpt =
      ov.depotOption !== undefined ? ov.depotOption : (depots.find((d) => d.id === depotOptionId) ?? depots[0] ?? null);
    const prevDepot = ov.existingDepot !== undefined ? ov.existingDepot : depot;
    const key = amapKey;

    if (!depotOpt) {
      pushToast('error', '未找到集货点信息，请重新导入报表');
      return;
    }
    if (!baseOrders.some((o) => o.selected)) {
      pushToast('error', '请先勾选要配送的订单');
      return;
    }

    const job = ++jobRef.current;
    const isCancelled = () => jobRef.current !== job;
    const totalGroups = groupOrdersForGeocode(baseOrders).length;
    const needGeo = countGroupsToGeocode(baseOrders);

    setProgress({
      phase: 'geocoding',
      current: 0,
      total: totalGroups,
      label: needGeo ? `准备定位 ${needGeo} 个地址（其余复用已有坐标或缓存）…` : '全部站点已有可用坐标，直接进入路线计算…',
    });

    try {
      const geo = await geocodeSelection({
        orders: baseOrders,
        depotOption: depotOpt,
        existingDepot: prevDepot,
        capacity: st.capacity,
        key,
        isCancelled,
        onProgress: (done, total) => {
          if (jobRef.current !== job) return;
          setProgress((p) =>
            p && p.phase === 'geocoding'
              ? { ...p, current: done, total, label: `正在定位仓库与站点地址（${done}/${total}）…` }
              : p,
          );
        },
      });
      if (job !== jobRef.current || geo.cancelled) return;

      setOrders(geo.orders);
      setDepot(geo.depot);

      if (geo.failures.length) {
        setProgress(null);
        setFailures(geo.failures);
        return;
      }

      const result = await buildRealPlan({
        orders: geo.orders,
        depot: geo.depot,
        settings: st,
        key,
        isCancelled,
        onProgress: (p) => {
          if (jobRef.current === job) setProgress(p);
        },
      });
      if (job !== jobRef.current) return;

      setPlan(result.plan);
      setActiveTab('plan');
      setProgress(null);
      if (result.drivingFailures.length) {
        pushToast(
          'info',
          `方案已生成（${result.plan.metrics.vehicles} 辆车），但 ${result.drivingFailures.length} 处驾车路线未获取，已回退为路网估算`,
        );
      } else {
        pushToast(
          'success',
          `方案已生成：${result.plan.metrics.vehicles} 辆车 · ${result.plan.metrics.stops} 站 · ${result.plan.metrics.orders} 单 · 高德驾车路线`,
        );
      }
      for (const w of geo.warnings) pushToast('info', w);
    } catch (e) {
      if (job !== jobRef.current || e instanceof PlanCancelledError) return;
      setProgress(null);
      pushToast('error', errText(e));
    }
  };

  const handleProgressCancel = () => {
    jobRef.current += 1;
    setProgress(null);
    pushToast('info', '已取消规划，已成功定位的地址会保留在缓存中');
  };

  /* --------------------------------- replan --------------------------------- */
  const handleReplan = () => {
    if (busy) return;
    const selected = orders.filter((o) => o.selected);
    if (!selected.length) {
      pushToast('error', '请先在订单池勾选要配送的订单');
      return;
    }
    const allDemo = selected.every(hasDemoCoords);
    if (allDemo && depot && typeof depot.lng === 'number' && typeof depot.lat === 'number') {
      try {
        const next = makeDemoPlan(orders, depot, settings);
        setPlan(next);
        setActiveTab('plan');
        pushToast('success', `演示方案已更新：${next.routes.length} 辆车 · ${next.metrics.stops} 站`);
      } catch (e) {
        pushToast('error', errText(e));
      }
      return;
    }
    void runRealPlan();
  };

  const handleForceAmap = () => {
    if (busy) return;
    void runRealPlan();
  };

  const handleRetryFailed = () => {
    setFailures(null);
    if (busy) return;
    void runRealPlan();
  };

  const handleSkipFailed = () => {
    if (!failures) return;
    const uids = new Set(failures.filter((f) => f.kind === 'stop').flatMap((f) => f.uids));
    if (!uids.size) return;
    const next = orders.map((o) => (uids.has(o.uid) ? { ...o, selected: false } : o));
    setFailures(null);
    setOrders(next);
    if (next.some((o) => o.selected)) {
      void runRealPlan({ orders: next });
    } else {
      setPlan(null);
      setActiveTab('plan');
      pushToast('info', `已跳过 ${uids.size} 个定位失败的订单，当前没有可规划的订单`);
    }
  };

  /* --------------------------------- import --------------------------------- */
  const performImport = async (file: File) => {
    try {
      const res = await parseOrderFileFromBrowser(file);
      const opt = res.depots[0];
      if (!opt) throw new Error('报表中没有识别到集货点信息');
      jobRef.current += 1;
      const st = settings;
      setOrders(res.orders);
      setDepots(res.depots);
      setDepotOptionId(opt.id);
      setDepot(null);
      setImportSource('file');
      setPlan(null);
      setFailures(null);
      setActiveTab('plan');
      pushToast(
        'info',
        `已读取「${res.fileName}」：${res.orders.length} 个订单${res.skipped ? `（忽略 ${res.skipped} 行）` : ''}，正在用高德定位并规划…`,
      );
      await runRealPlan({ orders: res.orders, depotOption: opt, existingDepot: null, settings: st });
    } catch (e) {
      pushToast('error', errText(e));
    }
  };

  const handleFilePicked = (file: File) => {
    if (busy) {
      pushToast('info', '正在规划中，请先等待完成或取消后再导入');
      return;
    }
    const lower = file.name.toLowerCase();
    if (!/\.(xlsx|xls|csv)$/.test(lower)) {
      pushToast('error', '仅支持 .xlsx / .xls / .csv 文件');
      return;
    }
    if (orders.length > 0) {
      setConfirmReq({
        title: '导入新报表并替换当前数据？',
        message: `导入「${file.name}」将替换当前的 ${orders.length} 个订单与现有路线方案，并调用高德重新定位、规划。本机已保存的当前数据会被覆盖（定位缓存保留）。`,
        confirmLabel: '替换并开始规划',
        onConfirm: () => {
          void performImport(file);
        },
      });
      return;
    }
    void performImport(file);
  };

  const triggerImport = () => {
    if (busy) {
      pushToast('info', '正在规划中，请先等待完成或取消后再导入');
      return;
    }
    fileInputRef.current?.click();
  };

  /* ------------------------------ order editing ----------------------------- */
  const handleToggleOrder = (uid: string) => {
    setOrders((list) => list.map((o) => (o.uid === uid ? { ...o, selected: !o.selected } : o)));
  };

  const handleToggleAll = (selected: boolean) => {
    setOrders((list) => list.map((o) => ({ ...o, selected })));
  };

  const handleOrderSave = (next: Order) => {
    setOrders((list) => list.map((o) => (o.uid === next.uid ? next : o)));
    setEditingUid(null);
    pushToast('success', '订单已更新，重新规划后应用到路线与装车单');
  };

  const handleOrderDelete = (uid: string) => {
    const next = orders.filter((o) => o.uid !== uid);
    setOrders(next);
    setEditingUid(null);
    if (!next.length) {
      jobRef.current += 1;
      setPlan(null);
      setDepots([]);
      setDepot(null);
      setDepotOptionId(null);
      setImportSource(null);
      setActiveTab('plan');
      setProgress(null);
      setFailures(null);
      return;
    }
    pushToast('info', '订单已删除，重新规划后生效');
  };

  /* ---------------------------------- depot --------------------------------- */
  const handleSelectDepot = (id: string) => {
    if (id === depotOptionId) return;
    const opt = depots.find((d) => d.id === id);
    if (!opt) return;
    setDepotOptionId(id);
    setDepot({ name: opt.name, address: opt.address, phone: opt.phone, source: 'unset' });
    pushToast('info', `已切换集货点到「${opt.name}」，重新规划后生效`);
  };

  /* ----------------------------------- map ---------------------------------- */
  const handleMapPickAll = () => {
    setMapFilter('all');
    setSelectedStopKey(null);
    setMapFocus((f) => ({ kind: 'all', nonce: f.nonce + 1 }));
  };

  const handlePickRoute = (id: string) => {
    setMapFilter(id);
    setSelectedRouteId(id);
    setSelectedStopKey(null);
    setMapFocus((f) => ({ kind: 'route', id, nonce: f.nonce + 1 }));
  };

  const handleMapPickStop = (routeId: string, stopKey: string) => {
    setMapFilter(routeId);
    setSelectedRouteId(routeId);
    setSelectedStopKey(stopKey);
  };

  const handleStopSelect = (routeId: string, stopKey: string) => {
    setMapFilter(routeId);
    setSelectedRouteId(routeId);
    setSelectedStopKey(stopKey);
    setMapFocus((f) => ({ kind: 'stop', id: stopKey, nonce: f.nonce + 1 }));
  };

  /* ------------------------------- loading/print ----------------------------- */
  const handleTabChange = (tab: AppTab) => {
    setActiveTab(tab);
  };

  const handleGoLoading = (routeId?: string) => {
    if (routeId) setLoadingVehicleId(routeId);
    setActiveTab('loading');
  };

  const handleExport = async () => {
    if (!plan) {
      pushToast('error', '还没有可导出的方案，请先规划');
      return;
    }
    try {
      await exportPlanWorkbook(plan);
      pushToast('success', '已导出 Excel 工作簿（装车单 / 车辆汇总 / 订单明细）');
    } catch (e) {
      pushToast('error', `导出失败：${errText(e)}`);
    }
  };

  const handlePrint = (scope: 'current' | 'all') => {
    if (!plan) {
      pushToast('error', '还没有可打印的装车单，请先规划');
      return;
    }
    const ids = scope === 'all' ? plan.routes.map((r) => r.id) : fallbackPrintIds;
    if (!ids.length) return;
    setPrintJob({ routeIds: ids, nonce: Date.now() });
  };

  /* --------------------------------- settings -------------------------------- */
  const handleSaveKey = (key: string) => {
    setAmapKey(key);
    saveAmapConfig({ key });
    pushToast('success', key === DEFAULT_AMAP_KEY ? '已恢复使用内置测试 Key' : '高德 Key 已保存，重新规划时生效');
  };

  const handleClearCache = () => {
    clearGeocodeCache();
    pushToast('success', '定位缓存已清除');
  };

  const askClearAll = () => {
    setConfirmReq({
      title: '清空本机全部数据？',
      message: '将删除浏览器中保存的订单、路线方案、参数、高德 Key 与坐标缓存，并恢复内置测试 Key。此操作不可撤销。',
      confirmLabel: '确认清空',
      tone: 'danger',
      onConfirm: performClearAll,
    });
  };

  const performClearAll = () => {
    jobRef.current += 1;
    clearAppState();
    clearGeocodeCache();
    setOrders([]);
    setDepots([]);
    setDepot(null);
    setDepotOptionId(null);
    setSettings({ ...DEFAULT_SETTINGS });
    setPlan(null);
    setImportSource(null);
    setActiveTab('plan');
    setSelectedRouteId(null);
    setMapFilter('all');
    setSelectedStopKey(null);
    setLoadingVehicleId('');
    setFailures(null);
    setProgress(null);
    setEditingUid(null);
    setAmapKey(DEFAULT_AMAP_KEY);
    saveAmapConfig({ key: DEFAULT_AMAP_KEY });
    setSettingsOpen(false);
    pushToast('info', '本机数据已清空');
  };

  const handleLoadSampleClick = () => {
    if (orders.length > 0) {
      setConfirmReq({
        title: '加载示例数据？',
        message: '加载示例数据将替换当前的订单、参数与路线方案。示例数据已脱敏，使用演示坐标与估算里程。',
        confirmLabel: '加载示例',
        onConfirm: performLoadSample,
      });
      return;
    }
    performLoadSample();
  };

  /* --------------------------------- render --------------------------------- */
  const demo = !!plan?.demo;

  if (!orders.length) {
    return (
      <>
        <EmptyState
          onLoadSample={performLoadSample}
          onPickFile={handleFilePicked}
          onOpenSettings={() => setSettingsOpen(true)}
          sampleNotice={SAMPLE_META.notice}
        />
        {settingsOpen && (
          <SettingsModal
            amapKey={amapKey}
            onSave={handleSaveKey}
            onClose={() => setSettingsOpen(false)}
            onClearCache={handleClearCache}
            onClearAll={askClearAll}
          />
        )}
        {confirmReq && <ConfirmModal request={confirmReq} onClose={() => setConfirmReq(null)} />}
        {progress && <ProgressOverlay progress={progress} onCancel={handleProgressCancel} />}
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const settingsNode = (
    <PlanSettings
      settings={settings}
      onSettingsChange={setSettings}
      onReplan={handleReplan}
      dirty={dirty}
      busy={busy}
      orders={orders}
      depots={depots}
      depot={depot}
      depotOptionId={depotOptionId}
      onSelectDepot={handleSelectDepot}
      onToggleOrder={handleToggleOrder}
      onToggleAll={handleToggleAll}
      selectedCount={selectedCount}
      stopCount={poolStats.stopCount}
      selectedVolume={poolStats.selectedVolume}
      planDemo={demo}
    />
  );

  return (
    <>
      <div className="app-shell">
        <Header
          activeTab={activeTab}
          onTab={handleTabChange}
          plan={plan}
          dirty={dirty}
          demo={demo}
          hasData
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <main className="app-main">
          {activeTab === 'plan' && (
            <div className="plan-tab">
              {plan && activeRoute ? (
                <>
                  <SummaryBar
                    plan={plan}
                    dirty={dirty}
                    busy={busy}
                    onExport={handleExport}
                    onGoLoading={() => handleGoLoading(activeRoute.id)}
                    onReplan={handleReplan}
                    onForceAmap={handleForceAmap}
                  />
                  <div className="workspace">
                    {settingsNode}
                    <div className="col-center">
                      <section className="card map-card">
                        <MapPanel
                          plan={plan}
                          mapFilter={mapFilter}
                          selectedRouteId={selectedRouteId}
                          selectedStopKey={selectedStopKey}
                          mapFocus={mapFocus}
                          onPickAll={handleMapPickAll}
                          onPickRoute={handlePickRoute}
                          onPickStop={handleMapPickStop}
                        />
                      </section>
                      <RouteDetail
                        plan={plan}
                        route={activeRoute}
                        selectedStopKey={selectedStopKey}
                        onSelectStop={handleStopSelect}
                        onGoLoading={(id) => handleGoLoading(id)}
                      />
                    </div>
                    <PlanRail
                      plan={plan}
                      selectedRouteId={selectedRouteId}
                      onSelectRoute={handlePickRoute}
                      onExport={handleExport}
                      onGoLoading={(id) => handleGoLoading(id)}
                    />
                  </div>
                </>
              ) : (
                <div className="workspace workspace-no-plan">
                  {settingsNode}
                  <div className="col-center">
                    <PlanPlaceholder
                      selectedCount={selectedCount}
                      stopCount={poolStats.stopCount}
                      selectedVolume={poolStats.selectedVolume}
                      capacity={settings.capacity}
                      onReplan={handleReplan}
                      busy={busy}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'loading' &&
            (plan ? (
              <LoadingSheets
                plan={plan}
                vehicleId={loadingVehicleId}
                onVehicleChange={setLoadingVehicleId}
                onPrintCurrent={() => handlePrint('current')}
                onPrintAll={() => handlePrint('all')}
                onExport={handleExport}
              />
            ) : (
              <section className="card no-plan-prompt">
                <span className="pp-icon">
                  <ClipboardList size={28} />
                </span>
                <h2>还没有可生成的装车单</h2>
                <p>先在「路线规划」中完成车辆配载与路线规划，装车单会按「先送后装」自动生成。</p>
                <button type="button" className="btn btn-primary" onClick={() => setActiveTab('plan')}>
                  <RouteIcon size={16} />
                  去规划路线
                </button>
              </section>
            ))}

          {activeTab === 'orders' && (
            <OrdersTable
              orders={orders}
              plan={plan}
              dirty={dirty}
              busy={busy}
              onToggleOrder={handleToggleOrder}
              onEditOrder={(o) => setEditingUid(o.uid)}
              onImportClick={triggerImport}
              onReplan={handleReplan}
            />
          )}
        </main>

        <footer className="app-footer">
          <span>顺路 · 配送路线规划与装车单</span>
          <span>
            订单数据仅在本机浏览器处理 · 定位与驾车路线由高德 Web 服务提供 ·{' '}
            {importSource === 'sample' ? '当前为已脱敏示例数据' : '当前为导入报表'}
          </span>
        </footer>

        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="visually-hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFilePicked(f);
            e.target.value = '';
          }}
        />
      </div>

      <PrintSheets plan={plan} job={printJob} fallbackRouteIds={fallbackPrintIds} onDone={() => setPrintJob(null)} />

      {settingsOpen && (
        <SettingsModal
          amapKey={amapKey}
          onSave={handleSaveKey}
          onClose={() => setSettingsOpen(false)}
          onClearCache={handleClearCache}
          onClearAll={askClearAll}
        />
      )}
      {editingOrder && (
        <OrderEditModal order={editingOrder} onClose={() => setEditingUid(null)} onSave={handleOrderSave} onDelete={handleOrderDelete} />
      )}
      {failures && (
        <GeoFailureModal failures={failures} onRetry={handleRetryFailed} onSkip={handleSkipFailed} onClose={() => setFailures(null)} />
      )}
      {confirmReq && <ConfirmModal request={confirmReq} onClose={() => setConfirmReq(null)} />}
      {progress && <ProgressOverlay progress={progress} onCancel={handleProgressCancel} />}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
