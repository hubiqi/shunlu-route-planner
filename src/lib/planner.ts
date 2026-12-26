import type {
  Depot,
  Order,
  Plan,
  PlanOrder,
  PlanStop,
  RoutePlan,
  Settings,
} from '../types';
import {
  buildFullAddress,
  diceSimilarity,
  isCoarseLevel,
  normalizeAddress,
  normalizePhone,
  shortAddress,
} from './address';

export const ROUTE_COLORS = [
  '#1D6B5C',
  '#D9772B',
  '#2F62A8',
  '#B14D6B',
  '#6B57B2',
  '#3C8C7A',
  '#C2932F',
  '#4C7EA3',
  '#A6543D',
  '#5A7D3B',
  '#8B5FA8',
  '#B76A2E',
];

const ROAD_FACTOR = 1.3;
const AVG_SPEED_MPS = 32_000 / 3600; // used for offline estimates only
const EPS = 1e-6;

export interface PlannerStop {
  key: string;
  orders: Order[];
  recipients: string[];
  phones: string[];
  address: string;
  fullAddress: string;
  district: string;
  city: string;
  volume: number;
  packages: number;
  lng: number;
  lat: number;
  geoLevel?: string;
  demo: boolean;
}

export interface LatLng {
  lng: number;
  lat: number;
}

/* --------------------------------- geometry -------------------------------- */

export function haversine(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function estimateRoadDistance(a: LatLng, b: LatLng): number {
  return haversine(a, b) * ROAD_FACTOR;
}

export function estimateRoadDuration(a: LatLng, b: LatLng): number {
  return estimateRoadDistance(a, b) / AVG_SPEED_MPS;
}

/* --------------------------------- grouping -------------------------------- */

class UnionFind {
  parent: number[];
  constructor(n: number) {
    this.parent = Array.from({ length: n }, (_, i) => i);
  }
  find(i: number): number {
    while (this.parent[i] !== i) {
      this.parent[i] = this.parent[this.parent[i]];
      i = this.parent[i];
    }
    return i;
  }
  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent[rb] = ra;
  }
}

