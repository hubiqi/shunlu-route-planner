import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info, LoaderCircle, X } from 'lucide-react';
import type { ProgressState } from '../types';

export interface ToastItem {
  id: number;
  kind: 'success' | 'error' | 'info';
  message: string;
}

export function ToastStack({ toasts, onDismiss }: { toasts: ToastItem[]; onDismiss: (id: number) => void }) {
  if (!toasts.length) return null;
  return createPortal(
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`} role="status">
          {t.kind === 'success' && <CheckCircle2 size={17} />}
          {t.kind === 'error' && <AlertCircle size={17} />}
          {t.kind === 'info' && <Info size={17} />}
          <span>{t.message}</span>
          <button type="button" className="toast-close" onClick={() => onDismiss(t.id)} aria-label="关闭提示">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}

interface ProgressOverlayProps {
  progress: ProgressState;
  onCancel: () => void;
}

const PHASE_LABEL: Record<ProgressState['phase'], string> = {
  geocoding: '高德定位',
  routing: '驾车路线',
  planning: '路线求解',
};

export function ProgressOverlay({ progress, onCancel }: ProgressOverlayProps) {
  const ratio = progress.total > 0 ? Math.min(1, progress.current / progress.total) : 0;
  const pctText = `${Math.round(ratio * 100)}%`;
  return createPortal(
    <div className="progress-backdrop" role="alertdialog" aria-modal="true" aria-label="正在规划">
      <div className="progress-card">
        <div className="progress-top">
          <div className="progress-spinner">
            <LoaderCircle size={26} />
          </div>
          <div>
            <div className="progress-eyebrow">{PHASE_LABEL[progress.phase]}</div>
            <div className="progress-title">{progress.phase === 'geocoding' ? '正在解析收货地址…' : progress.phase === 'routing' ? '正在计算驾车路线…' : '正在规划车辆与站序…'}</div>
          </div>
        </div>
        <div className="progress-label">
          <span>{progress.label}</span>
          <strong>
            {progress.phase !== 'planning' && progress.total > 0 ? `${progress.current} / ${progress.total}` : ''} {progress.total > 0 && progress.phase !== 'planning' ? `· ${pctText}` : ''}
          </strong>
        </div>
        <div className="progress-bar">
          <div className="progress-bar-fill" style={{ width: `${progress.phase === 'planning' ? 100 : Math.max(4, ratio * 100)}%` }} />
        </div>
        <p className="progress-hint">
          {progress.phase === 'geocoding'
            ? '正在通过高德地理编码定位仓库与各收货地址，相同地址只查询一次并自动缓存。请保持页面打开。'
            : '正在通过高德驾车接口计算每辆车的实际里程、在途时长与路线轨迹。'}
        </p>
        <div className="progress-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
            取消规划
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
