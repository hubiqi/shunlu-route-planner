import { MapPin, RefreshCw, Route, Truck } from 'lucide-react';
import { fmtVol2 } from '../lib/labels';

interface PlanPlaceholderProps {
  selectedCount: number;
  stopCount: number;
  selectedVolume: number;
  capacity: number;
  onReplan: () => void;
  busy: boolean;
}

export function PlanPlaceholder({ selectedCount, stopCount, selectedVolume, capacity, onReplan, busy }: PlanPlaceholderProps) {
  return (
    <section className="card plan-placeholder">
      <div className="pp-icon">
        <Route size={30} />
      </div>
      <h2>{selectedCount ? '订单已就绪，等待生成路线方案' : '请先勾选要配送的订单'}</h2>
      <p>
        已选 <strong>{selectedCount}</strong> 单，合并为 <strong>{stopCount}</strong> 个站点，共 <strong>{fmtVol2(selectedVolume)} m³</strong>，车辆容量 {capacity} m³/车。
        点击「开始规划」后，将先通过高德定位仓库与各站点，再计算车辆配载、送达顺序与驾车路线。
      </p>
      <button type="button" className="btn btn-primary btn-lg" onClick={onReplan} disabled={busy || !selectedCount}>
        <RefreshCw size={17} />
        开始规划
      </button>
      <div className="pp-steps">
        <div className="pp-step">
          <span className="pp-step-icon">
            <MapPin size={17} />
          </span>
          <div>
            <strong>高德定位</strong>
            <span>仓库 + 每个站点，同址只查一次并缓存</span>
          </div>
        </div>
        <div className="pp-step-arrow">→</div>
        <div className="pp-step">
          <span className="pp-step-icon">
            <Truck size={17} />
          </span>
          <div>
            <strong>车辆配载与站序</strong>
            <span>体积约束装箱，最少用车、最短里程</span>
          </div>
        </div>
        <div className="pp-step-arrow">→</div>
        <div className="pp-step">
          <span className="pp-step-icon">
            <Route size={17} />
          </span>
          <div>
            <strong>驾车路线与装车单</strong>
            <span>高德驾车里程 / 轨迹，自动生成先送后装装车单</span>
          </div>
        </div>
      </div>
    </section>
  );
}