function hashString(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export interface OrderGroup {
  orders: Order[];
  fullAddress: string;
  norm: string;
}

/**
 * Cluster selected orders into stop groups (indices into `list`).
 * Same canonical address is always one stop. Orders for the same recipient & phone
 * in the same district whose addresses are near-identical (e.g. "7-1-81" / "7-1-801")
 * are also merged into one stop.
 */
function clusterOrderIndices(list: Order[], norm: string[]): number[][] {
  const uf = new UnionFind(list.length);

  const byAddress = new Map<string, number>();
  norm.forEach((n, i) => {
    const prev = byAddress.get(n);
    if (prev !== undefined) uf.union(prev, i);
    else byAddress.set(n, i);
  });

  // Near-identical address + same recipient + same phone => same household stop
  const byPerson = new Map<string, number[]>();
  list.forEach((o, i) => {
    const phone = normalizePhone(o.phone);
    const name = (o.recipient || '').replace(/\s+/g, '');
    if (phone.length < 7 || !name) return;
    const key = `${phone}|${name}|${o.district || ''}`;
    const arr = byPerson.get(key) || [];
    arr.push(i);
    byPerson.set(key, arr);
  });
  byPerson.forEach((indices) => {
    for (let a = 0; a < indices.length; a++) {
      for (let b = a + 1; b < indices.length; b++) {
        const i = indices[a];
        const j = indices[b];
        if (uf.find(i) === uf.find(j)) continue;
        if (diceSimilarity(norm[i], norm[j]) >= 0.72) uf.union(i, j);
      }
    }
  });

  const groups = new Map<number, number[]>();
  list.forEach((_, i) => {
    const r = uf.find(i);
    const arr = groups.get(r) || [];
    arr.push(i);
    groups.set(r, arr);
  });
  return Array.from(groups.values());
}

/** Stop groups for selected orders, before coordinates are known (used for geocoding). */
export function groupOrdersForGeocode(orders: Order[]): OrderGroup[] {
  const list = orders.filter((o) => o.selected);
  if (!list.length) return [];
  const full = list.map((o) => buildFullAddress(o));
  const norm = full.map((f) => normalizeAddress(f));
  return clusterOrderIndices(list, norm).map((indices) => ({
    orders: indices.map((i) => list[i]),
    fullAddress: full[indices[0]],
    norm: norm[indices[0]],
  }));
}

/**
 * Group orders into delivery stops (with coordinates).
 */export function groupOrdersIntoStops(orders: Order[]): PlannerStop[] {
  const list = orders.filter((o) => o.selected);
  if (!list.length) return [];
  const full = list.map((o) => buildFullAddress(o));
  const norm = full.map((f) => normalizeAddress(f));
  const groups = clusterOrderIndices(list, norm);

  const stops: PlannerStop[] = [];
  groups.forEach((indices) => {
    const members = indices.map((i) => list[i]);
    const first = members[0];
    const withCoords = members.filter(
      (o) => typeof o.lng === 'number' && typeof o.lat === 'number' && Number.isFinite(o.lng) && Number.isFinite(o.lat),
    );
    if (withCoords.length !== members.length) {
      throw new Error(`订单 ${first.orderNo} 所在站点缺少坐标，无法规划`);
    }
    const lng = withCoords.reduce((s, o) => s + (o.lng as number), 0) / withCoords.length;
    const lat = withCoords.reduce((s, o) => s + (o.lat as number), 0) / withCoords.length;
    const volume = Math.round(members.reduce((s, o) => s + (Number(o.volume) || 0), 0) * 1000) / 1000;
    const packages = members.reduce((s, o) => s + (Number(o.packages) || 0), 0);
    const recipients = Array.from(new Set(members.map((o) => o.recipient || '收货人')));
    const phones = Array.from(new Set(members.map((o) => o.phone).filter(Boolean)));
    const geoLevels = members.map((o) => o.geoLevel).filter(Boolean) as string[];
    const coarse = geoLevels.find((l) => isCoarseLevel(l));
    stops.push({
      key: `s_${hashString(norm[indices[0]])}`,
      orders: members,
      recipients,
      phones,
      address: shortAddress(first),
      fullAddress: full[indices[0]],
      district: first.district || '',
      city: first.city || '',
      volume,
      packages,
      lng,
      lat,
      geoLevel: coarse || geoLevels[0],
      demo: members.some((o) => o.coordSource === 'demo'),
    });
  });

  // Deterministic order: heavier stops first, then address
  stops.sort((a, b) => b.volume - a.volume || a.fullAddress.localeCompare(b.fullAddress, 'zh-CN'));
  return stops;
}

/* ------------------------------ solver internals ---------------------------- */

interface Matrix {
  D: number[][]; // 0 = depot, 1..n = stops
  stops: PlannerStop[];
  depot: LatLng;
  capacity: number;
  closed: boolean; // return to depot
  vols: number[]; // 1-indexed
}

export function buildMatrix(stops: PlannerStop[], depot: LatLng, capacity: number, closed: boolean): Matrix {
  const points: LatLng[] = [depot, ...stops];
  const D: number[][] = points.map((a) => points.map((b) => haversine(a, b)));
  const vols = [0, ...stops.map((s) => s.volume)];
  return { D, stops, depot, capacity, closed, vols };
}

function loadOf(route: number[], vols: number[]): number {
  let sum = 0;
  for (const i of route) sum += vols[i];
  return sum;
}

function fits(load: number, capacity: number): boolean {
  return load <= capacity + EPS;
}

function routeCost(route: number[], m: Matrix): number {
  if (!route.length) return 0;
  let cost = m.D[0][route[0]];
  for (let i = 0; i < route.length - 1; i++) cost += m.D[route[i]][route[i + 1]];
  if (m.closed) cost += m.D[route[route.length - 1]][0];
  return cost;
}

function totalCost(routes: number[][], m: Matrix): number {
  let sum = 0;
  for (const r of routes) sum += routeCost(r, m);
  return sum;
}

/** 2-opt + single-stop relocation (Or-opt) inside one route. Best-improvement, one move per pass. */
function improveRoute(route: number[], m: Matrix): number[] {
  let r = route.slice();
  if (r.length <= 1) return r;
  let bestCost = routeCost(r, m);
  let guard = 0;
  while (guard++ < 120) {
    let bestCand: number[] | null = null;
    // 2-opt segment reversal
    for (let i = 0; i < r.length - 1; i++) {
      for (let j = i + 1; j < r.length; j++) {
        const cand = r.slice(0, i).concat(r.slice(i, j + 1).reverse(), r.slice(j + 1));
        const c = routeCost(cand, m);
        if (c < bestCost - 1e-7) {
          bestCost = c;
          bestCand = cand;
        }
      }
    }
    if (bestCand) {
      r = bestCand;
      continue;
    }
    // relocate one stop
    for (let i = 0; i < r.length; i++) {
      const rest = r.slice(0, i).concat(r.slice(i + 1));
      for (let p = 0; p <= rest.length; p++) {
        if (p === i) continue;
        const cand = rest.slice(0, p).concat([r[i]], rest.slice(p));
        const c = routeCost(cand, m);
        if (c < bestCost - 1e-7) {
          bestCost = c;
          bestCand = cand;
        }
      }
    }
    if (!bestCand) break;
    r = bestCand;
  }
  return r;
}

function nearestNeighbour(route: number[], m: Matrix): number[] {
  const remaining = new Set(route);
  const out: number[] = [];
  let cur = 0;
  while (remaining.size) {
    let best = -1;
    let bestD = Infinity;
    remaining.forEach((i) => {
      if (m.D[cur][i] < bestD) {
        bestD = m.D[cur][i];
        best = i;
      }
    });
    out.push(best);
    remaining.delete(best);
    cur = best;
  }
  return out;
}

/* ------------------------------ construction -------------------------------- */

/** Clarke-Wright parallel savings, capacity constrained. */
export function savingsRoutes(m: Matrix): number[][] {
  const n = m.stops.length;
  interface SavingsRoute {
    id: number;
    stops: number[];
    load: number;
  }
  let nextRouteId = n + 1;
  const routes: SavingsRoute[] = Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    stops: [i + 1],
    load: m.vols[i + 1],
  }));
  const routeOf = new Map<number, number>(); // stop id -> route id
  for (let i = 1; i <= n; i++) routeOf.set(i, i);

  const pairs: { i: number; j: number; s: number }[] = [];
  for (let i = 1; i <= n; i++) {
    for (let j = i + 1; j <= n; j++) {
      pairs.push({ i, j, s: m.D[0][i] + m.D[0][j] - m.D[i][j] });
    }
  }
  pairs.sort((a, b) => b.s - a.s);

  for (const { i, j } of pairs) {
    const ri = routeOf.get(i);
    const rj = routeOf.get(j);
    if (ri === undefined || rj === undefined || ri === rj) continue;
    const idxA = routes.findIndex((r) => r.id === ri);
    const idxB = routes.findIndex((r) => r.id === rj);
    if (idxA < 0 || idxB < 0) continue;
    const A = routes[idxA];
    const B = routes[idxB];
    const endA = A.stops[A.stops.length - 1];
    const endB = B.stops[B.stops.length - 1];
    if (i !== A.stops[0] && i !== endA) continue;
    if (j !== B.stops[0] && j !== endB) continue;
    if (!fits(A.load + B.load, m.capacity)) continue;

    const left = i === endA ? A.stops : A.stops.slice().reverse(); // ends with i
    const right = j === B.stops[0] ? B.stops : B.stops.slice().reverse(); // starts with j
    const merged = left.concat(right);
    const mergedId = nextRouteId++;
    routes[idxA] = { id: mergedId, stops: merged, load: A.load + B.load };
    routes.splice(idxB, 1);
    for (const s of merged) routeOf.set(s, mergedId);
  }
  return routes.map((r) => improveRoute(r.stops, m));
}

