import type { Order } from '../types';

/** Remove delivery instructions such as 【配送拨打:xxx转xxx】 or [0301] from a detail address. */
export function stripAddressNotes(detail: string): string {
  return (detail || '')
    .replace(/【[^】]*】/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripToken(text: string, token: string, short = false): string {
  if (!token) return text;
  const t = token.replace(/\s+/g, '');
  let d = text.replace(/^[\s\-—·,，]+/, '');
  if (d.startsWith(t)) return d.slice(t.length).replace(/^[\-—·,，]+/, '');
  if (short) {
    const s = t.replace(/(省|市|区|县|旗)$/u, '');
    if (s.length >= 2 && d.startsWith(s)) return d.slice(s.length).replace(/^[\-—·,，]+/, '');
  }
  return d;
}

/**
 * Build a clean, canonical address for geocoding.
 * "山东德州市临邑县邢侗街道-鑫都..." => "山东省德州市临邑县邢侗街道鑫都..."
 */
export function buildFullAddress(o: {
  province: string;
  city: string;
  district: string;
  street: string;
  address: string;
}): string {
  let detail = stripAddressNotes(o.address || '').replace(/\s+/g, '');
  detail = stripToken(detail, o.province || '', true);
  detail = stripToken(detail, o.city || '', true);
  detail = stripToken(detail, o.district || '', true);
  // Some exports already start with the street name; avoid repeating it.
  let street = (o.street || '').replace(/\s+/g, '');
  if (street && detail.startsWith(street)) {
    // keep street in detail, no need to prefix
  } else if (street) {
    detail = street + detail;
  }
  detail = detail.replace(/^[\-—·,，]+/, '');
  return `${o.province || ''}${o.city || ''}${o.district || ''}${detail}`;
}

/** Normalised address used as grouping key (notes, punctuation and whitespace ignored). */
export function normalizeAddress(fullAddress: string): string {
  return fullAddress
    .replace(/【[^】]*】|\[[^\]]*\]|（[^）]*）|\([^)]*\)/g, '')
    .replace(/[\s\-—·,，.。、;；:：]/g, '')
    .toLowerCase();
}

/** Text used for display: compact detail + district, no phone/instruction brackets. */
export function shortAddress(o: { district?: string; city?: string; address: string; street?: string }): string {
  const d = stripAddressNotes(o.address || '').replace(/\s+/g, ' ');
  return d || [o.city, o.district, o.street].filter(Boolean).join('');
}

/** Main 11-digit phone for tel: links. */
export function phoneDial(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length > 11 ? digits.slice(0, 11) : digits;
}

export function normalizePhone(phone: string): string {
  return (phone || '').replace(/\D/g, '');
}

function bigrams(s: string): Set<string> {
  const set = new Set<string>();
  if (s.length < 2) {
    if (s) set.add(s);
    return set;
  }
  for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
  return set;
}

export function diceSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const A = bigrams(a);
  const B = bigrams(b);
  if (!A.size || !B.size) return 0;
  let hit = 0;
  A.forEach((g) => {
    if (B.has(g)) hit++;
  });
  return (2 * hit) / (A.size + B.size);
}

/** A community / landmark keyword extracted from a detail address, used as POI fallback. */
export function extractPoiKeyword(o: { district: string; street: string; address: string; city?: string; province?: string }): string {
  let d = stripAddressNotes(o.address || '').replace(/\s+/g, '');
  d = stripToken(d, o.province || '', true);
  d = stripToken(d, o.city || '', true);
  d = stripToken(d, o.district || '', true);
  d = stripToken(d, o.street || '', false);
  // Drop building / room / gate / distance noise
  d = d.split(
    /(?:\d+|[A-Za-z]\d*|[一二三四五六七八九十]+)\s*[号楼栋单元室层户]|[A-Za-z]\d*-\d+|\d+-\d+|\d+米/,
  )[0];
  d = d.replace(/(附近|对面|北门|南门|东门|西门|北区|南区|东区|西区|一期|二期|三期|四期)$/u, '');
  d = d.replace(/[（(\[【].*$/u, '');
  return d.replace(/^[-—·,，]+|[-—·,，]+$/g, '').trim();
}

function escapeReg(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const GOOD_GEO_LEVELS = ['门牌号', '单元号', '兴趣点', '住宅区', '楼栋', '村庄'];
export const COARSE_GEO_LEVELS = ['区县', '乡镇', '道路', '未知'];

export function isCoarseLevel(level?: string): boolean {
  if (!level) return true;
  return COARSE_GEO_LEVELS.some((l) => level.includes(l));
}

/** Preview full address from a raw order (for import or tests). */
export function orderFullAddress(o: Pick<Order, 'province' | 'city' | 'district' | 'street' | 'address'>): string {
  return buildFullAddress(o);
}
