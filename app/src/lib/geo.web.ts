import { Point } from '../api/types';

export { metersBetween } from './distance';

export function myPosition(): Promise<Point | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  });
}
/** Runs only when the person presses "Chercher". */
export async function searchAddress(text: string): Promise<Point | null> {
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=fr&q=${encodeURIComponent(text)}`);
  if (!res.ok) throw new Error('search');
  const [r] = (await res.json()) as { lat: string; lon: string }[];
  return r ? { lat: Number(r.lat), lng: Number(r.lon) } : null;
}
export async function addressOf(_p: Point): Promise<string | null> {
  return null;
}