type PackMode = 'first' | 'best' | 'geo' | 'geo-tight' | 'sweep';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function packRoutes(m: Matrix, mode: PackMode, seed = 1): number[][] {
  const n = m.stops.length;
  const ids = Array.from({ length: n }, (_, i) => i + 1);
  const rng = mulberry32(seed);
  const angle = (id: number) => Math.atan2(m.stops[id - 1].lat - m.depot.lat, m.stops[id - 1].lng - m.depot.lng);

  if (mode === 'sweep') {
    // Sweep by polar angle, with a few rotations; split into capacity-feasible routes.
    const sorted = ids.slice().sort((a, b) => angle(a) - angle(b));
    const shift = seed % Math.max(1, n);
    const order = sorted.slice(shift).concat(sorted.slice(0, shift));
    const routes: number[][] = [];
    let cur: number[] = [];
    let load = 0;
    for (const id of order) {
      if (cur.length && !fits(load + m.vols[id], m.capacity)) {
        routes.push(cur);
        cur = [];
        load = 0;
      }
      cur.push(id);
      load += m.vols[id];
    }
    if (cur.length) routes.push(cur);
    return routes.map((r) => improveRoute(r, m));
  }

  // Sort by volume descending; random tiny tie jitter for the geo variants.
  const jitter = new Map<number, number>();
  if (mode === 'geo' || mode === 'geo-tight') ids.forEach((id) => jitter.set(id, rng() * 0.08));
  const order = ids.slice().sort((a, b) => {
    const dv = m.vols[b] - m.vols[a];
    if (Math.abs(dv) > 0.02) return dv;
    if (mode === 'geo' || mode === 'geo-tight') return (jitter.get(a) || 0) - (jitter.get(b) || 0);
    return a - b;
  });

  const bins: number[][] = [];
  const loads: number[] = [];
  for (const id of order) {
    const feasible: number[] = [];
    bins.forEach((b, bi) => {
      if (fits(loads[bi] + m.vols[id], m.capacity)) feasible.push(bi);
    });
    if (!feasible.length) {
      bins.push([id]);
      loads.push(m.vols[id]);
      continue;
    }
    let chosen = feasible[0];
    if (mode === 'best' || mode === 'first') {
      // first-fit / best-fit decreasing
      let bestRemain = Infinity;
      for (const bi of feasible) {
        const remain = m.capacity - (loads[bi] + m.vols[id]);
        if (mode === 'first') {
          chosen = bi;
          break;
        }
        if (remain < bestRemain - 1e-9) {
          bestRemain = remain;
          chosen = bi;
        }
      }
    } else {
      // Geographic: insert into the bin where the detour is smallest.
      let bestScore = Infinity;
      for (const bi of feasible) {
        const b = bins[bi];
        let minD = Infinity;
        for (const other of b) minD = Math.min(minD, m.D[id][other]);
        const remainAfter = m.capacity - (loads[bi] + m.vols[id]);
        const score =
          minD + (mode === 'geo-tight' ? remainAfter * 6000 : -remainAfter * 1200) + (b.length ? 0 : 8000);
        if (score < bestScore) {
          bestScore = score;
          chosen = bi;
        }
      }
    }
    bins[chosen].push(id);
    loads[chosen] += m.vols[id];
  }
  return bins.map((b) => improveRoute(b, m));
}

