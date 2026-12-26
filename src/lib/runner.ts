import type { Depot, DepotOption, GeocodeResult, Order, Plan, ProgressState, Settings } from '../types';
import { AmapError, drivingRoute, geocodeAddress } from './amap';
import {
  buildEstimatedPath,
  buildInputSignature,
  buildPlan,
  groupOrdersForGeocode,
  groupOrdersIntoStops,
  reschedulePlan,
  type LatLng,
} from './planner';
import { getCachedGeocode, putCachedGeocode } from './storage';

export class PlanCancelledError extends Error {
  constructor() {
    super('已取消规划');
    this.name = 'PlanCancelledError';
  }
}

export interface GeoFailure {
  kind: 'stop' | 'depot';
  address: string;
  error: string;
  uids: string[];
}

export interface GeocodeSelectionArgs {
  orders: Order[];
  depotOption: DepotOption;
  existingDepot: Depot | null;
  capacity: number;
  key: string;
  onProgress: (done: number, total: number) => void;
  isCancelled: () => boolean;
}

export interface GeocodeSelectionResult {
  cancelled: boolean;
  orders: Order[];
  depot: Depot;
  failures: GeoFailure[];
  warnings: string[];
  doneCount: number;
}

const FATAL_AMAP_RE =
  /INVALID_USER_KEY|USERKEY|DAILY_QUERY_OVER_LIMIT|INVALID_USER_SCODE|INVALID_USER_SIGNATURE/i;

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function isFatalAmapError(e: unknown): boolean {
  return e instanceof AmapError && FATAL_AMAP_RE.test(`${e.info} ${e.infocode}`);
}

function mostCommon(values: string[]): string {
  const counts = new Map<string, number>();
  let best = '';
  let bestN = 0;
  for (const v of values) {
    const t = (v || '').trim();
    if (!t) continue;
    const n = (counts.get(t) || 0) + 1;
    counts.set(t, n);
    if (n > bestN) {
      bestN = n;
      best = t;
    }
  }
  return best;
}

function hasRealCoords(o: Order): boolean {
  return (
    typeof o.lng === 'number' &&
    typeof o.lat === 'number' &&
    Number.isFinite(o.lng) &&
    Number.isFinite(o.lat) &&
    o.coordSource !== 'demo' &&
    o.coordSource !== 'unset'
  );
}

function composeDepotAddress(address: string, province: string, city: string): string {
  const a = (address || '').trim();
  if (!a) return `${province}${city}`;
  if (province && a.startsWith(province)) return a;
  if (province && city && a.startsWith(city)) return `${province}${a}`;
  if (province && city) return `${province}${city}${a}`;
  return `${province}${city}${a}`;
}

