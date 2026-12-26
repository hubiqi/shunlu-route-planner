import { useState } from 'react';
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  PlugZap,
  ShieldCheck,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { Modal } from './Modal';
import { testAmapKey } from '../lib/amap';
import { DEFAULT_AMAP_KEY, geocodeCacheCount } from '../lib/storage';

interface SettingsModalProps {
  amapKey: string;
  onSave: (key: string) => void;
  onClose: () => void;
  onClearCache: () => void;
  onClearAll: () => void;
}

type TestState = { status: 'idle' | 'testing' | 'ok' | 'error'; msg?: string };

export function SettingsModal({ amapKey, onSave, onClose, onClearCache, onClearAll }: SettingsModalProps) {
  const [key, setKey] = useState(amapKey);
  const [show, setShow] = useState(false);
  const [test, setTest] = useState<TestState>({ status: 'idle' });
  const [cacheN, setCacheN] = useState(() => geocodeCacheCount());

  const trimmed = key.trim();
  const isDefault = trimmed === DEFAULT_AMAP_KEY;
  const canSave = trimmed.length > 0 && trimmed !== amapKey;

  const runTest = async () => {
    if (!trimmed) {
      setTest({ status: 'error', msg: '请输入高德 Key' });
      return;
    }
    setTest({ status: 'testing' });
    try {
      await testAmapKey(trimmed);
      setTest({ status: 'ok', msg: '连接成功，Key 可用于地理编码与驾车路线' });
    } catch (e) {
      setTest({ status: 'error', msg: e instanceof Error ? e.message : String(e) });
    }
  };

  const handleSave = () => {
    if (!trimmed) return;
    onSave(trimmed);
    onClose();
  };

  return (
    <Modal
      title="高德设置与本机数据"
      subtitle="配置高德 Web 服务 Key，管理定位缓存与浏览器本地数据"
      icon={<KeyRound size={18} />}
      onClose={onClose}
      size="md"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            关闭
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSave} disabled={!canSave}>
            {canSave ? '保存 Key' : trimmed ? 'Key 未修改' : '请输入 Key'}
          </button>
        </>
      }
    >
      <section className="settings-section">
        <div className="settings-label-row">
          <label className="settings-label" htmlFor="amap-key-input">
            <PlugZap size={15} />
            高德 Web 服务 Key
          </label>
          {isDefault ? <span className="tag tag-soft">内置测试 Key</span> : <span className="tag tag-green">自定义 Key</span>}
        </div>
        <div className="key-input-row">
          <div className="key-input-wrap">
            <input
              id="amap-key-input"
              className="input key-input"
              type={show ? 'text' : 'password'}
              value={key}
              onChange={(e) => {
                setKey(e.target.value);
                setTest({ status: 'idle' });
              }}
              placeholder="粘贴高德开放平台 Web 服务 Key"
              autoComplete="off"
              spellCheck={false}
            />
            <button type="button" className="key-eye" onClick={() => setShow((v) => !v)} aria-label={show ? '隐藏 Key' : '显示 Key'}>
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          <button type="button" className="btn btn-secondary" onClick={runTest} disabled={test.status === 'testing'}>
            {test.status === 'testing' ? <LoaderCircle size={15} className="spin" /> : <PlugZap size={15} />}
            测试连接
          </button>
        </div>
        {test.status === 'ok' && (
          <div className="test-result is-ok">
            <CheckCircle2 size={15} />
            {test.msg}
          </div>
        )}
        {test.status === 'error' && (
          <div className="test-result is-error">
            <TriangleAlert size={15} />
            {test.msg}
          </div>
        )}
        <p className="settings-hint">
          请使用高德开放平台「<strong>Web 服务</strong>」类型的 Key（不是 JS API Key）。本应用在浏览器中通过 JSONP 直接调用高德地理编码、POI 搜索与驾车路线接口，无需配置 JS API 安全密钥。当前默认使用内置测试 Key，如遇调用量受限可替换为你自己的 Key；Key 仅保存在本机浏览器。
        </p>
      </section>

      <section className="settings-section settings-grid">
        <div className="settings-tile">
          <div className="settings-tile-head">
            <Database size={16} />
            <strong>定位缓存</strong>
          </div>
          <p>
            已缓存 <b>{cacheN}</b> 条地址坐标（30 天有效）。再次规划或导入相同地址时直接复用，可减少高德调用次数、加快规划速度。
          </p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              onClearCache();
              setCacheN(geocodeCacheCount());
            }}
            disabled={cacheN === 0}
          >
            <Trash2 size={14} />
            清除缓存
          </button>
        </div>

        <div className="settings-tile settings-tile-danger">
          <div className="settings-tile-head">
            <ShieldCheck size={16} />
            <strong>本机数据</strong>
          </div>
          <p>清空浏览器中保存的订单、方案、参数、Key 与坐标缓存，恢复到初始空状态。此操作不可撤销。</p>
          <button type="button" className="btn btn-ghost btn-sm btn-danger-text" onClick={onClearAll}>
            <Trash2 size={14} />
            清空本机全部数据
          </button>
        </div>
      </section>
    </Modal>
  );
}