function routeKeySet(routes: number[][]): string {
  return routes
    .map((r) => r.slice().sort((a, b) => a - b).join(','))
    .sort()
    .join('|');
}

/** Re-optimise delivery order inside every route after cross-route moves. */
function polish(routes: number[][], m: Matrix): number[][] {
  return routes.map((r) => improveRoute(r, m));
}

/**
 * Cross-route local search: relocate, swap, and 2-opt* (tail exchange + reversed tail).
 * Route count is fixed; capacities are always respected.
 */
export function crossRouteSearch(routesIn: number[][], m: Matrix): number[][] {
  let routes = polish(routesIn, m);
  let loads = routes.map((r) => loadOf(r, m.vols));
  let costs = routes.map((r) => routeCost(r, m));
  const started = Date.now();
  const maxMs = 1800;
  let passGuard = 0;
  while (passGuard++ < 60 && Date.now() - started < maxMs) {
    let bestDelta = -1e-6;
    let bestApply: (() => void) | null = null;
    const K = routes.length;

    const consider = (newA: number[], newB: number[], ia: number, ib: number, newLoadA: number, newLoadB: number) => {
      if (!newA.length || !newB.length) return;
      const cA = routeCost(newA, m);
      const cB = routeCost(newB, m);
      const delta = cA + cB - costs[ia] - costs[ib];
      if (delta < bestDelta) {
        bestDelta = delta;
        bestApply = () => {
          routes[ia] = newA;
          routes[ib] = newB;
          loads[ia] = newLoadA;
          loads[ib] = newLoadB;
          costs[ia] = cA;
          costs[ib] = cB;
        };
      }
    };

    // Relocate
    for (let ia = 0; ia < K; ia++) {
      const A = routes[ia];
      if (A.length <= 1) continue;
      for (let i = 0; i < A.length; i++) {
        const s = A[i];
        const newA = A.slice(0, i).concat(A.slice(i + 1));
        const la = loads[ia] - m.vols[s];
        for (let ib = 0; ib < K; ib++) {
          if (ib === ia) continue;
          const lb = loads[ib] + m.vols[s];
          if (!fits(lb, m.capacity)) continue;
          const B = routes[ib];
          for (let p = 0; p <= B.length; p++) {
            const newB = B.slice(0, p).concat([s], B.slice(p));
            consider(newA, newB, ia, ib, la, lb);
          }
        }
      }
    }

    // Swap
    for (let ia = 0; ia < K; ia++) {
      for (let ib = ia + 1; ib < K; ib++) {
        const A = routes[ia];
        const B = routes[ib];
        for (let i = 0; i < A.length; i++) {
          for (let j = 0; j < B.length; j++) {
            const sa = A[i];
            const sb = B[j];
            const la = loads[ia] - m.vols[sa] + m.vols[sb];
            const lb = loads[ib] - m.vols[sb] + m.vols[sa];
            if (!fits(la, m.capacity) || !fits(lb, m.capacity)) continue;
            const newA = A.slice();
            const newB = B.slice();
            newA[i] = sb;
            newB[j] = sa;
            consider(newA, newB, ia, ib, la, lb);
          }
        }
      }
    }

    // 2-opt*: exchange tails (plain and reversed)
    for (let ia = 0; ia < K; ia++) {
      for (let ib = ia + 1; ib < K; ib++) {
        const A = routes[ia];
        const B = routes[ib];
        for (let i = 0; i <= A.length; i++) {
          const aPre = A.slice(0, i);
          const aSuf = A.slice(i);
          const loadAPre = loadOf(aPre, m.vols);
          const loadASuf = loads[ia] - loadAPre;
          for (let j = 0; j <= B.length; j++) {
            if (i === 0 && j === 0) continue;
            if (i === A.length && j === B.length) continue;
            const bPre = B.slice(0, j);
            const bSuf = B.slice(j);
            const loadBPre = loadOf(bPre, m.vols);
            const loadBSuf = loads[ib] - loadBPre;
            // plain tail swap
            const la = loadAPre + loadBSuf;
            const lb = loadBPre + loadASuf;
            if (fits(la, m.capacity) && fits(lb, m.capacity)) {
              consider(aPre.concat(bSuf), bPre.concat(aSuf), ia, ib, la, lb);
              // reversed tail swap (same loads)
              if (bSuf.length > 1 || aSuf.length > 1) {
                consider(aPre.concat(bSuf.slice().reverse()), bPre.concat(aSuf.slice().reverse()), ia, ib, la, lb);
              }
            }
          }
        }
      }
    }

    if (!bestApply) break;
    (bestApply as () => void)();
    // Re-optimise the two changed routes in place.
    routes = polish(routes, m);
    loads = routes.map((r) => loadOf(r, m.vols));
    costs = routes.map((r) => routeCost(r, m));
  }
  return polish(routes, m);
}

