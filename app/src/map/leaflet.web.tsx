import 'leaflet/dist/leaflet.css';
import './map.css';
import L from 'leaflet';
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { View } from 'react-native';
import { Txt, useColors } from '../ui';
import { pinElement } from './pin.web';
import { MapHandle, MapProps, PLACE_COLOR, ROUTE_COLOR } from './types';

const animate = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** OpenStreetMap, used on the web when no Google Maps key is configured. */
export const LeafletMap = forwardRef<MapHandle, MapProps>(function LeafletMap(p, ref) {
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const shapes = useRef<L.LayerGroup | null>(null);
  const latest = useRef(p);
  const c = useColors();
  const [missing, setMissing] = useState(false);
  latest.current = p;

  useEffect(() => {
    const m = L.map(holder.current!, { zoomControl: false }).setView([p.center.lat, p.center.lng], p.zoom ?? 15);
    L.control.zoom({ position: 'bottomright', zoomInTitle: 'Agrandir', zoomOutTitle: 'Réduire' }).addTo(m);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).on('tileerror', () => setMissing(true)).on('tileload', () => setMissing(false)).addTo(m);
    m.on('click', (e) => latest.current.onPress?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    shapes.current = L.layerGroup().addTo(m);
    map.current = m;
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(holder.current!);
    return () => {
      resize.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const g = shapes.current!;
    g.clearLayers();
    p.circles?.forEach((c) => L.circle([c.center.lat, c.center.lng], { radius: c.radiusM, color: PLACE_COLOR, weight: 2, fillOpacity: 0.14, interactive: false }).addTo(g));
    p.circles?.forEach((c) => c.name && L.tooltip({ permanent: true, direction: 'bottom', className: 'safekid-place' }).setLatLng([c.center.lat - c.radiusM / 111_320, c.center.lng]).setContent(document.createTextNode(c.name) as unknown as HTMLElement).addTo(g));
    if (p.route?.length) L.polyline(p.route.map((r) => [r.lat, r.lng]), { color: ROUTE_COLOR, weight: 6, interactive: false }).addTo(g);
    p.markers?.forEach((m) => {
      if (m.accuracyM && m.accuracyM > 40) {
        L.circle([m.point.lat, m.point.lng], { radius: m.accuracyM, color: m.color, weight: 1, fillOpacity: 0.12, interactive: false }).addTo(g);
      }
      const size = m.look === 'me' ? 22 : 44;
      L.marker([m.point.lat, m.point.lng], { icon: L.divIcon({ html: pinElement(m), className: '', iconSize: [size, size] }), title: m.label, alt: m.label })
        .on('click', () => latest.current.onMarkerPress?.(m.id))
        .addTo(g);
    });
  }, [p.markers, p.circles, p.route]);

  useImperativeHandle(ref, () => ({
    focus: (c, zoom = 16) => void map.current?.invalidateSize().setView([c.lat, c.lng], zoom, { animate: animate() }),
    follow: (from, to) => {
      const m = map.current;
      if (m?.getBounds().contains([from.lat, from.lng]) && !m.getBounds().pad(-0.15).contains([to.lat, to.lng])) m.panTo([to.lat, to.lng], { animate: animate() });
    },
    fit: (points) => {
      if (points.length) map.current?.fitBounds(L.latLngBounds(points.map((x) => [x.lat, x.lng])), { padding: [60, 60], maxZoom: 16, animate: animate() });
    },
  }));
  return (
    <View style={p.style}>
      <div ref={holder} style={{ position: 'absolute', inset: 0, zIndex: 0, ['--map-inset' as string]: `${p.inset ?? 0}px` }} className={c.dark ? 'safekid-map safekid-dark' : 'safekid-map'} />
      {missing ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 30 + (p.inset ?? 0), left: 10, right: 60, alignItems: 'flex-start' }}>
          <View style={{ backgroundColor: c.raised, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 }}>
            <Txt v="small">Le dessin des rues ne charge pas.</Txt>
          </View>
        </View>
      ) : null}
    </View>
  );
});
