import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { ClipboardList, Clock3, MapPin, Phone, TriangleAlert } from 'lucide-react';
import type { Plan, RoutePlan } from '../types';
import { isCoarseLevel, phoneDial } from '../lib/address';
import { fmtVol, fmtVol2, pct, routeRoutingLabel } from '../lib/labels';
import { formatDuration, formatKm } from '../lib/planner';

interface RouteDetailProps {
  plan: Plan;
  route: RoutePlan;
  selectedStopKey: string | null;
  onSelectStop: (routeId: string, stopKey: string) => void;
  onGoLoading: (routeId: string) => void;
}

export function RouteDetail({ plan, route, selectedStopKey, onSelectStop, onGoLoading }: RouteDetailProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedStopKey) return;
    const el = listRef.current?.querySelector('.stop-row.is-selected') as HTMLElement | null;
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedStopKey]);

  const remaining = plan.metrics.capacity - route.volume;
  const total = route.stops.length;

  const activate = (e: KeyboardEvent<HTMLDivElement>, stopKey: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelectStop(route.id, stopKey);
    }
  };

  return (
    <section className="card route-detail" aria-label={`${route.name} 送达路线`}>
      <header className="route-detail-head">
        <div className="rd-title">
          <span className="route-index" style={{ background: route.color }}>
            {route.index}
          </span>
          <div>
            <h3>
              {route.name}
              <span className="rd-sub">送达路线</span>
            </h3>
            <div className="rd-tags">
              <span className="tag tag-plain">{route.stopCount} 站</span>
              <span className="tag tag-plain">{route.orderCount} 单</span>
              <span className="tag tag-plain">{route.packages} 件</span>
              <span className={`tag ${route.routingMode === 'amap' ? 'tag-green' : 'tag-soft'}`}>{routeRoutingLabel(route.routingMode)}</span>
            </div>
          </div>
        </div>

        <div className="rd-stats">
          <div className="rd-load">
            <div className="rd-load-line">
              <strong>{fmtVol2(route.volume)}</strong>
              <span>
                / {plan.metrics.capacity} m³ · {pct(route.loadRate, 1)}
              </span>
            </div>
            <div className="load-track">
              <div className="load-fill" style={{ width: `${Math.min(100, route.loadRate * 100)}%`, background: route.color }} />
            </div>
            <span className="rd-load-sub">{remaining > 0.004 ? `余量 ${fmtVol2(remaining)} 方` : '已满载'}</span>
          </div>
          <div className="rd-stat">
            <span>总里程</span>
            <strong>{formatKm(route.totalDistance)}</strong>
          </div>
          <div className="rd-stat">
            <span>驾驶时长</span>
            <strong>{formatDuration(route.totalDuration, true)}</strong>
          </div>
          <div className="rd-stat">
            <span>{plan.returnToDepot ? '预计返仓' : '预计送完'}</span>
            <strong>{route.returnTime || '—'}</strong>
          </div>
        </div>

        <button type="button" className="btn btn-secondary btn-sm rd-sheet-btn" onClick={() => onGoLoading(route.id)}>
          <ClipboardList size={15} />
          该车装车单
        </button>
      </header>

      <div className="stop-list" ref={listRef}>
        {route.stops.map((stop) => {
          const selected = selectedStopKey === stop.key;
          const coarse = !!stop.geoLevel && isCoarseLevel(stop.geoLevel);
          const style = { '--c': route.color } as CSSProperties;
          return (
            <div
              key={stop.key}
              role="button"
              tabIndex={0}
              className={`stop-row ${selected ? 'is-selected' : ''}`}
              style={style}
              onClick={() => onSelectStop(route.id, stop.key)}
              onKeyDown={(e) => activate(e, stop.key)}
              aria-pressed={selected}
            >
              <span className="stop-seq">{stop.seq}</span>
              <span className="stop-main">
                <span className="stop-line1">
                  <span className="stop-order-tag">
                    {total === 1 ? '唯一站' : stop.seq === 1 ? '首站' : stop.seq === total ? '末站' : `第 ${stop.seq} 站`}
                  </span>
                  <strong>{stop.recipients.join('、')}</strong>
                  {stop.orders.length > 1 && <span className="merge-tag">同址 {stop.orders.length} 单</span>}
                </span>
                <span className="stop-addr">
                  <MapPin size={13} />
                  <span>{stop.address}</span>
                  {coarse && (
                    <em className="geo-warn" title="地理编码仅到区县/乡镇/道路级，建议核对地址">
                      <TriangleAlert size={12} />
                      定位较粗：{stop.geoLevel}
                    </em>
                  )}
                </span>
                <span className="stop-orders">
                  {stop.orders.map((o) => (
                    <span key={o.uid} className="order-chip" title={[o.products, o.remark].filter(Boolean).join(' · ') || o.orderNo}>
                      <span className="oc-no">{o.orderNo}</span>
                      <span className="oc-recv">{o.recipient}</span>
                      <span className="oc-vol">{fmtVol(o.volume)} 方</span>
                    </span>
                  ))}
                </span>
              </span>
              <span className="stop-side">
                <span className="stop-time">
                  <Clock3 size={13} />
                  {stop.arrivalTime}
                  <em>到达</em>
                </span>
                <span className="stop-leave">{stop.leaveTime} 离站</span>
                <span className="stop-vol">
                  <strong>{fmtVol2(stop.volume)}</strong> 方 · {stop.packages} 件
                </span>
                {stop.phones[0] && (
                  <span className="stop-phone" onClick={(e) => e.stopPropagation()}>
                    <a href={`tel:${phoneDial(stop.phones[0])}`} title="拨打电话">
                      <Phone size={12} />
                      {stop.phones[0]}
                    </a>
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>

      <footer className="rd-foot">
        <Clock3 size={14} />
        <span>
          {plan.departureTime} 从「{plan.depot.name}」发车，{route.returnTime || '—'} {plan.returnToDepot ? '返回仓库' : '送达末站'} · 每站服务 {plan.serviceMinutes} 分钟 · 路线来源：
          {routeRoutingLabel(route.routingMode)}
        </span>
      </footer>
    </section>
  );
}
