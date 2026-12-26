import { APP_NAME, APP_TAGLINE } from '../lib/labels';

export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 36 36" width={size} height={size}>
        <defs>
          <linearGradient id="brand-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2A8775" />
            <stop offset="1" stopColor="#154E44" />
          </linearGradient>
        </defs>
        <rect width="36" height="36" rx="11" fill="url(#brand-grad)" />
        <path
          d="M8 26.5 C15.5 26.5 12.4 15 19.5 15 C22.5 15 22.8 12.6 24.2 11.2"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.5"
          strokeLinecap="round"
          opacity="0.94"
        />
        <circle cx="8" cy="26.5" r="2.5" fill="#F5B36C" />
        <path
          d="M25.5 4.8c-3.1 0-5.6 2.5-5.6 5.6 0 4.2 5.6 9 5.6 9s5.6-4.8 5.6-9c0-3.1-2.5-5.6-5.6-5.6z"
          fill="#F5B36C"
        />
        <circle cx="25.5" cy="10.4" r="2" fill="#1B5E52" />
      </svg>
    </span>
  );
}

export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <div className="brand-lockup">
      <BrandMark size={compact ? 32 : 38} />
      <div className="brand-text">
        <strong>{APP_NAME}</strong>
        {!compact && <span>{APP_TAGLINE}</span>}
      </div>
    </div>
  );
}
