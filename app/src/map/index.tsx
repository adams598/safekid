import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { Platform, Text, View } from 'react-native';
import Constants from 'expo-constants';
import MapView, { Circle, Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { Point } from '../api/types';
import { ALERT_COLOR, MapHandle, MapProps, OLD_COLOR, PLACE_COLOR, ROUTE_COLOR } from './types';

const at = (p: Point) => ({ latitude: p.lat, longitude: p.lng });
const span = (zoom: number) => 360 / 2 ** zoom;
const google = Platform.OS === 'android' || Constants.expoConfig?.extra?.googleMapsIos === true;

export const SafeMap = forwardRef<MapHandle, MapProps>(function SafeMap(p, ref) {
  const map = useRef<MapView>(null);
  useImperativeHandle(ref, () => ({
    focus: (c, zoom = 16) => map.current?.animateToRegion({ ...at(c), latitudeDelta: span(zoom), longitudeDelta: span(zoom) }, 400),
    follow: (from, to) => void map.current?.getMapBoundaries().then(({ northEast: ne, southWest: sw }) => {
      const sees = (q: Point) => q.lat < ne.latitude && q.lat > sw.latitude && q.lng < ne.longitude && q.lng > sw.longitude;
      if (sees(from) && !sees(to)) map.current?.animateCamera({ center: at(to) }, { duration: 400 });
    }),
    fit: (points) => map.current?.fitToCoordinates(points.map(at), { edgePadding: { top: 90, right: 60, bottom: 60, left: 60 }, animated: true }),
  }));
  const zoom = p.zoom ?? 15;
  return (
    <MapView ref={map} style={p.style} provider={google ? PROVIDER_GOOGLE : undefined} toolbarEnabled={false} showsPointsOfInterests
      initialRegion={{ ...at(p.center), latitudeDelta: span(zoom), longitudeDelta: span(zoom) }}
      onPress={(e) => {
        const { latitude, longitude } = e.nativeEvent.coordinate;
        p.onPress?.({ lat: latitude, lng: longitude });
      }}>
      {p.circles?.map((c) => (
        <Circle key={c.id} center={at(c.center)} radius={c.radiusM} strokeColor={PLACE_COLOR} strokeWidth={2} fillColor="rgba(31,107,71,0.14)" />
      ))}
      {p.markers?.map((m) => m.accuracyM && m.accuracyM > 40 ? (
        <Circle key={`acc-${m.id}`} center={at(m.point)} radius={m.accuracyM} strokeWidth={1} strokeColor={m.color} fillColor="rgba(95,104,117,0.12)" />
      ) : null)}
      {p.route?.length ? <Polyline coordinates={p.route.map(at)} strokeColor={ROUTE_COLOR} strokeWidth={6} /> : null}
      {p.markers?.map((m) => (
        <Marker key={`${m.id}-${m.look}`} coordinate={at(m.point)} title={m.label} anchor={{ x: 0.5, y: 0.5 }} onPress={() => p.onMarkerPress?.(m.id)}>
          <Pin look={m.look} color={m.color} letter={m.letter} />
        </Marker>
      ))}
    </MapView>
  );
});

function Pin({ look, color, letter }: { look: string; color: string; letter: string }) {
  const size = look === 'me' ? 22 : 44;
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', borderWidth: look === 'alert' ? 5 : 3,
      backgroundColor: look === 'old' ? OLD_COLOR : color, borderColor: look === 'alert' ? ALERT_COLOR : '#FFFFFF', borderStyle: look === 'old' ? 'dashed' : 'solid',
    }}>
      {look === 'me' ? null : <Text allowFontScaling={false} style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 18 }}>{look === 'alert' ? `${letter}!` : letter}</Text>}
    </View>
  );
}
