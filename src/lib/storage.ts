import type { Depot, DepotOption, GeocodeResult, Order, Plan, Settings } from '../types';

export const DEFAULT_AMAP_KEY = 'e998310eb24d067f42e251ea6cff499e';
const AMAP_CFG_KEY = 'shunlu.amap.v1';
const GEO_CACHE_KEY = 'shunlu.geocode.v1';
const APP_STATE_KEY = 'shunlu.state.v1';
const CACHE_TTL_MS = 30 * 24 * 3600 * 1000;

export type AppTab = 'plan' | 'loading' | 'orders';

export interface PersistedState {
  version: 1;
  orders: Order[];
  depots: DepotOption[];
  depot: Depot | null;
  settings: Settings;
  plan: Plan | null;
  importSource: 'sample' | 'file' | null;
  activeTab: AppTab;
  selectedRouteId: string | null;
}

export interface AmapConfig {
  key: string;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadAmapConfig(): AmapConfig {
  const cfg = readJson<AmapConfig>(AMAP_CFG_KEY);
  if (cfg && typeof cfg.key === 'string') return cfg;
  return { key: DEFAULT_AMAP_KEY };
}

export function saveAmapConfig(cfg: AmapConfig): void {
  writeJson(AMAP_CFG_KEY, cfg);
}

/* ------------------------------- geocode cache ------------------------------ */

type GeocodeCache = Record<string, GeocodeResult & { ts: number }>;

export function loadGeocodeCache(): GeocodeCache {
  return readJson<GeocodeCache>(GEO_CACHE_KEY) || {};
}

export function getCachedGeocode(fullAddress: string): GeocodeResult | null {
  const cache = loadGeocodeCache();
  const hit = cache[fullAddress];
  if (!hit) return null;
  if (Date.now() - hit.ts > CACHE_TTL_MS) return null;
  return { lng: hit.lng, lat: hit.lat, level: hit.level, label: hit.label, formattedAddress: hit.formattedAddress, source: hit.source };
}

export function putCachedGeocode(fullAddress: string, result: GeocodeResult): void {
  const cache = loadGeocodeCache();
  cache[fullAddress] = { ...result, ts: Date.now() };
  const keys = Object.keys(cache);
  if (keys.length > 1500) {
    keys
      .sort((a, b) => cache[a].ts - cache[b].ts)
      .slice(0, keys.length - 1200)
      .forEach((k) => delete cache[k]);
  }
  writeJson(GEO_CACHE_KEY, cache);
}

export function clearGeocodeCache(): void {
  try {
    localStorage.removeItem(GEO_CACHE_KEY);
  } catch {
    /* ignore */
  }
}

export function geocodeCacheCount(): number {
  return Object.keys(loadGeocodeCache()).length;
}

/* --------------------------------- app state -------------------------------- */

export function loadAppState(): PersistedState | null {
  const state = readJson<PersistedState>(APP_STATE_KEY);
  if (!state || state.version !== 1 || !Array.isArray(state.orders)) return null;
  return state;
}

export function saveAppState(state: PersistedState): boolean {
  if (writeJson(APP_STATE_KEY, state)) return true;
  // localStorage quota: try again without the plan (which can contain long route paths)
  try {
    return writeJson(APP_STATE_KEY, { ...state, plan: null });
  } catch {
    return false;
  }
}

export function clearAppState(): void {
  try {
    localStorage.removeItem(APP_STATE_KEY);
  } catch {
    /* ignore */
  }
}
