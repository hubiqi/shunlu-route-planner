import { Download, Layers, Printer, Truck } from 'lucide-react';
import type { Plan } from '../types';
import { fmtVol2, pct } from '../lib/labels';
import { LoadingSheet } from './LoadingSheet';

interface LoadingSheetsProps {
  plan: Plan;
  vehicleId: string; // 'all' | routeId
  onVehicleChange: (id: string) => void;
  onPrintCurrent: () => void;
  onPrintAll: () => void;
  onExport: () => void;
}

export function LoadingSheets({ plan, vehicleId, onVehicleChange, onPrintCurrent, onPrintAll, onExport }: LoadingSheetsProps) {
  const found = plan.routes.find((r) => r.id === vehicleId);
  const isAll = vehicleId === 'all' || !found;
  const routes = isAll ? plan.routes : [found];
  const totalStops = plan.metrics.stops;

  return (
    <div className="loading-tab">
      <section className="card loading-toolbar">
        <div className="loading-toolbar-top">
          <div className="loading-heading">
            <span className="summary-kicker">
              <Truck size={14} />
              装车单
            </span>
            <h2>先送后装，卸货不翻找</h2>
            <p>
              共 {plan.routes.length} 辆车、{totalStops} 个站点。装车顺序与送达顺序相反：最后一站最先装进车厢内侧，首站最后装、靠近车尾门。
            </p>
          </div>
          <div className="loading-actions">
            {isAll ? (
              <button type="button" className="btn btn-primary" onClick={onPrintAll}>
                <Printer size={16} />
                打印全部（{plan.routes.length} 辆）
              </button>
            ) : (
              <>
                <button type="button" className="btn btn-primary" onClick={onPrintCurrent}>
                  <Printer size={16} />
                  打印 {found?.name} 装车单
                </button>
                <button type="button" className="btn btn-secondary" onClick={onPrintAll}>
                  <Printer size={16} />
                  打印全部
                </button>
              </>
            )}
            <button type="button" className="btn btn-secondary" onClick={onExport}>
              <Download size={16} />
              导出 Excel
            </button>
          </div>
        </div>

        <div className="veh-pills" role="tablist" aria-label="选择车辆装车单">
          {plan.routes.map((r) => {
            const active = vehicleId === r.id;
            return (
              <button
                key={r.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`veh-pill ${active ? 'is-active' : ''}`}
                onClick={() => onVehicleChange(r.id)}
              >
                <span className="chip-dot" style={{ background: r.color }} />
                <span className="veh-pill-name">{r.name}</span>
                <span className="veh-pill-meta">
                  {r.stopCount} 站 · {fmtVol2(r.volume)} 方
                </span>
                <span className={`veh-pill-rate ${r.loadRate >= 0.99 ? 'is-high' : ''}`}>{pct(r.loadRate, 0)}</span>
              </button>
            );
          })}
          <button
            type="button"
            role="tab"
            aria-selected={vehicleId === 'all'}
            className={`veh-pill veh-pill-all ${vehicleId === 'all' ? 'is-active' : ''}`}
            onClick={() => onVehicleChange('all')}
          >
            <Layers size={14} />
            <span className="veh-pill-name">全部车辆</span>
            <span className="veh-pill-meta">{plan.routes.length} 份装车单</span>
          </button>
        </div>

        <div className="loading-print-hint">
          打印提示：A4 横向、每辆车自动分页；如浏览器弹出打印窗口，请选择「横向」并关闭页眉页脚以获得最佳效果。
        </div>
      </section>

      {isAll && plan.routes.length > 1 && (
        <div className="sheet-index card">
          <span className="sheet-index-title">本次打印 / 查看包含</span>
          <div className="sheet-index-list">
            {plan.routes.map((r) => (
              <button key={r.id} type="button" className="sheet-index-item" onClick={() => onVehicleChange(r.id)}>
                <span className="chip-dot" style={{ background: r.color }} />
                {r.name}
                <em>
                  {r.stopCount} 站 · {pct(r.loadRate, 0)}
                </em>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={`sheet-stack ${isAll ? 'is-all' : ''}`}>
        {routes.map((r) => (
          <LoadingSheet key={r.id} plan={plan} route={r} />
        ))}
      </div>
    </div>
  );
}