export interface SolveResult {
  routes: number[][]; // stop indices, 1-based into stops
  algorithm: string;
}

/** Main vehicle routing heuristic: minimise vehicle count first, then total distance. */
export function solveRoutes(stops: PlannerStop[], depot: LatLng, capacity: number, closed: boolean): SolveResult {
  const n = stops.length;
  if (!n) return { routes: [], algorithm: '' };
  const tooBig = stops.find((s) => s.volume > capacity + EPS);
  if (tooBig) throw new Error(`站点「${tooBig.address}」体积 ${tooBig.volume} 方，超过车辆容量 ${capacity} 方`);
  const totalVol = stops.reduce((s, x) => s + x.volume, 0);
  const lowerBound = Math.max(1, Math.ceil((totalVol - EPS) / capacity));
  const m = buildMatrix(stops, depot, capacity, closed);

  interface Candidate {
    routes: number[][];
    cost: number;
    source: string;
  }
  const candidates: Candidate[] = [];
  let minK = n + 1;

  const add = (raw: number[][], source: string) => {
    const routes = polish(raw.filter((r) => r.length), m);
    const k = routes.length;
    const cost = totalCost(routes, m);
    candidates.push({ routes, cost, source });
    if (k < minK) minK = k;
  };

  const savings = savingsRoutes(m);
  add(savings, 'savings');

  const packModes: PackMode[] = ['first', 'best', 'geo', 'geo-tight'];
  for (const mode of packModes) add(packRoutes(m, mode, 1), mode);
  for (let seed = 2; seed <= 8; seed++) add(packRoutes(m, 'geo', seed), `geo-${seed}`);
  for (let seed = 1; seed <= 8; seed++) add(packRoutes(m, 'sweep', seed * 3), `sweep-${seed}`);

  // Only minimum-vehicle packings are eligible; among them prefer savings structure when tied,
  // otherwise the shortest total distance, then do cross-route local search.
  let best: { routes: number[][]; cost: number; source: string } | null = null;
  const seen = new Set<string>();
  for (const c of candidates) {
    if (c.routes.length !== minK) continue;
    const key = routeKeySet(c.routes);
    if (seen.has(key)) continue;
    seen.add(key);
    const bonus = c.source === 'savings' ? -1 : 0;
    if (!best || c.cost + bonus < best.cost) best = { ...c };
  }
  if (!best) {
    // Should never happen, but keep a safe fallback: best packing regardless of K.
    best = candidates.reduce((a, b) => (a.routes.length < b.routes.length ? a : b));
    minK = best.routes.length;
  }

  // Cross-route local search on the best few candidates, keep the best final result.
  const starts = candidates
    .filter((c) => c.routes.length === minK)
    .sort((a, b) => a.cost - b.cost)
    .slice(0, Math.min(3, candidates.length));
  let finalRoutes = crossRouteSearch(best.routes, m);
  let finalCost = totalCost(finalRoutes, m);
  for (const start of starts) {
    const improved = crossRouteSearch(start.routes, m);
    const cost = totalCost(improved, m);
    if (cost < finalCost - 1e-6) {
      finalRoutes = improved;
      finalCost = cost;
    }
  }

  // Sort routes: heavier first, then longer
  finalRoutes = finalRoutes
    .slice()
    .sort((a, b) => loadOf(b, m.vols) - loadOf(a, m.vols) || routeCost(b, m) - routeCost(a, m));

  return {
    routes: finalRoutes,
    algorithm:
      minK <= lowerBound
        ? '容量约束节约里程 / 多策略装箱 + 跨车局部搜索'
        : '多策略装箱 + 跨车局部搜索（未能达到理论最少车数）',
  };
}

