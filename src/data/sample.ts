import type { Depot, DepotOption, Order, Settings } from '../types';
import raw from './sampleData.json';

export const SAMPLE_META = {
  sourceFile: raw.sourceFile,
  notice: raw.notice,
  anonymized: raw.anonymized,
};

export const DEFAULT_SETTINGS: Settings = {
  capacity: 8,
  departureTime: '08:00',
  serviceMinutes: 15,
  returnToDepot: true,
};

export function createSampleOrders(): Order[] {
  return raw.orders.map((o) => ({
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
    coordSource: 'demo',
    geoStatus: 'ok',
  }));
}

export function createSampleDepots(): DepotOption[] {
  return raw.depots.map((d) => ({
    id: `${d.name}__${d.address}`,
    name: d.name,
    address: d.address,
    phone: d.phone,
    count: raw.orders.length,
  }));
}

export function createSampleDepot(): Depot {
  const d = raw.depots[0];
  return {
    name: d.name,
    address: d.address,
    phone: d.phone,
    lng: d.lng,
    lat: d.lat,
    source: 'demo',
    geoLevel: '演示坐标',
  };
}

export const SAMPLE_DEPOT_ADDRESS = raw.depots[0].address;
export const SAMPLE_DEPOT_COORDS = { lng: raw.depots[0].lng, lat: raw.depots[0].lat };
