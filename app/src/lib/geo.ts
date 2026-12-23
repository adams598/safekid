import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { Point } from '../api/types';

export { metersBetween } from './distance';

/** Browsers give a position only to https pages and to the computer running the server. */
export const canLocate = Platform.OS !== 'web' || window.isSecureContext;

export async function myPosition(): Promise<Point | null> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return null;
    const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { lat: p.coords.latitude, lng: p.coords.longitude };
  } catch {
    return null;
  }
}
export async function searchAddress(text: string): Promise<Point | null> {
  const [r] = await Location.geocodeAsync(text);
  return r ? { lat: r.latitude, lng: r.longitude } : null;
}
export async function addressOf(p: Point): Promise<string | null> {
  try {
    const [r] = await Location.reverseGeocodeAsync({ latitude: p.lat, longitude: p.lng });
    if (!r) return null;
    const street = [r.streetNumber, r.street].filter(Boolean).join(' ');
    return [street || r.name || r.district, r.city].filter(Boolean).join(', ') || null;
  } catch {
    return null;
  }
}
