export type CoordSource = 'amap' | 'poi' | 'cache' | 'demo' | 'manual' | 'unset';
export type GeoStatus = 'none' | 'ok' | 'failed';
export type RoutingMode = 'amap' | 'estimate';

export interface Order {
  uid: string;
  orderNo: string;
  recipient: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  street: string;
  address: string;
  volume: number;
  packages: number;
  appointmentDate: string;
  installDate: string;
  installer: string;
  installerPhone: string;
  lineArea: string;
  pickupPoint: string;
  depotName: string;
  depotAddress: string;
  depotPhone: string;
  products: string;
  warehouse: string;
  status: string;
  urgent: string;
  remark: string;
  selected: boolean;
  lng?: number;
  lat?: number;
  coordSource: CoordSource;
  geoLevel?: string;
  geoLabel?: string;
  geoStatus: GeoStatus;
  geoError?: string;
}

export interface DepotOption {
  id: string;
  name: string;
  address: string;
  phone: string;
  count: number;
}

export interface Depot {
  name: string;
  address: string;
  phone: string;
  lng?: number;
  lat?: number;
  source: CoordSource;
  geoLevel?: string;
  geoLabel?: string;
  error?: string;
}

export interface Settings {
  capacity: number;
  departureTime: string;
  serviceMinutes: number;
  returnToDepot: boolean;
}

export interface PlanOrder {
  uid: string;
  orderNo: string;
  recipient: string;
  phone: string;
  address: string;
  fullAddress: string;
  volume: number;
  packages: number;
  appointmentDate: string;
  installDate: string;
  installer: string;
  products: string;
  remark: string;
  district: string;
  city: string;
}

export interface PlanStop {
  key: string;
  seq: number;
  name: string;
  recipients: string[];
  phones: string[];
  address: string;
  fullAddress: string;
  district: string;
  city: string;
  volume: number;
  packages: number;
  orders: PlanOrder[];
  lng: number;
  lat: number;
  arrivalTime: string;
  leaveTime: string;
  serviceMinutes: number;
  geoLevel?: string;
}

export interface RoutePlan {
  id: string;
  index: number;
  name: string;
  color: string;
  stops: PlanStop[];
  volume: number;
  packages: number;
  orderCount: number;
  stopCount: number;
  loadRate: number;
  totalDistance: number;
  totalDuration: number;
  totalSpan: number;
  returnTime?: string;
  routingMode: RoutingMode;
  path: [number, number][];
  note?: string;
}

export interface PlanMetrics {
  vehicles: number;
  stops: number;
  orders: number;
  volume: number;
  packages: number;
  capacity: number;
  totalDistance: number;
  totalDuration: number;
  totalSpan: number;
  minVehicles: number;
  loadRate: number;
  avgLoadRate: number;
}

export interface Plan {
  id: string;
  createdAt: string;
  inputSignature: string;
  algorithm: string;
  routes: RoutePlan[];
  metrics: PlanMetrics;
  routingMode: 'amap' | 'mixed' | 'estimate';
  demo: boolean;
  warnings: string[];
  returnToDepot: boolean;
  departureTime: string;
  serviceMinutes: number;
  depot: { name: string; address: string; lng: number; lat: number };
}

export interface ImportResult {
  orders: Order[];
  depots: DepotOption[];
  skipped: number;
  totalRows: number;
  sheetName: string;
  fileName: string;
}

export interface GeocodeResult {
  lng: number;
  lat: number;
  level: string;
  label: string;
  formattedAddress: string;
  source: 'amap' | 'poi';
}

export interface ProgressState {
  phase: 'geocoding' | 'routing' | 'planning';
  current: number;
  total: number;
  label: string;
}
