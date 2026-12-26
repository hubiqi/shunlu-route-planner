import type { WorkBook } from 'xlsx';
import type { DepotOption, ImportResult, Order } from '../types';
import { buildFullAddress } from './address';
import { getCachedGeocode } from './storage';

type Field =
  | 'orderNo'
  | 'recipient'
  | 'phone'
  | 'province'
  | 'city'
  | 'district'
  | 'street'
  | 'address'
  | 'volume'
  | 'packages'
  | 'appointmentDate'
  | 'installDate'
  | 'installer'
  | 'installerPhone'
  | 'lineArea'
  | 'pickupPoint'
  | 'depotName'
  | 'depotAddress'
  | 'depotPhone'
  | 'products'
  | 'warehouse'
  | 'status'
  | 'urgent'
  | 'remark';

const ALIASES: Record<Field, string[]> = {
  orderNo: ['发货通知单', '订单号', '发货单号', '订单编号', '单号'],
  recipient: ['收货人', '收件人', '客户名称', '收货人姓名'],
  phone: ['收件人电话', '收货人电话', '联系电话', '手机号', '收货人手机', '电话'],
  province: ['省', '省份'],
  city: ['市', '城市'],
  district: ['区', '区县', '县', '区域'],
  street: ['街道', '乡镇', '镇街'],
  address: ['详细地址', '收货地址', '送货地址', '安装地址', '地址'],
  volume: ['总体积', '体积', '方数', '总体积(m³)', '体积(m³)', '体积(方)', '总方数'],
  packages: ['总包件数', '包件数', '件数', '总件数'],
  appointmentDate: ['预约时间', '客户预约时间', '预约日期', '客户预约日期', '配送日期', '送货日期', '要求送达日期'],
  installDate: ['预计安装时间', '安装时间', '安装日期'],
  installer: ['安装师傅', '安装工', '安装工程师'],
  installerPhone: ['安装师傅电话', '安装工电话'],
  lineArea: ['线路区域', '线路', '配送线路'],
  pickupPoint: ['提货点'],
  depotName: ['集货点'],
  depotAddress: ['集货点地址'],
  depotPhone: ['集货点电话'],
  products: ['产品细类', '产品', '品类', '产品名称'],
  warehouse: ['发货仓库', '仓库', '发货仓'],
  status: ['业务状态', '订单状态'],
  urgent: ['是否客诉加急', '客诉加急', '加急'],
  remark: ['回访变更备注', '备注', '变更地址'],
};

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .replace(/\s+/g, '')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/[：:]/g, '')
    .toLowerCase();
}

const aliasLookup: { field: Field; alias: string; score: number }[] = [];
(Object.keys(ALIASES) as Field[]).forEach((field) => {
  ALIASES[field].forEach((alias, i) => {
    aliasLookup.push({ field, alias: normalizeHeader(alias), score: i === 0 ? 12 : 10 });
  });
});

function matchHeader(raw: unknown): { field: Field; score: number } | null {
  const h = normalizeHeader(raw);
  if (!h) return null;
  // Do not let "首次预约操作时间" or "安装完成时间" win over real columns.
  if (/(操作|完成|超时|阈值|照片|打标|抽查|回访结果)/.test(h)) return null;
  let best: { field: Field; score: number } | null = null;
  for (const item of aliasLookup) {
    const exact = h === item.alias;
    if (exact || (item.alias.length >= 3 && h.includes(item.alias))) {
      const score = exact ? item.score + 2 : item.score;
      if (!best || score > best.score) best = { field: item.field, score };
    }
  }
  if (best) return best;
  // A few tolerant fallbacks for slightly renamed exports
  if (h.includes('发货通知单') || h === '订单号') return { field: 'orderNo', score: 8 };
  if (h.includes('详细地址') || h.includes('收货地址')) return { field: 'address', score: 8 };
  if (h.includes('总体积') || h.includes('体积')) return { field: 'volume', score: 8 };
  if (h.includes('总包件数') || h.includes('件数')) return { field: 'packages', score: 8 };
  if (h.includes('收件人') && h.includes('电话')) return { field: 'phone', score: 8 };
  if (h.includes('集货点') && h.includes('地址')) return { field: 'depotAddress', score: 8 };
  if (h.includes('集货点') && h.includes('电话')) return { field: 'depotPhone', score: 8 };
  if (h === '集货点') return { field: 'depotName', score: 8 };
  return null;
}

