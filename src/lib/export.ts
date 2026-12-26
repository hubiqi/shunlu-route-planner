import type { Plan } from '../types';
import { formatClock, formatDuration, formatKm } from './planner';
import { buildLoadingGroups, deliveryLabel } from './loading';

export function formatDateTimeCN(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function formatDateCN(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function formatDateTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

function routingLabel(mode: string): string {
  return mode === 'amap' ? '高德驾车路线' : '路网估算';
}

/** Export an Excel workbook containing the loading list, vehicle summary and order detail. */
export async function exportPlanWorkbook(plan: Plan): Promise<void> {
  // Load SheetJS on demand so the initial page bundle stays small.
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  /* ------------------------------ 装车单 sheet ------------------------------ */
  const loadRows: (string | number)[][] = [
    ['顺路 · 配送装车单（先送后装）'],
    [`制单时间：${formatDateTimeCN(plan.createdAt)}`, '', '', `发车时间：${plan.departureTime}`, '', '', `仓库：${plan.depot.name} ${plan.depot.address}`],
    ['装车规则：按「装车序号」由小到大装车；装车序号 1 = 最后一站送达（最先装，靠车厢内侧）；序号越大越靠车尾门，首站最后装、优先卸货。'],
    [],
    [
      '车辆',
      '装车序号',
      '送达站序',
      '送达顺序说明',
      '装车位置',
      '订单号',
      '收货人',
      '电话',
      '收货地址',
      '件数',
      '体积(m³)',
      '预约日期',
      '安装日期',
      '安装师傅',
      '产品细类',
      '备注',
    ],
  ];
  for (const route of plan.routes) {
    const groups = buildLoadingGroups(route);
    for (const g of groups) {
      const pos = groups.length === 1 ? '先装后送' : g.loadingSeq === 1 ? '最先装·靠内侧' : g.loadingSeq === groups.length ? '最后装·靠车门' : '';
      for (const o of g.stop.orders) {
        loadRows.push([
          route.name,
          g.loadingSeq,
          g.deliverySeq,
          deliveryLabel(g.deliverySeq, g.totalStops),
          pos,
          o.orderNo,
          o.recipient,
          o.phone,
          g.stop.fullAddress || o.fullAddress,
          o.packages,
          o.volume,
          o.appointmentDate,
          o.installDate,
          o.installer,
          o.products,
          o.remark,
        ]);
      }
    }
  }
  const loadSheet = XLSX.utils.aoa_to_sheet(loadRows);
  loadSheet['!cols'] = [
    { wch: 8 }, { wch: 9 }, { wch: 9 }, { wch: 11 }, { wch: 16 }, { wch: 20 }, { wch: 12 }, { wch: 18 }, { wch: 42 },
    { wch: 6 }, { wch: 9 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 26 }, { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, loadSheet, '装车单');

  /* ------------------------------ 车辆汇总 sheet ----------------------------- */
  const summaryRows: (string | number)[][] = [
    ['车辆', '站点数', '订单数', '件数', '体积(m³)', '车辆容量(m³)', '装载率', '里程(km)', '在途时长', '预计完成/返仓', '路线来源'],
    ...plan.routes.map((r) => [
      r.name,
      r.stopCount,
      r.orderCount,
      r.packages,
      r.volume,
      plan.metrics.capacity,
      `${(r.loadRate * 100).toFixed(1)}%`,
      Number((r.totalDistance / 1000).toFixed(1)),
      formatDuration(r.totalDuration, true),
      r.returnTime || '—',
      routingLabel(r.routingMode),
    ]),
    [
      '合计',
      plan.metrics.stops,
      plan.metrics.orders,
      plan.metrics.packages,
      plan.metrics.volume,
      plan.metrics.capacity * plan.metrics.vehicles,
      `${(plan.metrics.loadRate * 100).toFixed(1)}%`,
      Number((plan.metrics.totalDistance / 1000).toFixed(1)),
      formatDuration(plan.metrics.totalDuration, true),
      '',
      '',
    ],
  ];
  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet['!cols'] = [{ wch: 9 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 10 }, { wch: 12 }, { wch: 9 }, { wch: 11 }, { wch: 12 }, { wch: 14 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, summarySheet, '车辆汇总');

  /* ------------------------------ 订单明细 sheet ----------------------------- */
  const detailRows: (string | number)[][] = [
    ['车辆', '送达站序', '到达时间', '订单号', '收货人', '电话', '收货地址', '件数', '体积(m³)', '预约日期', '安装师傅', '产品细类', '备注', '定位'],
    ...plan.routes.flatMap((r) =>
      r.stops.flatMap((s) =>
        s.orders.map((o) => [
          r.name,
          s.seq,
          s.arrivalTime,
          o.orderNo,
          o.recipient,
          o.phone,
          s.fullAddress || o.fullAddress,
          o.packages,
          o.volume,
          o.appointmentDate,
          o.installer,
          o.products,
          o.remark,
          s.geoLevel || '',
        ]),
      ),
    ),
  ];
  const detailSheet = XLSX.utils.aoa_to_sheet(detailRows);
  detailSheet['!cols'] = [{ wch: 8 }, { wch: 9 }, { wch: 9 }, { wch: 20 }, { wch: 12 }, { wch: 18 }, { wch: 42 }, { wch: 6 }, { wch: 9 }, { wch: 12 }, { wch: 10 }, { wch: 24 }, { wch: 16 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, detailSheet, '订单明细');

  XLSX.writeFile(wb, `顺路装车单_${stamp()}.xlsx`);
}

/** A single-line summary used in headers and map overlays. */
export function planSummaryLine(plan: Plan): string {
  return `${plan.metrics.vehicles} 辆车 · ${plan.metrics.stops} 站 · ${formatKm(plan.metrics.totalDistance)} · 最长在途 ${formatDuration(plan.metrics.totalSpan, true)} · 预计完成 ${formatClock(parseTime(plan.departureTime) + plan.metrics.totalSpan / 60)}`;
}

function parseTime(t: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t || '');
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : 480;
}
