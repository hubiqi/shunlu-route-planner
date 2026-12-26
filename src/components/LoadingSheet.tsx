import type { CSSProperties } from 'react';
import { ArrowDownUp, Truck } from 'lucide-react';
import type { Plan, RoutePlan } from '../types';
import { buildLoadingGroups, deliveryLabel } from '../lib/loading';
import { fmtVol2, pct, routeRoutingLabel } from '../lib/labels';
import { formatDuration, formatKm } from '../lib/planner';
import { formatDateTimeCN } from '../lib/export';
import { BrandMark } from './Brand';

export function TruckDiagram({ route }: { route: RoutePlan }) {
  const stops = route.stops;
  const style = { '--c': route.color } as CSSProperties;
  return (
    <div className={`truck-diagram ${stops.length > 8 ? 'is-dense' : ''}`} style={style}>
      <div className="truck-head">
        <span className="td-title">车厢装载示意</span>
        <span className="td-sub">从车尾门到车头：数字为送达站序，黑色高亮为首站（最后装、优先卸）</span>
      </div>
      <div className="truck-bed-wrap">
        <div className="truck-edge">
          <span>车尾门</span>
          <small>最后装 · 先卸</small>
        </div>
        <div className="truck-bed">
          {stops.map((s) => (
            <div key={s.key} className={`truck-box ${s.seq === 1 ? 'is-first' : ''}`}>
              <b>{s.seq}</b>
              <span>{s.recipients[0] || '收货人'}</span>
              <em>{fmtVol2(s.volume)}方</em>
            </div>
          ))}
        </div>
        <div className="truck-edge truck-edge-cab">
          <span>
            <Truck size={15} />
            车头内侧
          </span>
          <small>最先装 · 最后卸</small>
        </div>
      </div>
    </div>
  );
}

function loadingPos(loadingSeq: number, total: number): string {
  if (total === 1) return '先装后送';
  if (loadingSeq === 1) return '最先装 · 靠内侧';
  if (loadingSeq === total) return '最后装 · 靠车门';
  return '按序装车';
}

interface LoadingSheetProps {
  plan: Plan;
  route: RoutePlan;
}

