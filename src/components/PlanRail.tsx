import type { CSSProperties } from 'react';
import { CheckCircle2, Clock3, CornerDownLeft, Download, Info, MapPin, Printer, Route as RouteIcon } from 'lucide-react';
import type { Plan, RoutePlan } from '../types';
import { fmtVol2, pct, routeRoutingLabel } from '../lib/labels';
import { formatDuration, formatKm } from '../lib/planner';

interface PlanRailProps {
  plan: Plan;
  selectedRouteId: string | null;
  onSelectRoute: (routeId: string) => void;
  onExport: () => void;
  onGoLoading: (routeId: string) => void;
}

function coverText(r: RoutePlan): string {
  const districts = Array.from(new Set(r.stops.map((s) => s.district).filter(Boolean)));
  if (!districts.length) return r.stops[0]?.address || '—';
  return districts.length <= 3 ? districts.join('、') : `${districts.slice(0, 3).join('、')} 等 ${districts.length} 个区县`;
}

export function PlanRail({ plan, selectedRouteId, onSelectRoute, onExport, onGoLoading }: PlanRailProps) {
  const cap = plan.metrics.capacity;
  const selected = selectedRouteId || plan.routes[0]?.id || 'all';

  return (
    <aside className="col-right">
      <section className="card rail-card" aria-label="车辆方案">
        <header className="rail-head">
          <div>
            <div className="card-title">车辆方案</div>
            <p className="rail-sub">
              {plan.routes.length} 辆车 · 理论下限 {plan.metrics.minVehicles} 辆 · 平均装载率 {pct(plan.metrics.avgLoadRate, 0)}
            </p>
          </div>
        </header>

        <div className="rail-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onExport}>
            <Download size={15} />
            导出 Excel
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onGoLoading(selected)}>
            <Printer size={15} />
            打印装车单
          </button>
        </div>

        <div className="rail-tip">
          <Info size={13} />
          <span>车辆数优先取最少，其次优化总里程；每车严格不超载。</span>
        </div>

        <div className="rail-scroll">
          {plan.routes.map((r) => {
            const isSel = r.id === selectedRouteId;
            const remain = cap - r.volume;
            const style = { '--c': r.color } as CSSProperties;
            return (
              <button
                key={r.id}
                type="button"
                className={`vehicle-card ${isSel ? 'is-selected' : ''}`}
                style={style}
                onClick={() => onSelectRoute(r.id)}
                aria-pressed={isSel}
              >
                <div className="vc-top">
                  <span className="vc-index">{r.index}</span>
                  <div className="vc-name-wrap">
                    <strong>{r.name}</strong>
                    <span>
                      {r.stopCount} 站 · {r.orderCount} 单 · {r.packages} 件
                    </span>
                  </div>
                  {isSel && <CheckCircle2 size={16} className="vc-check" />}
                  <span className={`vc-rate ${r.loadRate >= 0.99 ? 'is-high' : ''}`}>{pct(r.loadRate, 1)}</span>
                </div>

                <div className="vc-load-row">
                  <span>
                    <b>{fmtVol2(r.volume)}</b> / {cap} m³
                  </span>
                  <span className="vc-remain">{remain > 0.004 ? `余 ${fmtVol2(remain)} 方` : '满载'}</span>
                </div>
                <div className="load-track">
                  <div className="load-fill" style={{ width: `${Math.min(100, r.loadRate * 100)}%`, background: r.color }} />
                </div>

                <div className="vc-meta">
                  <span>
                    <RouteIcon size={13} />
                    {formatKm(r.totalDistance)}
                  </span>
                  <span>
                    <Clock3 size={13} />
                    {formatDuration(r.totalDuration, true)}
                  </span>
                  <span>
                    <CornerDownLeft size={13} />
                    {plan.returnToDepot ? '返仓' : '末站'} {r.returnTime || '—'}
                  </span>
                </div>

                <div className="vc-foot">
                  <span className="vc-cover" title={coverText(r)}>
                    <MapPin size={12} />
                    {coverText(r)}
                  </span>
                  <span className={`vc-mode ${r.routingMode === 'amap' ? 'is-real' : ''}`}>{routeRoutingLabel(r.routingMode)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </aside>
  );
}
