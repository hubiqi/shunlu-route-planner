import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ListFilter,
  Pencil,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import type { Order, Plan } from '../types';
import { buildFullAddress } from '../lib/address';
import { coordSourceLabel, fmtVol } from '../lib/labels';

interface OrdersTableProps {
  orders: Order[];
  plan: Plan | null;
  dirty: boolean;
  busy: boolean;
  onToggleOrder: (uid: string) => void;
  onEditOrder: (order: Order) => void;
  onImportClick: () => void;
  onReplan: () => void;
}

type OnlyFilter = 'all' | 'unselected' | 'failed';

function pageWindow(page: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out: (number | '…')[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(total - 1, page + 1);
  if (start > 2) out.push('…');
  for (let p = start; p <= end; p++) out.push(p);
  if (end < total - 1) out.push('…');
  out.push(total);
  return out;
}

export function OrdersTable({ orders, plan, dirty, busy, onToggleOrder, onEditOrder, onImportClick, onReplan }: OrdersTableProps) {
  const [q, setQ] = useState('');
  const [district, setDistrict] = useState('all');
  const [only, setOnly] = useState<OnlyFilter>('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const districts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of orders) {
      const d = o.district || '未填写区县';
      counts.set(d, (counts.get(d) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [orders]);

  const failedCount = useMemo(() => orders.filter((o) => o.geoStatus === 'failed').length, [orders]);
  const selectedCount = useMemo(() => orders.filter((o) => o.selected).length, [orders]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return orders.filter((o) => {
      if (district !== 'all' && (o.district || '未填写区县') !== district) return false;
      if (only === 'unselected' && o.selected) return false;
      if (only === 'failed' && o.geoStatus !== 'failed') return false;
      if (!needle) return true;
      const hay = [o.orderNo, o.recipient, o.phone, o.address, o.district, o.street, o.products, o.installer, o.remark, buildFullAddress(o)]
        .join(' ')
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [orders, q, district, only]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [q, district, only, pageSize]);

  const visible = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const vehicleOf = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    if (plan) {
      for (const r of plan.routes) {
        for (const s of r.stops) {
          for (const o of s.orders) map.set(o.uid, { name: r.name, color: r.color });
        }
      }
    }
    return map;
  }, [plan]);

  const resetFilters = () => {
    setQ('');
    setDistrict('all');
    setOnly('all');
  };

  const hasFilter = !!q.trim() || district !== 'all' || only !== 'all';

  return (
    <div className="orders-tab">
      <section className="card table-card">
        <header className="table-head">
          <div>
            <span className="summary-kicker">
              <ListFilter size={14} />
              订单明细
            </span>
            <h2>
              共 {orders.length} 单
              <span className="table-head-sub">
                已选 {selectedCount} · 未选 {orders.length - selectedCount}
                {failedCount > 0 ? ` · 定位失败 ${failedCount}` : ''}
              </span>
            </h2>
          </div>
          <div className="table-head-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={onImportClick}>
              <Upload size={15} />
              导入新报表
            </button>
            <button
              type="button"
              className={`btn btn-sm ${dirty ? 'btn-accent' : 'btn-secondary'}`}
              onClick={onReplan}
              disabled={busy || !dirty}
              title={dirty ? '应用订单 / 参数变更并重新规划' : '当前方案与订单一致'}
            >
              <RefreshCw size={15} />
              {dirty ? '应用变更并重新规划' : '方案已是最新'}
            </button>
          </div>
        </header>

        <div className="table-toolbar">
          <div className="search-box table-search">
            <Search size={15} />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索订单号、收货人、电话、地址、产品、师傅…"
              aria-label="搜索订单"
            />
            {q && (
              <button type="button" className="search-clear" onClick={() => setQ('')} aria-label="清除搜索">
                清除
              </button>
            )}
          </div>
          <select className="input select table-select" value={district} onChange={(e) => setDistrict(e.target.value)} aria-label="按区县筛选">
            <option value="all">全部区县（{orders.length}）</option>
            {districts.map(([d, n]) => (
              <option key={d} value={d}>
                {d}（{n}）
              </option>
            ))}
          </select>
          <div className="filter-chips" role="group" aria-label="筛选">
            <button type="button" className={`filter-chip ${only === 'all' ? 'is-active' : ''}`} onClick={() => setOnly('all')}>
              全部
            </button>
            <button type="button" className={`filter-chip ${only === 'unselected' ? 'is-active' : ''}`} onClick={() => setOnly('unselected')}>
              仅未勾选
            </button>
            <button
              type="button"
              className={`filter-chip ${only === 'failed' ? 'is-active' : ''} ${failedCount ? 'has-alert' : ''}`}
              onClick={() => setOnly('failed')}
            >
              定位异常
              {failedCount > 0 && <span className="filter-count">{failedCount}</span>}
            </button>
          </div>
          <span className="table-result">
            命中 <strong>{filtered.length}</strong> / {orders.length} 单
          </span>
        </div>

        <div className="table-wrap">
          <table className="orders-table">
            <thead>
              <tr>
                <th className="col-check">
                  <span className="visually-hidden">选择</span>
                </th>
                <th>订单号 / 产品</th>
                <th>收货人 / 电话</th>
                <th>收货地址</th>
                <th className="col-right">体积 / 件数</th>
                <th>预约 / 安装</th>
                <th>安装师傅</th>
                <th>定位</th>
                <th>所属车辆</th>
                <th className="col-center">操作</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((o) => {
                const veh = vehicleOf.get(o.uid);
                const failed = o.geoStatus === 'failed';
                const sourceTone =
                  o.coordSource === 'demo'
                    ? 'is-demo'
                    : failed
                      ? 'is-failed'
                      : o.geoStatus === 'ok'
                        ? 'is-ok'
                        : 'is-none';
                return (
                  <tr key={o.uid} className={`${o.selected ? '' : 'is-off'} ${failed ? 'has-failed' : ''}`}>
                    <td className="col-check">
                      <input
                        type="checkbox"
                        checked={o.selected}
                        onChange={() => onToggleOrder(o.uid)}
                        aria-label={`勾选订单 ${o.orderNo}`}
                      />
                    </td>
                    <td>
                      <div className="cell-order-no">{o.orderNo}</div>
                      {o.products && (
                        <div className="cell-product" title={o.products}>
                          {o.products}
                        </div>
                      )}
                      {o.urgent && o.urgent !== '否' && <span className="tag tag-red tiny">加急</span>}
                    </td>
                    <td>
                      <div className="cell-name">
                        {o.recipient || '—'}
                        {o.phone && <span className="cell-phone">{o.phone}</span>}
                      </div>
                      {o.installerPhone && <div className="cell-sub">安装电话 {o.installerPhone}</div>}
                    </td>
                    <td className="cell-address">
                      <div className="addr-region">{[o.province, o.city, o.district, o.street].filter(Boolean).join(' ') || '—'}</div>
                      <div className="addr-detail" title={buildFullAddress(o)}>
                        {o.address || '—'}
                      </div>
                      {failed && (
                        <div className="addr-error">
                          <CircleAlert size={12} />
                          {o.geoError || '定位失败'}
                        </div>
                      )}
                    </td>
                    <td className="col-right">
                      <div className="cell-vol">
                        <b>{fmtVol(o.volume)}</b> m³
                      </div>
                      <div className="cell-sub">{o.packages} 件</div>
                    </td>
                    <td>
                      <div className="cell-date">{o.appointmentDate || <span className="muted">未预约</span>}</div>
                      <div className="cell-sub">{o.installDate ? `安装 ${o.installDate}` : '安装 —'}</div>
                    </td>
                    <td>
                      <div>{o.installer || <span className="muted">—</span>}</div>
                      <div className="cell-sub">{o.warehouse || ''}</div>
                    </td>
                    <td>
                      <span className={`geo-badge ${sourceTone}`}>
                        <i />
                        {failed ? '定位失败' : coordSourceLabel(o.coordSource)}
                      </span>
                      {o.geoLevel && !failed && <div className="cell-sub">{o.geoLevel}</div>}
                    </td>
                    <td>
                      {veh ? (
                        <span className="veh-chip">
                          <i style={{ background: veh.color }} />
                          {veh.name}
                        </span>
                      ) : (
                        <span className="muted">{!plan ? '—' : !o.selected ? '未纳入' : '待规划'}</span>
                      )}
                    </td>
                    <td className="col-center">
                      <button type="button" className="row-edit-btn" onClick={() => onEditOrder(o)}>
                        <Pencil size={13} />
                        编辑
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!visible.length && (
                <tr>
                  <td colSpan={10}>
                    <div className="table-empty">
                      <span>{orders.length ? '没有符合当前筛选条件的订单' : '还没有订单'}</span>
                      {hasFilter && (
                        <button type="button" className="text-btn" onClick={resetFilters}>
                          清除筛选条件
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <footer className="table-foot">
          <span>
            {filtered.length
              ? `第 ${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, filtered.length)} 条，共 ${filtered.length} 条`
              : '共 0 条'}
            <em> · 修改地址后需重新规划以重新定位；未勾选的订单不参与规划。</em>
          </span>
          <div className="pager">
            <label className="pager-size">
              每页
              <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} aria-label="每页条数">
                {[25, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              条
            </label>
            <button type="button" className="pager-btn" onClick={() => setPage(Math.max(1, safePage - 1))} disabled={safePage <= 1} aria-label="上一页">
              <ChevronLeft size={15} />
            </button>
            {pageWindow(safePage, totalPages).map((p, i) =>
              p === '…' ? (
                <span key={`gap-${i}`} className="pager-gap">
                  …
                </span>
              ) : (
                <button
                  key={p}
                  type="button"
                  className={`pager-btn ${p === safePage ? 'is-active' : ''}`}
                  onClick={() => setPage(p)}
                  aria-current={p === safePage ? 'page' : undefined}
                >
                  {p}
                </button>
              ),
            )}
            <button
              type="button"
              className="pager-btn"
              onClick={() => setPage(Math.min(totalPages, safePage + 1))}
              disabled={safePage >= totalPages}
              aria-label="下一页"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