/* --------------------------------- scheduling ------------------------------- */

function parseTimeToMinutes(t: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((t || '').trim());
  if (!m) return 8 * 60;
  return Math.max(0, Math.min(23, parseInt(m[1], 10))) * 60 + Math.max(0, Math.min(59, parseInt(m[2], 10)));
}

export function formatClock(totalMinutes: number): string {
  const mins = Math.round(totalMinutes);
  const day = Math.floor(mins / 1440);
  const rem = ((mins % 1440) + 1440) % 1440;
  const h = Math.floor(rem / 60);
  const m = rem % 60;
  return `${day > 0 ? `次日 ` : ''}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDuration(seconds: number, short = false): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return short ? '0分' : '0 分钟';
  const mins = Math.round(seconds / 60);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (short) return h ? `${h}小时${m ? `${m}分` : ''}` : `${m}分`;
  return h ? `${h} 小时 ${m} 分` : `${m} 分钟`;
}

export function formatKm(meters: number): string {
  if (!Number.isFinite(meters)) return '—';
  return `${(meters / 1000).toFixed(meters >= 100000 ? 0 : 1)} km`;
}

interface RouteLegs {
  legDistances: number[]; // metres, between consecutive points [depot, ...stops, (depot)]
  legDurations: number[]; // seconds, driving
}

function computeRouteLegs(route: { stops: { lng: number; lat: number }[]; totalDistance: number; totalDuration: number; routingMode: string }, m: Matrix): RouteLegs {
  const pts: LatLng[] = [m.depot, ...route.stops];
  if (m.closed) pts.push(m.depot);
  const rawDist: number[] = [];
  const rawDur: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const d = estimateRoadDistance(pts[i], pts[i + 1]);
    rawDist.push(d);
    rawDur.push(d / AVG_SPEED_MPS);
  }
  const sumDist = rawDist.reduce((s, x) => s + x, 0) || 1;
  const sumDur = rawDur.reduce((s, x) => s + x, 0) || 1;
  const actualTotalDist = route.totalDistance > 0 ? route.totalDistance : sumDist;
  const actualTotalDur = route.totalDuration > 0 ? route.totalDuration : sumDur;
  const distScale = actualTotalDist / sumDist;
  const durScale = actualTotalDur / sumDur;
  return {
    legDistances: rawDist.map((d) => d * distScale),
    legDurations: rawDur.map((d) => d * durScale),
  };
}

function scheduleRoute(route: RoutePlan, m: Matrix, startMin: number, serviceMinutes: number): RoutePlan {
  const legs = computeRouteLegs(route, m);
  let cur = startMin;
  const stops = route.stops.map((s, i) => {
    cur += legs.legDurations[i] / 60;
    const arrival = cur;
    cur += serviceMinutes;
    return {
      ...s,
      seq: i + 1,
      serviceMinutes,
      arrivalTime: formatClock(arrival),
      leaveTime: formatClock(cur),
    };
  });
  if (m.closed) cur += legs.legDurations[legs.legDurations.length - 1] / 60;
  return {
    ...route,
    stops,
    returnTime: formatClock(cur),
    totalSpan: Math.round((cur - startMin) * 60),
  };
}

/* --------------------------------- plan build ------------------------------- */

export interface BuildPlanOptions {
  stops: PlannerStop[];
  depot: { name: string; address: string; lng: number; lat: number };
  capacity: number;
  returnToDepot: boolean;
  departureTime: string;
  serviceMinutes: number;
  inputSignature: string;
  demo: boolean;
  warnings?: string[];
}

export function buildPlan(opts: BuildPlanOptions): Plan {
  const {
    stops,
    depot,
    capacity,
    returnToDepot,
    departureTime,
    serviceMinutes,
    inputSignature,
    demo,
  } = opts;
  if (!stops.length) throw new Error('没有可规划的站点');
  const over = stops.filter((s) => s.volume > capacity + EPS);
  if (over.length) {
    throw new Error(`有 ${over.length} 个站点体积超过车辆容量，请调高容量或取消勾选对应订单`);
  }
  const totalVol = stops.reduce((s, x) => s + x.volume, 0);
  const lowerBound = Math.max(1, Math.ceil((totalVol - EPS) / capacity));
  let solved: SolveResult;
  try {
    solved = solveRoutes(stops, depot, capacity, returnToDepot);
  } catch (e) {
    throw new Error(`路线求解失败：${e instanceof Error ? e.message : String(e)}`);
  }
  if (!solved.routes.length) throw new Error('未能生成有效路线，请检查订单数据');

  const m = buildMatrix(stops, depot, capacity, returnToDepot);
  const startMin = parseTimeToMinutes(departureTime);
  const warnings = [...(opts.warnings || [])];

  const routes: RoutePlan[] = solved.routes.map((indices, idx) => {
    const routeStops = indices.map((id) => stops[id - 1]);
    const orderedStops = routeStops.map((s, i) => ({ ...s, seq: i + 1 }));
    // estimated totals (replaced by AMap driving data later when available)
    const pts: LatLng[] = [depot, ...routeStops];
    if (returnToDepot) pts.push(depot);
    let totalDistance = 0;
    let totalDuration = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      totalDistance += estimateRoadDistance(pts[i], pts[i + 1]);
      totalDuration += estimateRoadDuration(pts[i], pts[i + 1]);
    }
    const volume = Math.round(routeStops.reduce((s, x) => s + x.volume, 0) * 1000) / 1000;
    const packages = routeStops.reduce((s, x) => s + x.packages, 0);
    const orderCount = routeStops.reduce((s, x) => s + x.orders.length, 0);
    const base: RoutePlan = {
      id: `v${idx + 1}`,
      index: idx + 1,
      name: `${idx + 1}号车`,
      color: ROUTE_COLORS[idx % ROUTE_COLORS.length],
      stops: orderedStops.map((s) => toPlanStop(s, 0, serviceMinutes, '', '')),
      volume,
      packages,
      orderCount,
      stopCount: routeStops.length,
      loadRate: volume / capacity,
      totalDistance: Math.round(totalDistance),
      totalDuration: Math.round(totalDuration),
      totalSpan: 0,
      returnTime: '',
      routingMode: 'estimate',
      path: [],
    };
    return scheduleRoute(base, m, startMin, serviceMinutes);
  });

  const totalDistance = routes.reduce((s, r) => s + r.totalDistance, 0);
  const totalDuration = routes.reduce((s, r) => s + r.totalDuration, 0);
  // Fleet completion makespan = the longest single vehicle's span (all vehicles depart together).
  const totalSpan = routes.reduce((m, r) => Math.max(m, r.totalSpan), 0);
  const totalPackages = routes.reduce((s, r) => s + r.packages, 0);
  const totalOrders = routes.reduce((s, r) => s + r.orderCount, 0);
  const totalStops = routes.reduce((s, r) => s + r.stopCount, 0);
  const totalVolume = Math.round(routes.reduce((s, r) => s + r.volume, 0) * 1000) / 1000;

  const coarseStops = stops.filter((s) => s.geoLevel && isCoarseLevel(s.geoLevel));
  if (coarseStops.length) {
    warnings.push(
      `有 ${coarseStops.length} 个站点仅定位到区县/乡镇/道路级别，路线顺序可能与实际有偏差，建议在订单明细中核对地址。`,
    );
  }
  if (demo) {
    warnings.unshift('当前方案使用演示坐标与估算里程，仅用于展示流程；点击「重新规划」并配置高德 Key 后将使用真实定位与驾车路线。');
  }
  if (!returnToDepot) warnings.push('当前方案为单程配送，不计算返回仓库的里程。');

  return {
    id: `plan_${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    inputSignature,
    algorithm: solved.algorithm,
    routes,
    metrics: {
      vehicles: routes.length,
      stops: totalStops,
      orders: totalOrders,
      volume: totalVolume,
      packages: totalPackages,
      capacity,
      totalDistance,
      totalDuration,
      totalSpan,
      minVehicles: lowerBound,
      loadRate: totalVolume / (routes.length * capacity),
      avgLoadRate: routes.reduce((s, r) => s + Math.min(1, r.loadRate), 0) / routes.length,
    },
    routingMode: 'estimate',
    demo,
    warnings,
    returnToDepot,
    departureTime,
    serviceMinutes,
    depot: { ...depot },
  };
}

