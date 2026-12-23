import React, { forwardRef } from 'react';
import { GoogleWebMap } from './google.web';
import { LeafletMap } from './leaflet.web';
import { MapHandle, MapProps } from './types';

const key = process.env.EXPO_PUBLIC_GOOGLE_MAPS_WEB_KEY;

export const SafeMap = forwardRef<MapHandle, MapProps>(function SafeMap(props, ref) {
  return key ? <GoogleWebMap ref={ref} apiKey={key} {...props} /> : <LeafletMap ref={ref} {...props} />;
});
