import { ExpoConfig } from 'expo/config';

const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_KEY;
const iosMapsKey = process.env.GOOGLE_MAPS_IOS_KEY;
const easProjectId = process.env.EAS_PROJECT_ID;

const config: ExpoConfig = {
  name: 'SafeKid',
  slug: 'safekid',
  version: '2.0.0',
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.safekid.app',
    infoPlist: {
      NSLocationWhenInUseUsageDescription: 'SafeKid utilise votre position pour vous guider vers votre enfant.',
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: 'com.safekid.app',
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#2F5FB3' },
  },
  web: { favicon: './assets/favicon.png', bundler: 'metro' },
  plugins: [
    ['expo-location', { locationWhenInUsePermission: 'SafeKid utilise votre position pour vous guider vers votre enfant.' }],
    'expo-notifications',
    'expo-secure-store',
    ['react-native-maps', { androidGoogleMapsApiKey: androidMapsKey, iosGoogleMapsApiKey: iosMapsKey }],
  ],
  extra: { googleMapsIos: Boolean(iosMapsKey), ...(easProjectId ? { eas: { projectId: easProjectId } } : {}) },
};
export default config;
