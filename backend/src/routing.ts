import { Context } from './context';
import { Point } from './geofence';
import { HttpError } from './http';

/** Google Routes API; the key never leaves the server. */
export async function computeRoute(ctx: Context, origin: Point, destination: Point, mode: 'walk' | 'drive') {
  const key = ctx.config.GOOGLE_MAPS_API_KEY;
  if (!key) throw new HttpError(503, 'route_unavailable', 'L’itinéraire n’est pas disponible dans l’application.');
  const waypoint = (p: Point) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
  const unavailable = () => new HttpError(502, 'route_unavailable', 'L’itinéraire n’a pas pu être calculé. Réessayez.');
  let response: Response;
  try {
    response = await ctx.fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': key,
        'X-Goog-FieldMask':
          'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters',
      },
      body: JSON.stringify({
        origin: waypoint(origin),
        destination: waypoint(destination),
        travelMode: mode === 'walk' ? 'WALK' : 'DRIVE',
        ...(mode === 'drive' ? { routingPreference: 'TRAFFIC_AWARE' } : {}),
        languageCode: 'fr',
        units: 'METRIC',
      }),
    });
  } catch {
    throw unavailable();
  }
  if (!response.ok) {
    console.error('Google Routes :', response.status);
    throw unavailable();
  }
  const route = ((await response.json()) as any).routes?.[0];
  if (!route) throw new HttpError(404, 'no_route', 'Aucun chemin trouvé jusqu’à cette position.');
  return {
    distanceM: route.distanceMeters ?? 0,
    durationS: parseInt(route.duration ?? '0', 10),
    polyline: route.polyline?.encodedPolyline ?? '',
    steps: (route.legs?.[0]?.steps ?? []).map((s: any) => ({
      text: s.navigationInstruction?.instructions ?? '',
      maneuver: s.navigationInstruction?.maneuver ?? '',
      distanceM: s.distanceMeters ?? 0,
    })),
  };
}
