import type { GeocodeResult } from '../types';
import { extractPoiKeyword, isCoarseLevel } from './address';
import type { LatLng } from './planner';

const REST_BASE = 'https://restapi.amap.com';
let callbackSeq = 0;

export class AmapError extends Error {
  info: string;
  infocode: string;
  constructor(info: string, infocode = '') {
    super(friendlyAmapError(info, infocode));
    this.name = 'AmapError';
    this.info = info;
    this.infocode = infocode;
  }
}

export function friendlyAmapError(info: string, infocode = ''): string {
  const key = `${info || ''} ${infocode || ''}`.toUpperCase();
  if (key.includes('INVALID_USER_KEY') || key.includes('USERKEY')) {
    if (key.includes('PLAT_NOMATCH')) return 'Key 类型不匹配：请使用高德「Web服务」类型的 Key（不是 JS API Key）';
    return '高德 Key 无效，请检查 Key 是否填写正确';
  }
  if (key.includes('DAILY_QUERY_OVER_LIMIT')) return '今日高德调用量已超限，请明天再试或更换 Key';
  if (key.includes('ACCESS_TOO_FREQUENT')) return '请求高德过于频繁，请稍后再试';
  if (key.includes('INVALID_USER_SCODE') || key.includes('INVALID_USER_SIGNATURE')) return '高德 Key 校验失败，请检查 Key 类型';
  if (key.includes('INVALID_PARAMS')) return '高德接口参数错误，请检查地址或坐标';
  if (key.includes('SERVICE_NOT_AVAILABLE')) return '高德服务暂时不可用，请稍后再试';
  if (key.includes('OVER_DIRECTION_RANGE')) return '驾车路线距离超出高德规划范围';
  if (key.includes('ENGINE_RESPONSE_DATA_ERROR')) return '高德返回数据异常，请稍后重试';
  return info ? `高德接口返回错误：${info}${infocode ? `（${infocode}）` : ''}` : '高德请求失败';
}

interface AmapBaseResponse {
  status?: string;
  info?: string;
  infocode?: string;
}

function jsonp<T extends AmapBaseResponse>(
  path: string,
  params: Record<string, string | number | undefined>,
  timeoutMs = 16000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const callback = `__shunlu_amap_cb_${Date.now()}_${++callbackSeq}`;
    const url = new URL(REST_BASE + path);
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    });
    url.searchParams.set('callback', callback);

    const script = document.createElement('script');
    script.async = true;
    let finished = false;
    const w = window as unknown as Record<string, unknown>;

    const cleanup = () => {
      window.clearTimeout(timer);
      script.onerror = null;
      script.onload = null;
      if (script.parentNode) script.parentNode.removeChild(script);
      try {
        delete w[callback];
      } catch {
        w[callback] = undefined;
      }
    };
    const finish = (fn: () => void) => {
      if (finished) return;
      finished = true;
      cleanup();
      fn();
    };
    const timer = window.setTimeout(() => finish(() => reject(new Error('请求高德超时，请检查网络后重试'))), timeoutMs);

    w[callback] = (data: T) => {
      finish(() => {
        if (!data || typeof data !== 'object') {
          reject(new Error('高德返回数据为空'));
          return;
        }
        if (data.status !== '1') {
          reject(new AmapError(data.info || 'UNKNOWN_ERROR', data.infocode || ''));
          return;
        }
        resolve(data);
      });
    };
    script.onerror = () => finish(() => reject(new Error('无法连接高德服务，请检查网络连接')));
    script.src = url.toString();
    document.head.appendChild(script);
  });
}

function parseLngLat(location: unknown): LatLng | null {
  if (typeof location !== 'string') return null;
  const [lngStr, latStr] = location.split(',');
  const lng = Number(lngStr);
  const lat = Number(latStr);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return { lng, lat };
}

/* --------------------------------- geocoding -------------------------------- */

interface GeoResponse extends AmapBaseResponse {
  geocodes?: Array<{
    formatted_address?: string;
    location?: string;
    level?: string;
  }>;
}

interface PoiResponse extends AmapBaseResponse {
  pois?: Array<{
    name?: string;
    address?: string | string[];
    adname?: string;
    location?: string;
    type?: string;
  }>;
}

const POI_EXCLUDE =
  /公交站|停车场|停车点|营销中心|售楼处|驿站|便利店|超市|药房|药店|餐厅|饭店|酒店|宾馆|银行|ATM|幼儿园|学校|小学|中学|医院|诊所|营业厅|项目部|分公司|办事处|充电站|公厕|卫生间|管理中心|物业服务中心/;

export interface GeocodeLookupInput {
  fullAddress: string;
  province?: string;
  city?: string;
  district?: string;
  street?: string;
  detail?: string;
  key: string;
}

/**
 * Geocode an address with AMap Web Service API (JSONP).
 * Falls back to POI keyword search when the geocoder only resolves to district/town/road level.
 */
