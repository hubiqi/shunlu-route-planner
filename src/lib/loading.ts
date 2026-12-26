import type { PlanStop, RoutePlan } from '../types';

export interface LoadingGroup {
  stop: PlanStop;
  /** 1 = first loaded (last delivered, deepest in the truck) */
  loadingSeq: number;
  /** delivery sequence within the route: totalStops = first delivered (loaded last, near the door) */
  deliverySeq: number;
  totalStops: number;
}

/**
 * 装车单分组：先送后装。
 * 装车顺序 = 送达顺序的倒序：最后一站最先装（装车序号 1），首站最后装（装车序号 N）。
 */
export function buildLoadingGroups(route: RoutePlan): LoadingGroup[] {
  const total = route.stops.length;
  return route.stops
    .slice()
    .reverse()
    .map((stop, idx) => ({
      stop,
      loadingSeq: idx + 1,
      deliverySeq: stop.seq,
      totalStops: total,
    }));
}

export function deliveryLabel(deliverySeq: number, totalStops: number): string {
  if (deliverySeq === 1) return '首站送达';
  if (deliverySeq === totalStops) return '末站送达';
  return `第 ${deliverySeq} 站`;
}

export function loadingPositionLabel(loadingSeq: number, totalStops: number): string {
  if (totalStops === 1) return '先装后送';
  if (loadingSeq === 1) return '最先装 · 靠车厢内侧';
  if (loadingSeq === totalStops) return '最后装 · 靠车尾门';
  return '';
}