function clean(v: unknown): string {
  return String(v ?? '').replace(/\u00a0/g, ' ').trim();
}

function parseVolume(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round(Math.max(0, v) * 1000) / 1000;
  const m = clean(v).replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  if (!m) return 0;
  return Math.round(Math.max(0, parseFloat(m[0])) * 1000) / 1000;
}

function parsePackages(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, Math.round(v));
  const m = clean(v).match(/\d+/);
  return m ? parseInt(m[0], 10) : 0;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function parseDate(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  }
  if (typeof v === 'number' && Number.isFinite(v)) {
    // Excel serial date (1900 date system)
    if (v > 20000 && v < 80000) {
      // Excel 1900 date system: serial 25569 = 1970-01-01 (incl. the 1900 leap-year bug).
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
      if (!Number.isNaN(d.getTime())) return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    }
    return '';
  }
  const s = clean(v);
  const m = s.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (m) return `${m[1]}-${pad(parseInt(m[2], 10))}-${pad(parseInt(m[3], 10))}`;
  return '';
}

function makeOrder(raw: Partial<Record<Field, unknown>>, uid: string): Order {
  const o = {
    uid,
    orderNo: clean(raw.orderNo) || uid,
    recipient: clean(raw.recipient),
    phone: clean(raw.phone),
    province: clean(raw.province),
    city: clean(raw.city),
    district: clean(raw.district),
    street: clean(raw.street),
    address: clean(raw.address),
    volume: parseVolume(raw.volume),
    packages: parsePackages(raw.packages),
    appointmentDate: parseDate(raw.appointmentDate),
    installDate: parseDate(raw.installDate),
    installer: clean(raw.installer),
    installerPhone: clean(raw.installerPhone),
    lineArea: clean(raw.lineArea),
    pickupPoint: clean(raw.pickupPoint),
    depotName: clean(raw.depotName),
    depotAddress: clean(raw.depotAddress),
    depotPhone: clean(raw.depotPhone),
    products: clean(raw.products),
    warehouse: clean(raw.warehouse),
    status: clean(raw.status),
    urgent: clean(raw.urgent),
    remark: clean(raw.remark),
    selected: true,
    coordSource: 'unset' as const,
    geoStatus: 'none' as const,
  };
  return o;
}

function attachCachedGeocode(order: Order): Order {
  const full = buildFullAddress(order);
  const hit = getCachedGeocode(full);
  if (!hit) return order;
  return {
    ...order,
    lng: hit.lng,
    lat: hit.lat,
    coordSource: 'cache',
    geoStatus: 'ok',
    geoLevel: hit.level,
    geoLabel: hit.label,
  };
}

