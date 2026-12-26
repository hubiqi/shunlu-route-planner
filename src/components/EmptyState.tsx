import { useRef, useState } from 'react';
import {
  ArrowRight,
  ClipboardList,
  FileSpreadsheet,
  KeyRound,
  MapPin,
  PackageCheck,
  Route as RouteIcon,
  ShieldCheck,
  Sparkles,
  Upload,
  UploadCloud,
} from 'lucide-react';
import { BrandLockup } from './Brand';

interface EmptyStateProps {
  onLoadSample: () => void;
  onPickFile: (file: File) => void;
  onOpenSettings: () => void;
  sampleNotice: string;
}

export function EmptyState({ onLoadSample, onPickFile, onOpenSettings, sampleNotice }: EmptyStateProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  const openPicker = () => inputRef.current?.click();

  return (
    <div className="empty-page">
      <header className="empty-header">
        <BrandLockup />
        <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenSettings}>
          <KeyRound size={15} />
          高德 Key 设置
        </button>
      </header>

      <main className="empty-main">
        <section className="hero-copy">
          <span className="eyebrow">
            <span className="eyebrow-dot" />
            配送路线规划 · 装车单 · 订单管理
          </span>
          <h1>
            让每一车都顺路，
            <br />
            让装车<span className="hl">不再靠记忆</span>。
          </h1>
          <p className="hero-lead">
            导入安装管理报表，按订单体积自动配载、规划最少用车与最优站序，并生成一张「先送后装」的装车单：首站最后装、靠车门，卸货不翻找。
          </p>

          <div className="hero-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={openPicker}>
              <Upload size={18} />
              导入安装管理报表
            </button>
            <button type="button" className="btn btn-secondary btn-lg" onClick={onLoadSample}>
              <Sparkles size={18} />
              加载示例数据
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="visually-hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onPickFile(f);
                e.target.value = '';
              }}
            />
          </div>
          <p className="hero-formats">支持 .xlsx / .xls / .csv · 自动识别表头，无需调整报表格式</p>

          <ul className="feature-list">
            <li>
              <span className="feature-icon">
                <PackageCheck size={18} />
              </span>
              <div>
                <strong>按体积智能配载</strong>
                <span>车辆容量默认 8 m³、随时可调；严格不超载，自动压缩用车数量。</span>
              </div>
            </li>
            <li>
              <span className="feature-icon">
                <RouteIcon size={18} />
              </span>
              <div>
                <strong>顺路不绕远</strong>
                <span>高德地址定位 + 驾车路线；合并同址订单，自动优化每辆车的送达顺序。</span>
              </div>
            </li>
            <li>
              <span className="feature-icon">
                <ClipboardList size={18} />
              </span>
              <div>
                <strong>先送后装装车单</strong>
                <span>装车顺序 = 送达倒序，清晰标注每站装车位置，可打印、可导出 Excel。</span>
              </div>
            </li>
          </ul>

          <div className="privacy-note">
            <ShieldCheck size={16} />
            <span>
              订单数据只在本机浏览器中处理，不会上传到服务器；示例数据已脱敏。高德定位由浏览器直接请求高德接口。
            </span>
          </div>
        </section>

        <section
          className={`hero-art ${drag ? 'is-drag' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files?.[0];
            if (f) onPickFile(f);
          }}
          aria-label="导入示例插图"
        >
          <div className="art-canvas">
            <svg viewBox="0 0 460 360" className="art-svg" role="img" aria-hidden="true">
              <defs>
                <linearGradient id="art-bg" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#EEF3EC" />
                  <stop offset="1" stopColor="#E3ECE6" />
                </linearGradient>
                <filter id="art-shadow" x="-30%" y="-30%" width="160%" height="160%">
                  <feDropShadow dx="0" dy="6" stdDeviation="8" floodColor="#1E3A32" floodOpacity="0.18" />
                </filter>
              </defs>
              <rect width="460" height="360" rx="28" fill="url(#art-bg)" />
              <path d="M-20 84 C70 40 150 104 252 72 S400 20 486 64 L486 -20 L-20 -20Z" fill="#D5E5DA" />
              <path d="M-20 296 C100 266 184 320 300 292 S420 264 486 286 L486 390 L-20 390Z" fill="#D7E6DC" />
              <circle cx="70" cy="112" r="42" fill="#CFE1D5" />
              <circle cx="392" cy="196" r="56" fill="#CFE1D5" />
              <path d="M318 -12 C296 74 372 132 350 214 S306 318 362 386" stroke="#C5DDEB" strokeWidth="24" fill="none" strokeLinecap="round" />
              {/* roads */}
              <g fill="none" stroke="#FFFFFF" strokeLinecap="round">
                <path d="M-20 170 C84 156 160 196 268 176 S408 120 486 134" strokeWidth="12" />
                <path d="M108 -20 C120 86 88 176 138 270 S192 344 176 390" strokeWidth="11" />
                <path d="M-20 284 C74 272 118 260 200 280 S356 314 486 262" strokeWidth="10" />
                <path d="M262 -20 C252 56 274 98 262 154" strokeWidth="8" />
                <path d="M-20 84 C70 72 120 60 190 34" strokeWidth="7" />
              </g>
              <g fill="none" stroke="#E9E2D5" strokeWidth="1.6" strokeDasharray="2 9" strokeLinecap="round">
                <path d="M-20 170 C84 156 160 196 268 176 S408 120 486 134" />
                <path d="M108 -20 C120 86 88 176 138 270 S192 344 176 390" />
                <path d="M-20 284 C74 272 118 260 200 280 S356 314 486 262" />
              </g>
              {/* route */}
              <path
                d="M62 298 C92 286 86 240 118 224 C152 208 152 164 198 148 C242 132 262 112 320 92"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="10"
                strokeLinecap="round"
                opacity="0.95"
              />
              <path
                d="M62 298 C92 286 86 240 118 224 C152 208 152 164 198 148 C242 132 262 112 320 92"
                fill="none"
                stroke="#1D6B5C"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray="0.1 11"
                className="art-route-dash"
              />
              {/* depot */}
              <g transform="translate(62,298)" filter="url(#art-shadow)">
                <circle r="19" fill="#FFFFFF" />
                <circle r="14" fill="#1D6B5C" />
                <text y="4.5" textAnchor="middle" fontSize="12" fontWeight="700" fill="#FFFFFF">
                  仓
                </text>
              </g>
              {/* stops */}
              <g transform="translate(118,224)" filter="url(#art-shadow)">
                <circle r="17" fill="#FFFFFF" />
                <circle r="12.5" fill="#D9772B" />
                <text y="4.5" textAnchor="middle" fontSize="13" fontWeight="800" fill="#FFFFFF">
                  1
                </text>
              </g>
              <g transform="translate(198,148)" filter="url(#art-shadow)">
                <circle r="17" fill="#FFFFFF" />
                <circle r="12.5" fill="#2F62A8" />
                <text y="4.5" textAnchor="middle" fontSize="13" fontWeight="800" fill="#FFFFFF">
                  2
                </text>
              </g>
              <g transform="translate(320,92)" filter="url(#art-shadow)">
                <circle r="17" fill="#FFFFFF" />
                <circle r="12.5" fill="#B14D6B" />
                <text y="4.5" textAnchor="middle" fontSize="13" fontWeight="800" fill="#FFFFFF">
                  3
                </text>
              </g>
              {/* truck */}
              <g transform="translate(346,250)" filter="url(#art-shadow)">
                <rect x="0" y="0" width="78" height="42" rx="10" fill="#173A34" />
                <rect x="8" y="9" width="38" height="24" rx="5" fill="#FFFFFF" opacity="0.92" />
                <path d="M50 14 h16 l9 11 v13 h-25 z" fill="#F5B36C" />
                <circle cx="21" cy="44" r="7" fill="#173A34" stroke="#FFFFFF" strokeWidth="3" />
                <circle cx="62" cy="44" r="7" fill="#173A34" stroke="#FFFFFF" strokeWidth="3" />
              </g>
            </svg>
          </div>

          <div className="art-sheet" aria-hidden="true">
            <div className="art-sheet-head">
              <div>
                <span className="art-sheet-kicker">装车单 · 1号车</span>
                <strong>先送后装</strong>
              </div>
              <span className="art-sheet-tag">7.97 / 8 方</span>
            </div>
            <div className="art-sheet-rows">
              {[
                { seq: 1, name: '首站 · 最后装', width: '58%', color: '#D9772B' },
                { seq: 2, name: '第 2 站', width: '72%', color: '#2F62A8' },
                { seq: 3, name: '末站 · 最先装', width: '46%', color: '#1D6B5C' },
              ].map((r) => (
                <div className="art-row" key={r.seq}>
                  <span className="art-seq" style={{ background: r.color }}>
                    {r.seq}
                  </span>
                  <span className="art-bar" style={{ width: r.width }} />
                  <span className="art-note">{r.name}</span>
                </div>
              ))}
            </div>
            <div className="art-truck">
              <span>车尾门</span>
              <div className="art-truck-boxes">
                <i style={{ background: '#F6DCC6' }}>1</i>
                <i style={{ background: '#D5E1F1' }}>2</i>
                <i style={{ background: '#CFE5DD' }}>3</i>
              </div>
              <span>车头</span>
            </div>
          </div>

          <div className="art-float art-float-top">
            <MapPin size={15} />
            <span>高德定位 · 驾车路线</span>
          </div>
          <div className="art-float art-float-bottom">
            <FileSpreadsheet size={15} />
            <span>拖入 Excel 立即开始</span>
            <ArrowRight size={14} />
          </div>

          <div className={`art-drop ${drag ? 'show' : ''}`}>
            <UploadCloud size={34} />
            <strong>松开鼠标，导入报表</strong>
            <span>支持 .xlsx / .xls / .csv</span>
          </div>
        </section>
      </main>

      <footer className="empty-footer">
        <span>
          <ShieldCheck size={14} /> {sampleNotice}
        </span>
      </footer>
    </div>
  );
}
