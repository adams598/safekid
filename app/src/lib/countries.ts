import { Point } from '../api/types';

export interface Country { code: string; name: string; dial: string; center: Point; keepsZero?: boolean; emergency?: string }

/** Emergency numbers are listed only where known; the others show no number rather than a wrong one. */
export const COUNTRIES: Country[] = [
  { code: 'CM', name: 'Cameroun', dial: '237', center: { lat: 3.848, lng: 11.5021 }, emergency: '117' },
  { code: 'FR', name: 'France', dial: '33', center: { lat: 48.8566, lng: 2.3522 }, emergency: '112' },
  { code: 'TD', name: 'Tchad', dial: '235', center: { lat: 12.1348, lng: 15.0557 } },
  { code: 'CF', name: 'République centrafricaine', dial: '236', center: { lat: 4.3947, lng: 18.5582 } },
  { code: 'GA', name: 'Gabon', dial: '241', center: { lat: 0.4162, lng: 9.4673 } },
  { code: 'CG', name: 'Congo (Brazzaville)', dial: '242', center: { lat: -4.2634, lng: 15.2429 }, keepsZero: true },
  { code: 'GQ', name: 'Guinée équatoriale', dial: '240', center: { lat: 3.7504, lng: 8.7371 } },
  { code: 'CD', name: 'Congo (RDC)', dial: '243', center: { lat: -4.4419, lng: 15.2663 } },
  { code: 'CI', name: 'Côte d’Ivoire', dial: '225', center: { lat: 5.36, lng: -4.0083 }, keepsZero: true },
  { code: 'SN', name: 'Sénégal', dial: '221', center: { lat: 14.7167, lng: -17.4677 } },
  { code: 'BE', name: 'Belgique', dial: '32', center: { lat: 50.8503, lng: 4.3517 }, emergency: '112' },
  { code: 'CH', name: 'Suisse', dial: '41', center: { lat: 46.2044, lng: 6.1432 }, emergency: '112' },
  { code: 'LU', name: 'Luxembourg', dial: '352', center: { lat: 49.6116, lng: 6.1319 }, emergency: '112' },
  { code: 'DE', name: 'Allemagne', dial: '49', center: { lat: 52.52, lng: 13.405 }, emergency: '112' },
  { code: 'ES', name: 'Espagne', dial: '34', center: { lat: 40.4168, lng: -3.7038 }, emergency: '112' },
  { code: 'IT', name: 'Italie', dial: '39', center: { lat: 41.9028, lng: 12.4964 }, keepsZero: true, emergency: '112' },
  { code: 'PT', name: 'Portugal', dial: '351', center: { lat: 38.7223, lng: -9.1393 }, emergency: '112' },
  { code: 'NL', name: 'Pays-Bas', dial: '31', center: { lat: 52.3676, lng: 4.9041 }, emergency: '112' },
  { code: 'GB', name: 'Royaume-Uni', dial: '44', center: { lat: 51.5072, lng: -0.1276 }, emergency: '112' },
  { code: 'MA', name: 'Maroc', dial: '212', center: { lat: 33.5731, lng: -7.5898 } },
  { code: 'TN', name: 'Tunisie', dial: '216', center: { lat: 36.8065, lng: 10.1815 } },
  { code: 'DZ', name: 'Algérie', dial: '213', center: { lat: 36.7538, lng: 3.0588 } },
];
export const countryOf = (code: string | undefined) => COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0]!;

export function internationalPhone(country: Country, typed: string): string {
  const t = typed.replace(/[\s().-]/g, '').replace(/^00/, '+');
  if (t.startsWith('+')) return t;
  if (t.startsWith(country.dial) && t.length > 9 + country.dial.length - 1) return `+${t}`;
  return `+${country.dial}${country.keepsZero ? t : t.replace(/^0/, '')}`;
}
