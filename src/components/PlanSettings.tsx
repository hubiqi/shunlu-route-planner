import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  MapPin,
  Minus,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  TriangleAlert,
  Warehouse,
} from 'lucide-react';
import type { Depot, DepotOption, Order, Settings } from '../types';
import { buildFullAddress } from '../lib/address';
import { fmtVol2, fmtVol } from '../lib/labels';

interface PlanSettingsProps {
  settings: Settings;
  onSettingsChange: (next: Settings) => void;
  onReplan: () => void;
  dirty: boolean;
  busy: boolean;
  orders: Order[];
  depots: DepotOption[];
  depot: Depot | null;
  depotOptionId: string | null;
  onSelectDepot: (id: string) => void;
  onToggleOrder: (uid: string) => void;
  onToggleAll: (selected: boolean) => void;
  selectedCount: number;
  stopCount: number;
  selectedVolume: number;
  planDemo: boolean;
}

const PRESETS = [6, 8, 10, 12];

export function PlanSettings({
  settings,
  onSettingsChange,
  onReplan,
  dirty,
  busy,
  orders,
  depots,
  depot,
  depotOptionId,
  onSelectDepot,
  onToggleOrder,
  onToggleAll,
  selectedCount,
  stopCount,
  selectedVolume,
  planDemo,
}: PlanSettingsProps) {
  const [capText, setCapText] = useState(String(settings.capacity));
  const [query, setQuery] = useState('');

  useEffect(() => {
    setCapText(String(settings.capacity));
  }, [settings.capacity]);

  const commitCap = (raw: string, fallback = settings.capacity) => {
    const n = parseFloat(raw);
    if (Number.isFinite(n) && n > 0) {
      const v = Math.round(Math.min(200, Math.max(0.5, n)) * 10) / 10;
      setCapText(String(v));
      if (v !== settings.capacity) onSettingsChange({ ...settings, capacity: v });
    } else {
      setCapText(String(fallback));
    }
  };

  const stepCap = (delta: number) => {
    const base = Number.isFinite(parseFloat(capText)) ? parseFloat(capText) : settings.capacity;
    const v = Math.round(Math.min(200, Math.max(0.5, base + delta)) * 10) / 10;
    setCapText(String(v));
    if (v !== settings.capacity) onSettingsChange({ ...settings, capacity: v });
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((o) => {
      const hay = [o.recipient, o.phone, o.orderNo, o.address, o.district, o.street, o.products, o.district + o.street + o.address]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [orders, query]);

  const total = orders.length;
  const depotName = depot?.name || depots.find((d) => d.id === depotOptionId)?.name || '未选择集货点';

  return (
    <aside className="col-left">
      <section className="card params-card">
        <header className="card-head">
          <div className="card-title">
            <span className="card-icon">
              <SlidersHorizontal size={15} />
            </span>
            规划参数
          </div>
          {dirty && <span className="mini-flag">待应用</span>}
        </header>

        <div className="field">
          <label className="field-label" htmlFor="capacity-input">
            车辆容量
            <span className="field-aux">每车最大体积（m³）</span>
          </label>
          <div className="cap-control">
            <button type="button" className="cap-step" onClick={() => stepCap(-1)} aria-label="容量减 1 方">
              <Minus size={15} />
            </button>
            <div className="cap-input-wrap">
              <input
                id="capacity-input"
                className="cap-input"
                type="number"
                inputMode="decimal"
                min={0.5}
                max={200}
                step={0.5}
                value={capText}
                onChange={(e) => {
                  setCapText(e.target.value);
                  const n = parseFloat(e.target.value);
                  if (Number.isFinite(n) && n >= 0.5 && n <= 200) {
                    const v = Math.round(n * 10) / 10;
                    if (v !== settings.capacity) onSettingsChange({ ...settings, capacity: v });
                  }
                }}
                onBlur={(e) => commitCap(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitCap((e.target as HTMLInputElement).value);
                }}
              />
              <span>m³</span>
            </div>
            <button type="button" className="cap-step" onClick={() => stepCap(1)} aria-label="容量加 1 方">
              <Plus size={15} />
            </button>
          </div>
          <div className="preset-row" role="group" aria-label="常用容量">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                className={`preset ${Math.abs(settings.capacity - p) < 1e-9 ? 'is-active' : ''}`}
                onClick={() => {
                  setCapText(String(p));
                  if (p !== settings.capacity) onSettingsChange({ ...settings, capacity: p });
                }}
              >
                {p} 方
              </button>
            ))}
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <label className="field-label" htmlFor="departure-input">
              发车时间
            </label>
            <input
              id="departure-input"
              className="input"
              type="time"
              value={settings.departureTime}
              onChange={(e) => {
                if (e.target.value) onSettingsChange({ ...settings, departureTime: e.target.value });
              }}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="service-input">
              每站服务
              <span className="field-aux">分钟</span>
            </label>
            <input
              id="service-input"
              className="input"
              type="number"
              min={0}
              max={120}
              step={5}
              value={settings.serviceMinutes}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) {
                  onSettingsChange({ ...settings, serviceMinutes: Math.max(0, Math.min(120, Math.round(n))) });
                }
              }}
            />
          </div>
        </div>

        <div className="switch-row">
          <div>
            <div className="switch-title">配送完成后返回仓库</div>
            <div className="switch-sub">计入返程里程与预计完成时间</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.returnToDepot}
            aria-label="配送完成后返回仓库"
            className={`switch ${settings.returnToDepot ? 'is-on' : ''}`}
            onClick={() => onSettingsChange({ ...settings, returnToDepot: !settings.returnToDepot })}
          >
            <span className="switch-knob" />
          </button>
        </div>

        <div className="depot-box">
          <div className="depot-box-head">
            <span className="depot-label">
              <Warehouse size={14} />
              集货点
            </span>
            {depot?.source === 'demo' && <span className="tag tag-soft">演示坐标</span>}
            {depot && depot.source !== 'demo' && !depot.error && typeof depot.lng === 'number' && (
              <span className="tag tag-green">已定位</span>
            )}
          </div>
          {depots.length > 1 ? (
            <select
              className="input select"
              value={depotOptionId || ''}
              onChange={(e) => onSelectDepot(e.target.value)}
              aria-label="选择集货点"
            >
              {depots.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}（{d.count} 单）
                </option>
              ))}
            </select>
          ) : (
            <div className="depot-name">{depotName}</div>
          )}
          <div className="depot-addr">
            <MapPin size={13} />
            <span>{depot?.address || depots.find((d) => d.id === depotOptionId)?.address || '导入报表后自动识别'}</span>
          </div>
          {depot?.error && (
            <div className="depot-error">
              <TriangleAlert size={13} />
              {depot.error}
            </div>
          )}
        </div>

        <button type="button" className="btn btn-primary btn-block replan-btn" onClick={onReplan} disabled={busy}>
          <RefreshCw size={16} />
          {dirty ? '应用变更并重新规划' : '重新规划'}
        </button>
        {planDemo ? (
          <p className="field-note">演示方案按演示坐标与路网估算重算；高德实算请点方案概览中的「用高德实算本方案」。</p>
        ) : (
          <p className="field-note">重新规划会复用已定位坐标，仅对变更或失败的地址重新调用高德。</p>
        )}
      </section>

      <section className="card pool-card">
        <header className="card-head">
          <div className="card-title">订单池</div>
          <span className="count-pill">
            已选 <strong>{selectedCount}</strong> / {total}
          </span>
        </header>

        <div className="pool-summary">
          <div>
            <strong>{stopCount}</strong>
            <span>个站点</span>
          </div>
          <div>
            <strong>{fmtVol2(selectedVolume)}</strong>
            <span>m³ 待送</span>
          </div>
          <div className="pool-bulk">
            <button type="button" className="text-btn" onClick={() => onToggleAll(true)} disabled={selectedCount === total}>
              全选
            </button>
            <button type="button" className="text-btn" onClick={() => onToggleAll(false)} disabled={selectedCount === 0}>
              清空
            </button>
          </div>
        </div>

        <div className="search-box">
          <Search size={15} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索收货人、地址、订单号…"
            aria-label="搜索订单池"
          />
          {query && (
            <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="清除搜索">
              清除
            </button>
          )}
        </div>

        <div className="pool-list">
          {filtered.map((o) => {
            const sub = [o.district, o.street].filter(Boolean).join(' · ');
            return (
              <button
                key={o.uid}
                type="button"
                className={`pool-row ${o.selected ? 'is-on' : ''} ${o.geoStatus === 'failed' && o.selected ? 'has-error' : ''}`}
                onClick={() => onToggleOrder(o.uid)}
                aria-pressed={o.selected}
                title={buildFullAddress(o)}
              >
                <span className={`checkbox ${o.selected ? 'is-on' : ''}`} aria-hidden="true">
                  {o.selected && <Check size={12} strokeWidth={3.2} />}
                </span>
                <span className="pool-main">
                  <span className="pool-line1">
                    <strong>{o.recipient || '未填写收货人'}</strong>
                    <span className="pool-vol">{fmtVol(o.volume)} 方</span>
                  </span>
                  <span className="pool-line2">
                    {sub ? `${sub} · ` : ''}
                    {o.address || '未填写地址'}
                  </span>
                  {(o.geoStatus === 'failed' || o.coordSource === 'demo') && o.selected && (
                    <span className={`pool-flag ${o.geoStatus === 'failed' ? 'is-error' : ''}`}>
                      {o.geoStatus === 'failed' ? '定位失败 · 重新规划时重试' : '演示坐标'}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
          {!filtered.length && (
            <div className="pool-empty">
              <span>没有匹配「{query}」的订单</span>
              <button type="button" className="text-btn" onClick={() => setQuery('')}>
                清除搜索
              </button>
            </div>
          )}
        </div>
        <footer className="pool-foot">
          已选 {fmtVol2(selectedVolume)} m³ · 容量 {settings.capacity} m³/车 · 至少需{' '}
          {selectedVolume > 0 ? Math.ceil(selectedVolume / settings.capacity - 1e-6) : 0} 辆
        </footer>
      </section>
    </aside>
  );
}
