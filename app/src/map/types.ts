import { StyleProp, ViewStyle } from 'react-native';
import { Point } from '../api/types';

export interface MapMarker { id: string; point: Point; letter: string; label: string; color: string; look: 'normal' | 'old' | 'alert' | 'me' | 'place'; accuracyM?: number | null }
export interface MapCircle { id: string; center: Point; radiusM: number; name?: string }
export interface MapProps {
  center: Point;
  zoom?: number;
  markers?: MapMarker[];
  circles?: MapCircle[];
  route?: Point[];
  onPress?: (p: Point) => void;
  onMarkerPress?: (id: string) => void;
  /** Height hidden at the bottom by a panel; controls and credits stay above it. */
  inset?: number;
  style?: StyleProp<ViewStyle>;
}
/** `follow` moves the map only if `from` was visible, so it never fights someone exploring elsewhere. */
export interface MapHandle { focus: (p: Point, zoom?: number) => void; fit: (points: Point[]) => void; follow: (from: Point, to: Point) => void }
export const PLACE_COLOR = '#1F6B47';
export const ALERT_COLOR = '#B3362F';
export const ROUTE_COLOR = '#2F5FB3';
export const OLD_COLOR = '#5F6875';
