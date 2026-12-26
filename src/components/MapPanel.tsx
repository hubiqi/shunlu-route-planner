import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Layers, TriangleAlert } from 'lucide-react';
import type { Plan } from '../types';
import { buildEstimatedPath, formatKm } from '../lib/planner';
import { fmtVol2, routeRoutingLabel } from '../lib/labels';

export interface MapFocus {
  kind: 'all' | 'route' | 'stop';
  id?: string;
  nonce: number;
}

interface MapPanelProps {
  plan: Plan;
  mapFilter: string; // 'all' | routeId
  selectedRouteId: string | null;
  selectedStopKey: string | null;
  mapFocus: MapFocus;
  onPickAll: () => void;
  onPickRoute: (routeId: string) => void;
  onPickStop: (routeId: string, stopKey: string) => void;
}

const AMAP_TILES = 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}';

function esc(s: string): string {
  return (s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

export function MapPanel({
  plan,
  mapFilter,
  selectedRouteId,
  selectedStopKey,
  mapFocus,
  onPickAll,
  onPickRoute,
  onPickStop,
}: MapPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);
  const [tileIssue, setTileIssue] = useState(false);
  const cbRef = useRef({ onPickRoute, onPickStop });
  cbRef.current = { onPickRoute, onPickStop };
  const initCenter = useRef<[number, number]>([plan.depot.lat, plan.depot.lng]);

  /* ------------------------------- init once ------------------------------- */
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = L.map(container, {
      zoomControl: false,
      attributionControl: false,
      minZoom: 4,
      maxZoom: 18,
    }).setView(initCenter.current, 9);

    const tiles = L.tileLayer(AMAP_TILES, {
      subdomains: ['1', '2', '3', '4'],
      minZoom: 4,
      maxZoom: 18,
      className: 'amap-tiles',
    }).addTo(map);

    let errors = 0;
    tiles.on('tileerror', () => {
      errors += 1;
      if (errors >= 3) setTileIssue(true);
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    const layers = L.layerGroup().addTo(map);
    mapRef.current = map;
    layersRef.current = layers;

    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(container);
    const timer = window.setTimeout(() => map.invalidateSize(), 60);

    return () => {
      window.clearTimeout(timer);
      ro.disconnect();
      layers.clearLayers();
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, []);

  /* ------------------------------ draw overlays ----------------------------- */
  useEffect(() => {
    const map = mapRef.current;
    const layers = layersRef.current;
    if (!map || !layers) return;
    layers.clearLayers();

    const focusedId = mapFilter !== 'all' ? mapFilter : selectedRouteId;
    const ordered = plan.routes.slice().sort((a, b) => Number(a.id === focusedId) - Number(b.id === focusedId));

    for (const route of ordered) {
      const isOn = mapFilter === 'all' || route.id === mapFilter;
      const isFocus = route.id === focusedId;
      const path = route.path.length >= 2 ? route.path : buildEstimatedPath(route.stops, plan.depot, plan.returnToDepot);
      const latlngs = path.map(([lng, lat]) => [lat, lng] as [number, number]);
      if (!latlngs.length) continue;

      if (mapFilter === 'all') {
        if (isFocus) {
          L.polyline(latlngs, { color: '#ffffff', weight: 9, opacity: 0.9, lineJoin: 'round', interactive: false }).addTo(layers);
          L.polyline(latlngs, { color: route.color, weight: 5, opacity: 0.96, lineJoin: 'round' })
            .addTo(layers)
            .bindTooltip(`${esc(route.name)} · ${fmtVol2(route.volume)} 方 · ${formatKm(route.totalDistance)}`, { sticky: true, className: 'map-tooltip' });
        } else {
          L.polyline(latlngs, { color: route.color, weight: 3.2, opacity: 0.55, lineJoin: 'round' })
            .addTo(layers)
            .bindTooltip(`${esc(route.name)} · ${fmtVol2(route.volume)} 方 · ${formatKm(route.totalDistance)}`, { sticky: true, className: 'map-tooltip' })
            .on('click', () => cbRef.current.onPickRoute(route.id));
        }
      } else if (isOn) {
        L.polyline(latlngs, { color: '#ffffff', weight: 10, opacity: 0.92, lineJoin: 'round', interactive: false }).addTo(layers);
        L.polyline(latlngs, { color: route.color, weight: 5.5, opacity: 0.98, lineJoin: 'round' })
          .addTo(layers)
          .bindTooltip(`${esc(route.name)} · ${fmtVol2(route.volume)} 方 · ${formatKm(route.totalDistance)}`, { sticky: true, className: 'map-tooltip' });
      } else {
        L.polyline(latlngs, { color: route.color, weight: 2, opacity: 0.16, lineJoin: 'round', interactive: false }).addTo(layers);
      }
    }

    // Stop markers
    for (const route of plan.routes) {
      if (mapFilter !== 'all' && route.id !== mapFilter) continue;
      const dim = mapFilter === 'all' && route.id !== focusedId;
      for (const stop of route.stops) {
        const isSel = route.id === selectedRouteId && stop.key === selectedStopKey;
        const icon = L.divIcon({
          className: 'map-stop-icon',
          html: `<div class="map-stop ${isSel ? 'is-selected' : ''} ${dim ? 'is-dim' : ''}" style="--c:${route.color}">${stop.seq}</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        const marker = L.marker([stop.lat, stop.lng], {
          icon,
          keyboard: false,
          zIndexOffset: isSel ? 500 : route.id === focusedId ? 300 : 100,
        }).addTo(layers);
        marker.bindTooltip(
          `<div class="map-tip">
            <div class="map-tip-head"><i style="background:${route.color}"></i>${esc(route.name)} · 第 ${stop.seq} 站 · 到达 ${esc(stop.arrivalTime || '—')}</div>
            <strong>${esc(stop.recipients.join('、'))}</strong>
            <div>${esc(stop.address)}</div>
            <div class="map-tip-meta">${fmtVol2(stop.volume)} 方 · ${stop.packages} 件 · ${stop.orders.length} 单</div>
          </div>`,
          { direction: 'top', offset: [0, -13], opacity: 1, className: 'map-tooltip' },
        );
        marker.on('click', () => cbRef.current.onPickStop(route.id, stop.key));
        if (isSel) marker.openTooltip();
      }
    }

    // Depot marker on top
    const depotIcon = L.divIcon({
      className: 'map-depot-icon',
      html: '<div class="map-depot"><span>仓</span></div>',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });
    L.marker([plan.depot.lat, plan.depot.lng], { icon: depotIcon, zIndexOffset: 700, keyboard: false })
      .addTo(layers)
      .bindTooltip(
        `<div class="map-tip"><div class="map-tip-head"><i style="background:#173A34"></i>集货点 · 起点</div><strong>${esc(plan.depot.name)}</strong><div>${esc(plan.depot.address)}</div></div>`,
        { direction: 'top', offset: [0, -16], opacity: 1, className: 'map-tooltip' },
      );
  }, [plan, mapFilter, selectedRouteId, selectedStopKey]);

  /* ---------------------------------- fit ---------------------------------- */
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const fitPoints = (pts: [number, number][]) => {
      if (!pts.length) return;
      if (pts.length === 1) {
        map.setView(pts[0], 13);
      } else {
        map.fitBounds(L.latLngBounds(pts), { padding: [48, 48], maxZoom: 14 });
      }
    };
    if (mapFocus.kind === 'all') {
      const pts: [number, number][] = [
        [plan.depot.lat, plan.depot.lng],
        ...plan.routes.flatMap((r) => r.stops.map((s) => [s.lat, s.lng] as [number, number])),
      ];
      fitPoints(pts);
    } else if (mapFocus.kind === 'route') {
      const r = plan.routes.find((x) => x.id === mapFocus.id);
      if (r) {
        fitPoints([[plan.depot.lat, plan.depot.lng], ...r.stops.map((s) => [s.lat, s.lng] as [number, number])]);
      }
    } else if (mapFocus.kind === 'stop') {
      for (const r of plan.routes) {
        const s = r.stops.find((x) => x.key === mapFocus.id);
        if (s) {
          map.setView([s.lat, s.lng], Math.max(map.getZoom(), 14), { animate: true });
          break;
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapFocus.nonce]);

  return (
    <div className="map-wrap">
      <div className="map-canvas" ref={containerRef} aria-label="配送路线地图" />

      <div className="map-chips" role="tablist" aria-label="按车辆筛选">
        <button
          type="button"
          className={`map-chip ${mapFilter === 'all' ? 'is-active' : ''}`}
          onClick={onPickAll}
          role="tab"
          aria-selected={mapFilter === 'all'}
        >
          <Layers size={13} />
          全部 {plan.routes.length} 辆
        </button>
        {plan.routes.map((r) => (
          <button
            key={r.id}
            type="button"
            className={`map-chip ${mapFilter === r.id ? 'is-active' : ''}`}
            onClick={() => onPickRoute(r.id)}
            role="tab"
            aria-selected={mapFilter === r.id}
            title={`${r.name} · ${fmtVol2(r.volume)} 方 · ${r.stopCount} 站`}
          >
            <span className="chip-dot" style={{ background: r.color }} />
            {r.name}
          </button>
        ))}
      </div>

      <div className={`map-source ${tileIssue ? 'is-warn' : ''}`} title="地图与路线数据来源">
        {tileIssue ? <TriangleAlert size={13} /> : <span className="source-dot" />}
        {tileIssue ? '底图受限 · 示意底图' : `底图 © 高德 · 路线 ${routeRoutingLabel(plan.routingMode === 'amap' ? 'amap' : 'estimate')}`}
      </div>

      <div className="map-legend">
        <span className="legend-item">
          <i className="legend-depot">仓</i>
          集货点 / 起点
        </span>
        <span className="legend-item">
          <i className="legend-stop">1</i>
          站点序号 = 送达顺序
        </span>
        <span className="legend-item legend-hint">点击车辆卡片或地图标记查看详情</span>
      </div>

      {tileIssue && (
        <div className="map-tile-warning">
          <TriangleAlert size={14} />
          高德底图瓦片加载受限，已切为示意底图；站点、路线与规划计算不受影响。
        </div>
      )}
    </div>
  );
}
