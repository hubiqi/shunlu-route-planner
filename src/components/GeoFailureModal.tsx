import { MapPinOff, RotateCcw, SkipForward, TriangleAlert, Warehouse } from 'lucide-react';
import { Modal } from './Modal';
import type { GeoFailure } from '../lib/runner';

interface GeoFailureModalProps {
  failures: GeoFailure[];
  onRetry: () => void;
  onSkip: () => void;
  onClose: () => void;
}

export function GeoFailureModal({ failures, onRetry, onSkip, onClose }: GeoFailureModalProps) {
  const depotFailures = failures.filter((f) => f.kind === 'depot');
  const stopFailures = failures.filter((f) => f.kind === 'stop');
  const skipOrders = stopFailures.reduce((s, f) => s + f.uids.length, 0);
  const total = failures.length;

  return (
    <Modal
      title={`有 ${total} 个地址未能定位`}
      subtitle="已成功的地址已保存并缓存；重试只会重新查询失败项"
      icon={<MapPinOff size={18} />}
      onClose={onClose}
      size="md"
      footer={
        <div className="failure-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            稍后处理
          </button>
          <div className="failure-foot-right">
            <button type="button" className="btn btn-secondary" onClick={onSkip} disabled={depotFailures.length > 0 || skipOrders === 0}>
              <SkipForward size={15} />
              跳过失败订单（{skipOrders} 单）
            </button>
            <button type="button" className="btn btn-primary" onClick={onRetry}>
              <RotateCcw size={15} />
              重试失败项
            </button>
          </div>
        </div>
      }
    >
      {depotFailures.length > 0 && (
        <div className="callout callout-red failure-depot-callout">
          <Warehouse size={16} />
          <span>集货点未能定位，无法跳过。请检查集货点地址（可在左侧「集货点」中选择其他地址），然后重试。</span>
        </div>
      )}
      <p className="failure-intro">
        高德未返回可用坐标。可以先补充 / 修正地址后重试，或跳过这些订单先规划其余订单。跳过的订单会保留在订单明细中（不勾选），可随时修正后重新勾选。
      </p>
      <ul className="failure-list">
        {failures.map((f, i) => (
          <li key={`${f.kind}-${i}`} className={f.kind === 'depot' ? 'is-depot' : ''}>
            <span className="failure-icon">
              <TriangleAlert size={15} />
            </span>
            <div className="failure-main">
              <div className="failure-addr">
                {f.kind === 'depot' && <em className="failure-kind">集货点</em>}
                {f.address}
              </div>
              <div className="failure-err">{f.error}</div>
              {f.uids.length > 0 && <div className="failure-meta">影响 {f.uids.length} 个订单</div>}
            </div>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
