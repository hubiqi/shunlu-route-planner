import { ClipboardList, Download, RefreshCw, Route } from 'lucide-react';
import type { Plan } from '../types';
import { fmtVol2, pct, routingLabel } from '../lib/labels';
import { formatClock, formatDuration } from '../lib/planner';
import { formatDateTimeCN } from '../lib/export';

interface SummaryBarProps {
  plan: Plan;
  dirty: boolean;
  onExport: () => void;
  onGoLoading: () => void;
  onReplan: () => void;
  onForceAmap: () => void;
  busy: boolean;
}

function startMinutes(t: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t || '');
  if (!m) return 8 * 60;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

export function SummaryBar({ plan, dirty, onExport, onGoLoading, onReplan, onForceAmap, busy }: SummaryBarProps) {
  const m = plan.metrics;
  const finish = formatClock(startMinutes(plan.departureTime) + m.totalSpan / 60);
  const km = (m.totalDistance / 1000).toFixed(m.totalDistance >= 100000 ? 0 : 1);

  const callout = dirty ? (
    <div className="callout callout-amber">
      <RefreshCw size={16} />
      <span>参数或订单已有变更，当前方案尚未更新。</span>
      <button type="button" className="btn btn-accent btn-sm" onClick={onReplan} disabled={busy}>
        <RefreshCw size={14} />
        立即重新规划
      </button>
    </div>
  ) : plan.demo ? (
    <div className="callout callout-blue">
      <Route size={16} />
      <span>
        当前方案使用<strong>演示坐标与估算里程</strong>，用于展示完整流程；使用高德实算将按真实地址定位并计算驾车路线。
      </span>
      <button type="button" className="btn btn-secondary btn-sm" onClick={onForceAmap} disabled={busy}>
        <Route size={14} />
        用高德实算本方案
      </button>
    </div>
  ) : plan.routingMode === 'estimate' ? (
    <div className="callout callout-amber">
      <Route size={16} />
      <span>当前里程与在途时长来自路网估算（高德驾车路线未生效），可在高德设置中检查 Key 后重新规划。</span>
    </div>
  ) : null;

  return (
    <section className="summary-card" aria-label="方案概览">
      <div className="summary-main">
        <div className="summary-title">
          <span className="summary-kicker">
            <span className={`live-dot ${plan.demo ? 'is-amber' : ''}`} />
            {plan.demo ? '演示方案' : '当前配送方案'}
          </span>
          <h2>
            {m.vehicles} 辆车，{m.stops} 站
          </h2>
          <div className="summary-tags">
            <span className={`tag tag-routing tag-${plan.routingMode}`}>{routingLabel(plan.routingMode)}</span>
            <span className="summary-time">制单 {formatDateTimeCN(plan.createdAt)}</span>
          </div>
          <span className="summary-algo" title={plan.algorithm}>
            算法：{plan.algorithm}
          </span>
        </div>

        <div className="summary-metrics" role="list">
          <div className="metric" role="listitem">
            <span className="metric-label">用车</span>
            <div className="metric-value">
              <strong>{m.vehicles}</strong>
              <span>辆</span>
            </div>
            <span className="metric-sub">
              理论下限 {m.minVehicles} 辆{m.vehicles === m.minVehicles ? ' · 已达最少' : ` · 多 ${m.vehicles - m.minVehicles} 辆`}
            </span>
          </div>
          <div className="metric" role="listitem">
            <span className="metric-label">站点 / 订单</span>
            <div className="metric-value">
              <strong>{m.stops}</strong>
              <span>站</span>
              <em>/</em>
              <strong>{m.orders}</strong>
              <span>单</span>
            </div>
            <span className="metric-sub">{m.packages} 件包裹 · 同址订单已合并</span>
          </div>
          <div className="metric" role="listitem">
            <span className="metric-label">总体积</span>
            <div className="metric-value">
              <strong>{fmtVol2(m.volume)}</strong>
              <span>m³</span>
            </div>
            <span className="metric-sub">
              {m.capacity} m³/车 · 平均装载率 {pct(m.avgLoadRate, 0)}
            </span>
          </div>
          <div className="metric" role="listitem">
            <span className="metric-label">总里程</span>
            <div className="metric-value">
              <strong>{km}</strong>
              <span>km</span>
            </div>
            <span className="metric-sub">{plan.returnToDepot ? '含返回仓库' : '单程，不含返仓'}</span>
          </div>
          <div className="metric" role="listitem">
            <span className="metric-label">最长在途</span>
            <div className="metric-value">
              <strong>{formatDuration(m.totalSpan, true)}</strong>
            </div>
            <span className="metric-sub">
              各车驾驶合计 {formatDuration(m.totalDuration, true)} · 每站 {plan.serviceMinutes} 分
            </span>
          </div>
          <div className="metric" role="listitem">
            <span className="metric-label">预计完成</span>
            <div className="metric-value">
              <strong>{finish}</strong>
            </div>
            <span className="metric-sub">
              {plan.departureTime} 发车 · {plan.returnToDepot ? '末车返仓' : '末站送完'}
            </span>
          </div>
        </div>
      </div>

      <div className="summary-side">
        <div className="summary-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={onGoLoading}>
            <ClipboardList size={15} />
            装车单
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onExport}>
            <Download size={15} />
            导出 Excel
          </button>
        </div>
        {callout}
      </div>

      {plan.warnings.filter((w) => !plan.demo || !w.includes('演示坐标')).length > 0 && (
        <details className="summary-warnings">
          <summary>
            提示 {plan.warnings.filter((w) => !plan.demo || !w.includes('演示坐标')).length} 条
          </summary>
          <ul>
            {plan.warnings
              .filter((w) => !plan.demo || !w.includes('演示坐标'))
              .map((w, i) => (
                <li key={i}>{w}</li>
              ))}
          </ul>
        </details>
      )}
    </section>
  );
}
