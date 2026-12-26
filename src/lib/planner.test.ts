import { describe, expect, it } from 'vitest';
import sample from '../data/sampleData.json';
import type { Order, Settings } from '../types';
import { buildFullAddress } from './address';
import { buildInputSignature, buildPlan, groupOrdersIntoStops, solveRoutes } from './planner';

function sampleOrders(): Order[] {
  return sample.orders.map((o) => ({
    uid: o.id,
    orderNo: o.id,
    recipient: o.recipient,
    phone: o.phone,
    province: o.province,
    city: o.city,
    district: o.district,
    street: o.street,
    address: o.address,
    volume: o.volume,
    packages: o.packages,
    appointmentDate: o.appointmentDate,
    installDate: o.installDate,
    installer: o.installer,
    installerPhone: o.installerPhone,
    lineArea: o.lineArea,
    pickupPoint: o.pickupPoint,
    depotName: o.depotName,
    depotAddress: o.depotAddress,
    depotPhone: o.depotPhone,
    products: o.products,
    warehouse: o.warehouse,
    status: o.status,
    urgent: o.urgent,
    remark: o.remark,
    selected: true,
    lng: o.demoLng,
    lat: o.demoLat,
    coordSource: 'demo' as const,
    geoStatus: 'ok' as const,
  }));
}

const depot = { name: '测试仓', address: '德城区', lng: 116.437, lat: 37.397 };
const settings: Settings = { capacity: 8, departureTime: '08:00', serviceMinutes: 15, returnToDepot: true };

describe('route planner', () => {
  it('builds clean full addresses', () => {
    expect(
      buildFullAddress({
        province: '山东省',
        city: '德州市',
        district: '临邑县',
        street: '邢侗街道',
        address: '山东德州市临邑县邢侗街道-鑫都御景苑西区五号楼四單元402号房.',
      }),
    ).toBe('山东省德州市临邑县邢侗街道-鑫都御景苑西区五号楼四單元402号房.');
    expect(
      buildFullAddress({
        province: '山东省',
        city: '德州市',
        district: '德城区',
        street: '天衢街道',
        address: '天衢街道崇文府2-1-901【配送拨打:18416723990转1343】',
      }),
    ).toBe('山东省德州市德城区天衢街道崇文府2-1-901');
  });

  it('groups sample orders into stops', () => {
    const stops = groupOrdersIntoStops(sampleOrders());
    expect(stops.length).toBe(59);
    expect(stops.reduce((s, x) => s + x.volume, 0)).toBeCloseTo(69.043, 3);
    expect(stops.reduce((s, x) => s + x.orders.length, 0)).toBe(80);
    expect(stops.every((s) => s.volume <= 8)).toBe(true);
  });

  it('plans the 8 m³ sample with the minimum 9 vehicles and respects capacity', () => {
    const orders = sampleOrders();
    const stops = groupOrdersIntoStops(orders);
    const t0 = performance.now();
    const plan = buildPlan({
      stops,
      depot,
      capacity: 8,
      returnToDepot: true,
      departureTime: '08:00',
      serviceMinutes: 15,
      inputSignature: buildInputSignature(orders, { ...depot, phone: '', source: 'demo' }, settings),
      demo: true,
    });
    const ms = performance.now() - t0;
    console.log('plan took', Math.round(ms), 'ms', plan.routes.map((r) => [r.volume, r.stopCount, Math.round(r.totalDistance / 1000)]));
    expect(plan.routes.length).toBe(9);
    expect(plan.metrics.orders).toBe(80);
    expect(plan.metrics.stops).toBe(59);
    expect(plan.metrics.volume).toBeCloseTo(69.043, 3);
    expect(plan.routes.every((r) => r.volume <= 8 + 1e-6)).toBe(true);
    expect(plan.routes.every((r) => r.loadRate <= 1 + 1e-6)).toBe(true);
    const keys = plan.routes.flatMap((r) => r.stops.map((s) => s.key));
    expect(new Set(keys).size).toBe(59);
    // every route's stop sequence is 1..n and has ETA
    for (const r of plan.routes) {
      expect(r.stops.map((s) => s.seq)).toEqual(r.stops.map((_, i) => i + 1));
      expect(r.stops.every((s) => /^\d{2}:\d{2}$/.test(s.arrivalTime))).toBe(true);
      expect(r.stopCount).toBe(r.stops.length);
    }
    expect(ms).toBeLessThan(12000);
  });

  it('adapts vehicle count to capacity changes', () => {
    const stops = groupOrdersIntoStops(sampleOrders());
    for (const [cap, expectedMin] of [
      [10, 7],
      [12, 6],
      [7, 10],
      [6, 12],
    ] as const) {
      const solved = solveRoutes(stops, depot, cap, true);
      expect(solved.routes.length).toBe(expectedMin);
      for (const r of solved.routes) {
        const v = r.reduce((s, id) => s + stops[id - 1].volume, 0);
        expect(v).toBeLessThanOrEqual(cap + 1e-6);
      }
      expect(solved.routes.reduce((s, r) => s + r.length, 0)).toBe(stops.length);
    }
    expect(() => solveRoutes(stops, depot, 5, true)).toThrow(/超过车辆容量/);
  });

  it('buildInputSignature changes with planning inputs', () => {
    const orders = sampleOrders();
    const sig = buildInputSignature(orders, { ...depot, phone: '', source: 'demo' }, settings);
    expect(buildInputSignature(orders, { ...depot, phone: '', source: 'demo' }, { ...settings, capacity: 9 })).not.toBe(sig);
    expect(
      buildInputSignature(orders.map((o, i) => (i === 0 ? { ...o, selected: false } : o)), { ...depot, phone: '', source: 'demo' }, settings),
    ).not.toBe(sig);
  });
});
