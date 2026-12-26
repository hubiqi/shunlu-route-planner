import type { ReactNode } from 'react';
import { ClipboardList, KeyRound, ListChecks, Route } from 'lucide-react';
import type { AppTab } from '../lib/storage';
import type { Plan } from '../types';
import { BrandLockup } from './Brand';

interface HeaderProps {
  activeTab: AppTab;
  onTab: (tab: AppTab) => void;
  plan: Plan | null;
  dirty: boolean;
  demo: boolean;
  hasData: boolean;
  onOpenSettings: () => void;
}

export function Header({ activeTab, onTab, plan, dirty, demo, hasData, onOpenSettings }: HeaderProps) {
  const tabs: { id: AppTab; label: string; icon: ReactNode; badge?: string }[] = [
    { id: 'plan', label: '路线规划', icon: <Route size={16} /> },
    { id: 'loading', label: '装车单', icon: <ClipboardList size={16} />, badge: plan ? String(plan.metrics.vehicles) : undefined },
    { id: 'orders', label: '订单明细', icon: <ListChecks size={16} /> },
  ];

  return (
    <header className="app-header">
      <div className="app-header-inner">
        <div className="header-left">
          <BrandLockup />
        </div>

        <nav className="tabs" aria-label="主导航">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`tab-btn ${activeTab === t.id ? 'is-active' : ''}`}
              onClick={() => onTab(t.id)}
              disabled={!hasData}
              aria-current={activeTab === t.id ? 'page' : undefined}
            >
              {t.icon}
              <span>{t.label}</span>
              {t.badge && <span className="tab-badge">{t.badge}</span>}
              {t.id === 'plan' && dirty && <span className="tab-dot" title="有未应用的更改" />}
            </button>
          ))}
        </nav>

        <div className="header-right">
          {hasData && demo && (
            <span className="chip chip-amber" title="当前使用已脱敏的示例数据与演示坐标">
              演示数据
            </span>
          )}
          {hasData && dirty && (
            <span className="chip chip-amber soft-pulse" title="参数或订单已变更，重新规划后生效">
              待重新规划
            </span>
          )}
          <button type="button" className="btn btn-secondary btn-sm key-btn" onClick={onOpenSettings} title="配置高德 Key 与数据">
            <span className="key-dot" />
            <KeyRound size={15} />
            <span className="key-btn-label">高德设置</span>
          </button>
        </div>
      </div>
    </header>
  );
}