/** One vehicle's loading sheet. The same markup is used on screen and in the print/PDF output. */
export function LoadingSheet({ plan, route }: LoadingSheetProps) {
  const groups = buildLoadingGroups(route);
  const cap = plan.metrics.capacity;
  const total = groups.length;

  return (
    <section className="sheet" aria-label={`${route.name} 装车单`}>
      <header className="sheet-head">
        <div className="sheet-brand">
          <BrandMark size={36} />
          <div>
            <strong>顺路</strong>
            <span>配送装车单</span>
          </div>
        </div>
        <div className="sheet-title">
          <h3>{route.name} · 装车单</h3>
          <span>先送后装 · 请按「装车序号」由小到大依次装车</span>
        </div>
        <div className="sheet-meta">
          <div>
            <span>发车时间</span>
            <strong>{plan.departureTime}</strong>
          </div>
          <div>
            <span>制单时间</span>
            <strong>{formatDateTimeCN(plan.createdAt)}</strong>
          </div>
          <div className="sheet-meta-depot">
            <span>集货点</span>
            <strong>{plan.depot.name}</strong>
            <em>{plan.depot.address}</em>
          </div>
        </div>
      </header>

      <div className="sheet-stats">
        <span>
          <i>站点</i>
          <b>{route.stopCount}</b>
        </span>
        <span>
          <i>订单</i>
          <b>{route.orderCount}</b>
        </span>
        <span>
          <i>件数</i>
          <b>{route.packages}</b>
        </span>
        <span>
          <i>体积</i>
          <b>
            {fmtVol2(route.volume)} / {cap} m³
          </b>
        </span>
        <span>
          <i>装载率</i>
          <b>{pct(route.loadRate, 1)}</b>
        </span>
        <span>
          <i>里程</i>
          <b>
            {formatKm(route.totalDistance)}（{routeRoutingLabel(route.routingMode)}）
          </b>
        </span>
        <span>
          <i>在途</i>
          <b>{formatDuration(route.totalDuration, true)}</b>
        </span>
        <span>
          <i>{plan.returnToDepot ? '预计返仓' : '预计送完'}</i>
          <b>{route.returnTime || '—'}</b>
        </span>
        <span className="sheet-stats-note">每站服务 {plan.serviceMinutes} 分钟 · 发车后依次配送</span>
      </div>

      <div className="sheet-rule">
        <ArrowDownUp size={15} />
        <span>
          <b>先送后装：</b>装车序号 1 = 最后一站送达，最先装、靠车厢内侧；序号越大越靠车尾门；首站送达最后装、优先卸货。装车时请按装车序号 1 → {total} 依次装车。
        </span>
      </div>

      <TruckDiagram route={route} />

      <table className="sheet-table">
        <colgroup>
          <col style={{ width: '7.5%' }} />
          <col style={{ width: '9.5%' }} />
          <col style={{ width: '15%' }} />
          <col style={{ width: '25.5%' }} />
          <col style={{ width: '15.5%' }} />
          <col style={{ width: '5%' }} />
          <col style={{ width: '7%' }} />
          <col style={{ width: '15%' }} />
        </colgroup>
        <thead>
          <tr>
            <th className="col-center">装车序号</th>
            <th className="col-center">送达顺序</th>
            <th>收货人 / 电话</th>
            <th>收货地址</th>
            <th>订单号 / 产品</th>
            <th className="col-center">件数</th>
            <th className="col-right">体积 m³</th>
            <th>预约 / 安装 / 备注</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const stop = g.stop;
            const loadingFirst = total > 1 && g.loadingSeq === 1;
            const loadingLast = total > 1 && g.loadingSeq === total;
            const deliveryFirst = total > 1 && g.deliverySeq === 1;
            const deliveryLast = total > 1 && g.deliverySeq === total;
            return stop.orders.map((o, oi) => (
              <tr
                key={`${stop.key}-${o.uid}`}
                className={`${loadingFirst ? 'row-deep' : ''} ${loadingLast ? 'row-door' : ''}`}
              >
                {oi === 0 && (
                  <>
                    <td rowSpan={stop.orders.length} className="cell-seq">
                      <div className={`load-seq ${loadingLast ? 'is-door' : ''} ${loadingFirst ? 'is-deep' : ''}`}>{g.loadingSeq}</div>
                      <div className="load-pos">{loadingPos(g.loadingSeq, g.totalStops)}</div>
                    </td>
                    <td rowSpan={stop.orders.length} className="cell-delivery">
                      <div className={`delivery-seq ${deliveryFirst ? 'is-first' : ''} ${deliveryLast ? 'is-last' : ''}`}>
                        {g.totalStops === 1 ? '唯一站' : deliveryFirst ? '首站' : deliveryLast ? '末站' : `第 ${g.deliverySeq} 站`}
                      </div>
                      <div className="delivery-sub">{deliveryLabel(g.deliverySeq, g.totalStops)}</div>
                      <div className="delivery-eta">约 {stop.arrivalTime} 到</div>
                    </td>
                    <td rowSpan={stop.orders.length} className="cell-person">
                      {stop.orders.map((x) => (
                        <div key={x.uid} className="person-line">
                          <b>{x.recipient || '收货人'}</b>
                          {x.phone && <span>{x.phone}</span>}
                        </div>
                      ))}
                    </td>
                    <td rowSpan={stop.orders.length} className="cell-addr">
                      <div>{stop.fullAddress || stop.address}</div>
                      {stop.orders.length > 1 && (
                        <em>
                          同址 {stop.orders.length} 单 · {fmtVol2(stop.volume)} 方 · {stop.packages} 件
                        </em>
                      )}
                    </td>
                  </>
                )}
                <td className="cell-order">
                  <div className="order-no">{o.orderNo}</div>
                  {o.products && <div className="order-prod">{o.products}</div>}
                </td>
                <td className="cell-num">{o.packages}</td>
                <td className="cell-num cell-vol">
                  <b>{fmtVol2(o.volume)}</b>
                </td>
                <td className="cell-note">
                  {o.appointmentDate && <div className="note-date">预约 {o.appointmentDate}</div>}
                  {o.installer && <div>安装 {o.installer}</div>}
                  {o.remark && <div className="note-remark">{o.remark}</div>}
                  {!o.appointmentDate && !o.installer && !o.remark && <span className="muted">—</span>}
                </td>
              </tr>
            ));
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={5} className="sheet-total-label">
              {route.name} 合计 · {route.stopCount} 站 / {route.orderCount} 单 · 按装车序号 1 → {total} 装车
            </td>
            <td className="cell-num">{route.packages}</td>
            <td className="cell-num cell-vol">
              <b>{fmtVol2(route.volume)}</b>
            </td>
            <td></td>
          </tr>
        </tfoot>
      </table>

      <footer className="sheet-foot">
        <span>装车人签字：________________</span>
        <span>司机签字：________________</span>
        <span>复核：________________</span>
        <span className="sheet-foot-note">顺路 · 先送后装 · 装车时请核对装车序号</span>
      </footer>
    </section>
  );
}