function toPlanStop(s: PlannerStop, seq: number, serviceMinutes: number, arrivalTime: string, leaveTime: string): PlanStop {
  const orders: PlanOrder[] = s.orders.map((o) => ({
    uid: o.uid,
    orderNo: o.orderNo,
    recipient: o.recipient || '收货人',
    phone: o.phone,
    address: shortAddress(o),
    fullAddress: buildFullAddress(o),
    volume: Math.round((Number(o.volume) || 0) * 1000) / 1000,
    packages: Number(o.packages) || 0,
    appointmentDate: o.appointmentDate || '',
    installDate: o.installDate || '',
    installer: o.installer || '',
    products: o.products || '',
    remark: o.remark || '',
    district: o.district || '',
    city: o.city || '',
  }));
  return {
    key: s.key,
    seq,
    name: s.recipients.join('、'),
    recipients: s.recipients,
    phones: s.phones,
    address: s.address,
    fullAddress: s.fullAddress,
    district: s.district,
    city: s.city,
    volume: s.volume,
    packages: s.packages,
    orders,
    lng: s.lng,
    lat: s.lat,
    arrivalTime,
    leaveTime,
    serviceMinutes,
    geoLevel: s.geoLevel,
  };
}

/** Recompute ETAs / totalSpan after actual driving distance & duration are attached. */
export function reschedulePlan(plan: Plan): Plan {
  const m = buildMatrixFromPlan(plan);
  const startMin = parseTimeToMinutes(plan.departureTime);
  const routes = plan.routes.map((r) => scheduleRoute(r, m, startMin, plan.serviceMinutes));
  const metrics = {
    ...plan.metrics,
    totalDistance: routes.reduce((s, r) => s + r.totalDistance, 0),
    totalDuration: routes.reduce((s, r) => s + r.totalDuration, 0),
    totalSpan: routes.reduce((m, r) => Math.max(m, r.totalSpan), 0),
  };
  const realCount = routes.filter((r) => r.routingMode === 'amap').length;
  const routingMode: Plan['routingMode'] = realCount === routes.length ? 'amap' : realCount > 0 ? 'mixed' : 'estimate';
  return { ...plan, routes, metrics, routingMode };
}

