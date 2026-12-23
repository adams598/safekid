import { AdvancedMarker, APIProvider, Circle, Map, Polyline, useMap } from '@vis.gl/react-google-maps';
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { View } from 'react-native';
import { LeafletMap } from './leaflet.web';
import { pinElement } from './pin.web';
import { MapHandle, MapMarker, MapProps, PLACE_COLOR, ROUTE_COLOR } from './types';

function Pin({ marker }: { marker: MapMarker }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => el.current?.replaceChildren(pinElement(marker)), [marker]);
  return <div ref={el} style={{ transform: 'translateY(50%)' }} />;
}
const Bridge = forwardRef<MapHandle>(function Bridge(_p, ref) {
  const map = useMap();
  useImperativeHandle(ref, () => ({
    focus: (c, zoom = 16) => {
      map?.panTo(c);
      map?.setZoom(zoom);
    },
    follow: (from, to) => {
      const bounds = map?.getBounds();
      if (bounds?.contains(from) && !bounds.contains(to)) map?.panTo(to);
    },
    fit: (points) => {
      if (!map || !points.length) return;
      const bounds = new google.maps.LatLngBounds();
      points.forEach((x) => bounds.extend(x));
      map.fitBounds(bounds, 60);
    },
  }), [map]);
  return null;
});

/** Google Maps on the web; falls back to OpenStreetMap if Google refuses the key or cannot load. */
export const GoogleWebMap = forwardRef<MapHandle, MapProps & { apiKey: string }>(function GoogleWebMap({ apiKey, ...p }, ref) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    (window as any).gm_authFailure = () => setFailed(true);
  }, []);
  if (failed) return <LeafletMap ref={ref} {...p} />;
  return (
    <View style={p.style}>
      <APIProvider apiKey={apiKey} language="fr" onError={() => setFailed(true)}>
        <Map style={{ position: 'absolute', inset: 0 }} mapId={process.env.EXPO_PUBLIC_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID'} defaultCenter={p.center}
          defaultZoom={p.zoom ?? 15} gestureHandling="greedy" disableDefaultUI zoomControl clickableIcons={false}
          onClick={(e) => e.detail.latLng && p.onPress?.(e.detail.latLng)}>
          <Bridge ref={ref} />
          {p.circles?.map((c) => <Circle key={c.id} center={c.center} radius={c.radiusM} strokeColor={PLACE_COLOR} strokeWeight={2} fillColor={PLACE_COLOR} fillOpacity={0.14} clickable={false} />)}
          {p.route?.length ? <Polyline path={p.route} strokeColor={ROUTE_COLOR} strokeWeight={6} clickable={false} /> : null}
          {p.markers?.map((m) => (
            <AdvancedMarker key={m.id} position={m.point} title={m.label} onClick={() => p.onMarkerPress?.(m.id)}><Pin marker={m} /></AdvancedMarker>
          ))}
        </Map>
      </APIProvider>
    </View>
  );
});