export function buildDepotOptions(orders: Order[]): DepotOption[] {
  const map = new Map<string, DepotOption>();
  for (const o of orders) {
    const name = o.depotName || '默认集货点';
    const address = o.depotAddress || '';
    const id = `${name}__${address}`;
    const existing = map.get(id);
    if (existing) existing.count += 1;
    else map.set(id, { id, name, address, phone: o.depotPhone || '', count: 1 });
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

/** Parse an Excel/CSV installation management report. Throws a user-readable Error on failure. */
export async function parseOrderFile(data: ArrayBuffer | Uint8Array, fileName: string): Promise<ImportResult> {
  // Load SheetJS on demand: it is the largest dependency and is not needed to view an existing plan.
  const XLSX = await import('xlsx');
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let wb: WorkBook;
  try {
    // Real workbooks are ZIP (.xlsx) or OLE (.xls); everything else is treated as text (CSV).
    const isWorkbook = (bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf);
    if (isWorkbook) {
      wb = XLSX.read(bytes, { type: 'array', cellDates: false, raw: true });
    } else {
      // Decode UTF-8 first; fall back to GBK for CSV files exported from Excel on Chinese Windows.
      let text: string;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        text = new TextDecoder('gbk').decode(bytes);
      }
      wb = XLSX.read(text, { type: 'string', raw: true });
    }
  } catch (e) {
    throw new Error('文件无法读取，请确认是有效的 Excel（.xlsx / .xls）或 CSV 文件');
  }
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error('文件中没有工作表');
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '', blankrows: false });
  if (!rows.length) throw new Error('工作表是空的');

  // Locate the header row (reports sometimes contain a title row first).
  let headerRow = -1;
  let bestScore = 0;
  let bestMap: Partial<Record<Field, number>> = {};
  const scan = Math.min(rows.length, 20);
  for (let r = 0; r < scan; r++) {
    const row = rows[r] || [];
    const candidates = new Map<Field, { col: number; score: number }>();
    row.forEach((cell, c) => {
      const m = matchHeader(cell);
      if (!m) return;
      const prev = candidates.get(m.field);
      // Keep the highest-priority column when several columns map to one field.
      if (!prev || m.score > prev.score) candidates.set(m.field, { col: c, score: m.score });
    });
    const map: Partial<Record<Field, number>> = {};
    let score = 0;
    candidates.forEach((v, k) => {
      map[k] = v.col;
      score += v.score;
    });
    const recognized = candidates.size;
    if (recognized >= 3 && score > bestScore) {
      if (map.address !== undefined || map.orderNo !== undefined) {
        bestScore = score;
        headerRow = r;
        bestMap = map;
      }
    }
  }
  if (headerRow < 0 || (bestMap.address === undefined && bestMap.orderNo === undefined)) {
    throw new Error('未识别到订单表头，请确认文件包含「发货通知单 / 收货人 / 详细地址 / 总体积 / 总包件数」等列');
  }

  const fields = Object.keys(bestMap) as Field[];
  const orders: Order[] = [];
  const seen = new Map<string, number>();
  let skipped = 0;
  let totalRows = 0;
  for (let r = headerRow + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    if (!row.some((c) => clean(c) !== '')) continue;
    totalRows += 1;
    const raw: Partial<Record<Field, unknown>> = {};
    for (const f of fields) raw[f] = row[bestMap[f] as number];

    const orderNoRaw = clean(raw.orderNo);
    const address = clean(raw.address);
    const recipient = clean(raw.recipient);
    if (!address && !orderNoRaw) {
      skipped += 1;
      continue;
    }
    if (/^(合计|总计|小计)/.test(orderNoRaw) || /^(合计|总计)$/.test(recipient)) {
      skipped += 1;
      continue;
    }
    if (!address) {
      skipped += 1;
      continue;
    }
    const baseId = orderNoRaw || `ROW-${r + 1}`;
    const n = (seen.get(baseId) || 0) + 1;
    seen.set(baseId, n);
    const uid = n === 1 ? baseId : `${baseId}__${n}`;
    const order = attachCachedGeocode(makeOrder(raw, uid));
    orders.push(order);
  }
  if (!orders.length) throw new Error('表头识别成功，但没有找到有效的订单行（需要「详细地址」）');

  return {
    orders,
    depots: buildDepotOptions(orders),
    skipped,
    totalRows,
    sheetName,
    fileName,
  };
}

export async function parseOrderFileFromBrowser(file: File): Promise<ImportResult> {
  const buf = await file.arrayBuffer();
  return parseOrderFile(buf, file.name);
}