function buildMatrixFromPlan(plan: Plan): Matrix {
  // Matrix only needs depot + stop coordinates; dummy stops keep types simple.
  const allStops = plan.routes.flatMap((r) => r.stops);
  const dummyStops: PlannerStop[] = allStops.map((s) => ({
    key: s.key,
    orders: [],
    recipients: s.recipients,
    phones: s.phones,
    address: s.address,
    fullAddress: s.fullAddress,
    district: s.district,
    city: s.city,
    volume: s.volume,
    packages: s.packages,
    lng: s.lng,
    lat: s.lat,
    geoLevel: s.geoLevel,
    demo: false,
  }));
  void allStops;
  // scheduleRoute only reads m.depot / m.closed, so stops content is not used.
  return buildMatrix([], { lng: plan.depot.lng, lat: plan.depot.lat }, plan.metrics.capacity, plan.returnToDepot);
}

/** Signature of every planning input; used to detect stale plans. */
export function buildInputSignature(orders: Order[], depot: Depot | null, settings: Settings): string {
  const selected = orders
    .filter((o) => o.selected)
    .map((o) => [
      o.uid,
      o.volume,
      o.packages,
      o.recipient,
      o.phone,
      o.province,
      o.city,
      o.district,
      o.street,
      o.address,
      o.lng ?? null,
      o.lat ?? null,
      o.coordSource,
      o.geoLevel ?? '',
      o.orderNo,
      o.appointmentDate,
      o.installDate,
      o.installer,
      o.products,
      o.remark,
      o.depotName,
      o.depotAddress,
    ])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return JSON.stringify({
    o: selected,
    d: depot ? [depot.name, depot.address, depot.lng ?? null, depot.lat ?? null, depot.source] : null,
    s: [settings.capacity, settings.departureTime, settings.serviceMinutes, settings.returnToDepot],
  });
}

/** Join the ordered stops into a simple polyline, used by the offline estimate. */
export function buildEstimatedPath(stops: { lng: number; lat: number }[], depot: LatLng, closed: boolean): [number, number][] {
  const pts: [number, number][] = [[depot.lng, depot.lat], ...stops.map((s) => [s.lng, s.lat] as [number, number])];
  if (closed) pts.push([depot.lng, depot.lat]);
  return pts;
}

/** A short human-readable summary of a vehicle load. */
export function summarizeLoad(volume: number, capacity: number): string {
  return `${volume.toFixed(2)} / ${capacity} 方`;
}