export async function geocodeAddress(input: GeocodeLookupInput): Promise<GeocodeResult> {
  const { key } = input;
  let geo: GeoResponse | null = null;
  let geoError: unknown = null;
  try {
    geo = await jsonp<GeoResponse>('/v3/geocode/geo', {
      key,
      address: input.fullAddress,
      city: input.city || undefined,
    });
  } catch (e) {
    geoError = e;
    // Invalid key / quota errors should bubble up instead of being hidden by POI fallback.
    if (e instanceof AmapError) throw e;
  }
  const g = geo?.geocodes?.[0];
  const geoResult: GeocodeResult | null = g?.location
    ? {
        lng: parseLngLat(g.location)?.lng ?? NaN,
        lat: parseLngLat(g.location)?.lat ?? NaN,
        level: g.level || '未知',
        label: g.formatted_address || '高德地理编码',
        formattedAddress: g.formatted_address || '',
        source: 'amap',
      }
    : null;
  if (geoResult && Number.isFinite(geoResult.lng) && !isCoarseLevel(geoResult.level)) {
    return geoResult;
  }

  // Coarse result: try POI search on the community / landmark keyword.
  const keyword = extractPoiKeyword({
    province: input.province,
    city: input.city,
    district: input.district || '',
    street: input.street || '',
    address: input.detail || '',
  });
  if (keyword.length >= 2) {
    try {
      const poiRes = await jsonp<PoiResponse>('/v3/place/text', {
        key,
        keywords: keyword,
        city: input.city || undefined,
        citylimit: 'true',
        offset: 8,
        page: 1,
        extensions: 'base',
      });
      const candidates = (poiRes.pois || []).filter((p) => {
        const loc = parseLngLat(p.location);
        if (!loc) return false;
        if (input.district && p.adname && p.adname !== input.district) return false;
        const name = p.name || '';
        if (POI_EXCLUDE.test(name) && !POI_EXCLUDE.test(keyword)) return false;
        return true;
      });
      if (candidates.length) {
        // Prefer named residential areas when available, otherwise the first clean POI.
        const best = candidates.find((p) => /住宅|小区|别墅|宿舍/.test(p.type || '')) || candidates[0];
        const loc = parseLngLat(best.location) as LatLng;
        return {
          lng: loc.lng,
          lat: loc.lat,
          level: '兴趣点',
          label: `高德POI · ${best.name || keyword}`,
          formattedAddress: `${best.adname || ''}${Array.isArray(best.address) ? best.address.join('') : best.address || ''} ${best.name || ''}`.trim(),
          source: 'poi',
        };
      }
    } catch (e) {
      if (e instanceof AmapError) {
        // Quota / key errors are fatal; other POI errors fall back to the coarse geocode result.
        if (/KEY|QUOTA|LIMIT|FREQUENT|SCODE|SIGNATURE|UNAVAILABLE/i.test(`${e.info} ${e.infocode}`)) throw e;
      }
    }
  }

  if (geoResult && Number.isFinite(geoResult.lng)) return geoResult;
  if (geoError) throw geoError;
  throw new Error(`未找到该地址，请补充小区/道路名或在地图上确认`);
}

/* ---------------------------------- driving --------------------------------- */

interface DrivingResponse extends AmapBaseResponse {
  route?: {
    paths?: Array<{
      distance?: string;
      duration?: string;
      steps?: Array<{ polyline?: string }>;
    }>;
  };
}

export interface DrivingResult {
  distance: number; // metres
  duration: number; // seconds
  path: [number, number][]; // [lng, lat]
}

function decodePolyline(polyline: string | undefined, out: [number, number][]): void {
  if (!polyline) return;
  const parts = polyline.split(';');
  for (const part of parts) {
    const [lngS, latS] = part.split(',');
    const lng = Number(lngS);
    const lat = Number(latS);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    const last = out.length ? out[out.length - 1] : null;
    if (last && Math.abs(last[0] - lng) < 1e-7 && Math.abs(last[1] - lat) < 1e-7) continue;
    out.push([lng, lat]);
  }
}

/** Driving route through ordered points; auto-chunks around AMap's 16-waypoint limit. */
export async function drivingRoute(points: LatLng[], key: string): Promise<DrivingResult> {
  if (points.length < 2) return { distance: 0, duration: 0, path: [] };
  const MAX_LEGS_PER_CALL = 16;
  let totalDistance = 0;
  let totalDuration = 0;
  const path: [number, number][] = [];
  for (let start = 0; start < points.length - 1; start += MAX_LEGS_PER_CALL) {
    const end = Math.min(start + MAX_LEGS_PER_CALL, points.length - 1);
    const chunk = points.slice(start, end + 1);
    const origin = chunk[0];
    const destination = chunk[chunk.length - 1];
    const waypoints = chunk.slice(1, -1);
    const res = await jsonp<DrivingResponse>('/v3/direction/driving', {
      key,
      origin: `${origin.lng.toFixed(6)},${origin.lat.toFixed(6)}`,
      destination: `${destination.lng.toFixed(6)},${destination.lat.toFixed(6)}`,
      waypoints: waypoints.length ? waypoints.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';') : undefined,
      strategy: 0,
      extensions: 'base',
    });
    const p = res.route?.paths?.[0];
    if (!p) throw new Error('高德未返回可用驾车路线');
    totalDistance += Number(p.distance) || 0;
    totalDuration += Number(p.duration) || 0;
    if (Array.isArray(p.steps)) {
      for (const step of p.steps) decodePolyline(step.polyline, path);
    }
  }
  return { distance: totalDistance, duration: totalDuration, path };
}

/** Lightweight key check used by the settings modal. */
export async function testAmapKey(key: string): Promise<void> {
  if (!key.trim()) throw new Error('请输入高德 Key');
  await jsonp<GeoResponse>(
    '/v3/geocode/geo',
    { key: key.trim(), address: '山东省德州市德城区', city: '德州市' },
    10000,
  );
}