async function runPool<T>(items: T[], limit: number, worker: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0;
  const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    for (;;) {
      const idx = next++;
      if (idx >= items.length) return;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

/**
 * Geocode the depot and every selected stop group via AMap (JSONP).
 * Reuses real coordinates that are already known and cached results.
 */
export async function geocodeSelection(args: GeocodeSelectionArgs): Promise<GeocodeSelectionResult> {
  const { depotOption, existingDepot, capacity, key, onProgress, isCancelled } = args;
  const work: Order[] = args.orders.map((o) => ({ ...o }));
  const selected = work.filter((o) => o.selected);
  if (!selected.length) throw new Error('请至少勾选一个订单');

  const groups = groupOrdersForGeocode(work);
  // Fail fast before spending API calls on a stop that cannot fit in one vehicle.
  for (const g of groups) {
    const vol = g.orders.reduce((s, o) => s + (Number(o.volume) || 0), 0);
    if (vol > capacity + 1e-6) {
      throw new Error(
        `站点「${g.fullAddress}」合并后体积 ${vol.toFixed(2)} 方，超过车辆容量 ${formatCap(capacity)} 方。请调高容量或取消勾选部分订单。`,
      );
    }
  }

  const province = mostCommon(selected.map((o) => o.province));
  const city = mostCommon(selected.map((o) => o.city));
  const failures: GeoFailure[] = [];
  const warnings: string[] = [];
  const depotHasAddress = Boolean((depotOption.address || '').trim());
  const depotFull = composeDepotAddress(depotOption.address, province, city);

  /* ---------------------------------- depot --------------------------------- */
  let depot: Depot;
  const canReuseDepot =
    existingDepot &&
    existingDepot.name === depotOption.name &&
    existingDepot.address === depotOption.address &&
    typeof existingDepot.lng === 'number' &&
    typeof existingDepot.lat === 'number' &&
    Number.isFinite(existingDepot.lng) &&
    Number.isFinite(existingDepot.lat) &&
    existingDepot.source !== 'demo' &&
    existingDepot.source !== 'unset' &&
    !existingDepot.error;

  if (canReuseDepot && existingDepot) {
    depot = { ...existingDepot, phone: depotOption.phone, error: undefined };
  } else {
    const cacheKey = `depot::${depotFull}`;
    let geo: GeocodeResult | null = getCachedGeocode(cacheKey);
    let err = '';
    if (!geo) {
      try {
        geo = await geocodeAddress({
          fullAddress: depotFull,
          province,
          city,
          district: '',
          street: '',
          detail: depotFull,
          key,
        });
        putCachedGeocode(cacheKey, geo);
      } catch (e) {
        err = errorMessage(e);
      }
    }
    if (geo) {
      depot = {
        name: depotOption.name,
        address: depotOption.address,
        phone: depotOption.phone,
        lng: geo.lng,
        lat: geo.lat,
        source: geo.source,
        geoLevel: geo.level,
        geoLabel: geo.label,
      };
    } else {
      depot = {
        name: depotOption.name,
        address: depotOption.address,
        phone: depotOption.phone,
        source: 'unset',
        error: err || '集货点定位失败',
      };
      // A report without a warehouse address (e.g. a minimal CSV) can still be planned:
      // fall back to the centroid of located stops once geocoding finishes.
      failures.push({ kind: 'depot', address: depotOption.address || depotOption.name, error: depot.error as string, uids: [] });
    }
  }
  if (isCancelled()) {
    return { cancelled: true, orders: work, depot, failures, warnings, doneCount: 0 };
  }

  /* ---------------------------------- stops --------------------------------- */
  const total = groups.length;
  let done = 0;
  let fatal: Error | null = null;
  onProgress(0, total);

  await runPool(groups, 4, async (g) => {
    if (isCancelled() || fatal) return;
    const first = g.orders[0];
    try {
      if (g.orders.every(hasRealCoords)) {
        // Already located in a previous run — no API call needed.
      } else {
        let res: GeocodeResult | null = getCachedGeocode(g.fullAddress);
        if (!res) {
          res = await geocodeAddress({
            fullAddress: g.fullAddress,
            province: first.province,
            city: first.city,
            district: first.district,
            street: first.street,
            detail: first.address,
            key,
          });
          putCachedGeocode(g.fullAddress, res);
        }
        for (const o of g.orders) {
          o.lng = res.lng;
          o.lat = res.lat;
          o.coordSource = res.source;
          o.geoStatus = 'ok';
          o.geoLevel = res.level;
          o.geoLabel = res.label;
          delete o.geoError;
        }
      }
    } catch (e) {
      if (isFatalAmapError(e)) {
        fatal = e as Error;
        return;
      }
      const msg = errorMessage(e);
      for (const o of g.orders) {
        delete o.lng;
        delete o.lat;
        o.coordSource = 'unset';
        o.geoStatus = 'failed';
        o.geoError = msg;
      }
      failures.push({
        kind: 'stop',
        address: g.fullAddress,
        error: msg,
        uids: g.orders.map((o) => o.uid),
      });
    } finally {
      done += 1;
      if (!isCancelled()) onProgress(done, total);
    }
  });

  if (fatal) throw fatal;

  /* ------------------- fallback depot when the file has none ------------------- */
  if (!depotHasAddress && failures.some((f) => f.kind === 'depot')) {
    const located = work.filter(
      (o) => o.selected && typeof o.lng === 'number' && typeof o.lat === 'number' && Number.isFinite(o.lng) && Number.isFinite(o.lat),
    );
    if (located.length) {
      const lng = located.reduce((s, o) => s + (o.lng as number), 0) / located.length;
      const lat = located.reduce((s, o) => s + (o.lat as number), 0) / located.length;
      depot = {
        name: depotOption.name,
        address: depotOption.address,
        phone: depotOption.phone,
        lng,
        lat,
        source: 'manual',
        geoLevel: '片区中心',
        geoLabel: '按订单分布估算的临时集货点',
      };
      const idx = failures.findIndex((f) => f.kind === 'depot');
      if (idx >= 0) failures.splice(idx, 1);
      warnings.push('报表未提供集货点地址，已按订单分布中心估算起终点；补充集货点地址后里程会更准确。');
    }
  }

  return { cancelled: isCancelled(), orders: work, depot, failures, warnings, doneCount: done };
}

function formatCap(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/* ------------------------------- plan building ------------------------------ */

export interface BuildRealPlanArgs {
  orders: Order[];
  depot: Depot;
  settings: Settings;
  key: string;
  onProgress: (p: ProgressState) => void;
  isCancelled: () => boolean;
}

export interface BuildRealPlanResult {
  plan: Plan;
  drivingFailures: string[];
}

/** Build the plan from geocoded orders, then enrich every route with AMap driving distance/duration/polyline. */
export async function buildRealPlan(args: BuildRealPlanArgs): Promise<BuildRealPlanResult> {
  const { orders, depot, settings, key, onProgress, isCancelled } = args;
  if (!depot || typeof depot.lng !== 'number' || typeof depot.lat !== 'number') {
    throw new Error('集货点缺少坐标，无法规划');
  }
  if (isCancelled()) throw new PlanCancelledError();

  onProgress({ phase: 'planning', current: 0, total: 1, label: '正在计算车辆配载与站序…' });
  // Let the overlay paint before the (synchronous) solver runs.
  await new Promise((r) => setTimeout(r, 30));
  const stops = groupOrdersIntoStops(orders);
  if (!stops.length) throw new Error('没有可规划的站点');
  const planDepot = { name: depot.name, address: depot.address, lng: depot.lng, lat: depot.lat };
  const sig = buildInputSignature(orders, depot, settings);
  let plan = buildPlan({
    stops,
    depot: planDepot,
    capacity: settings.capacity,
    returnToDepot: settings.returnToDepot,
    departureTime: settings.departureTime,
    serviceMinutes: settings.serviceMinutes,
    inputSignature: sig,
    demo: false,
  });
  if (isCancelled()) throw new PlanCancelledError();

  // Attach estimated polylines first so even failed driving calls leave a drawable route.
  plan = {
    ...plan,
    routes: plan.routes.map((r) => ({
      ...r,
      path: buildEstimatedPath(r.stops, planDepot, settings.returnToDepot),
    })),
  };

  const total = plan.routes.length;
  const failures: string[] = [];
  const routes = plan.routes.slice();
  let done = 0;
  onProgress({ phase: 'routing', current: 0, total, label: `正在计算 1号车 驾车路线…` });

  for (let i = 0; i < routes.length; i++) {
    if (isCancelled()) throw new PlanCancelledError();
    const r = routes[i];
    onProgress({ phase: 'routing', current: i, total, label: `正在计算 ${r.name} 驾车路线…` });
    const pts: LatLng[] = [
      { lng: planDepot.lng, lat: planDepot.lat },
      ...r.stops.map((s) => ({ lng: s.lng, lat: s.lat })),
    ];
    if (settings.returnToDepot) pts.push({ lng: planDepot.lng, lat: planDepot.lat });
    try {
      const res = await drivingRoute(pts, key);
      routes[i] = {
        ...r,
        totalDistance: res.distance > 0 ? res.distance : r.totalDistance,
        totalDuration: res.duration > 0 ? res.duration : r.totalDuration,
        routingMode: 'amap',
        path: res.path.length >= 2 ? res.path : r.path,
      };
    } catch (e) {
      const msg = errorMessage(e);
      failures.push(`${r.name}：${msg}`);
      if (isFatalAmapError(e)) {
        for (let j = i + 1; j < routes.length; j++) failures.push(`${routes[j].name}：未计算（${msg}）`);
        done = total;
        onProgress({ phase: 'routing', current: done, total, label: '高德 Key 不可用，已回退为里程估算' });
        break;
      }
    }
    done = i + 1;
    onProgress({ phase: 'routing', current: done, total, label: `${r.name} 驾车路线完成（${done}/${total}）` });
  }
  if (isCancelled()) throw new PlanCancelledError();

  const rescheduled = reschedulePlan({ ...plan, routes });
  const warnings = [...rescheduled.warnings];
  if (failures.length) {
    warnings.push(
      `有 ${failures.length} 处驾车路线未能获取，已回退为路网估算：${failures.slice(0, 6).join('；')}${failures.length > 6 ? ' 等' : ''}`,
    );
  }
  return {
    plan: {
      ...rescheduled,
      demo: false,
      warnings,
    },
    drivingFailures: failures,
  };
}

/** Number of groups that still need an API/cache geocode (for progress hints). */
export function countGroupsToGeocode(orders: Order[]): number {
  return groupOrdersForGeocode(orders).filter((g) => !g.orders.every(hasRealCoords)).length;
}
