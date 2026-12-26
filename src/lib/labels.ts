import type { CoordSource, GeoStatus, Plan, RoutingMode } from '../types';

export const APP_NAME = '顺路';
export const APP_TAGLINE = '配送路线规划与装车单';

export function coordSourceLabel(source: CoordSource): string {
  switch (source) {
    case 'amap':
      return '高德定位';
    case 'poi':
      return '高德 POI';
    case 'cache':
      return '缓存坐标';
    case 'demo':
      return '演示坐标';
    case 'manual':
      return '手动坐标';
    default:
      return '未定位';
  }
}

export function geoStatusLabel(status: GeoStatus): string {
  if (status === 'ok') return '已定位';
  if (status === 'failed') return '定位失败';
  return '待定位';
}

export function routingLabel(mode: RoutingMode | Plan['routingMode']): string {
  switch (mode) {
    case 'amap':
      return '高德驾车';
    case 'mixed':
      return '高德 + 估算';
    default:
      return '路网估算';
  }
}

export function routeRoutingLabel(mode: RoutingMode): string {
  return mode === 'amap' ? '高德驾车' : '路网估算';
}

/** Format a volume with up to `digits` decimals and no trailing zeros. */
export function fmtVol(n: number, digits = 3): string {
  if (!Number.isFinite(n)) return '0';
  return String(Number(n.toFixed(digits)));
}

export function fmtVol2(n: number): string {
  if (!Number.isFinite(n)) return '0.00';
  return n.toFixed(2);
}

export function pct(n: number, digits = 0): string {
  if (!Number.isFinite(n)) return '0%';
  return `${(n * 100).toFixed(digits)}%`;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}
