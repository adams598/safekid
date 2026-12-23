import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import { api } from '../api/client';

export type PushState = 'ready' | 'refused' | 'unavailable';

/** Expo Go cannot receive remote notifications: they need an installed build. */
const supported = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
const load = () => require('expo-notifications') as typeof import('expo-notifications');

export async function enablePush(): Promise<PushState> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!supported || !projectId) return 'unavailable';
  const N = load();
  try {
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync('sos', { name: 'SOS', importance: N.AndroidImportance.MAX, vibrationPattern: [0, 500, 250, 500, 250, 500] });
      await N.setNotificationChannelAsync('alertes', { name: 'Alertes', importance: N.AndroidImportance.HIGH });
    }
    const { granted } = await N.requestPermissionsAsync();
    if (!granted) return 'refused';
    const { data } = await N.getExpoPushTokenAsync({ projectId });
    await api('PUT', '/me/push-token', { token: data });
    return 'ready';
  } catch {
    return 'unavailable';
  }
}
export function onPushOpened(open: (alertId: string) => void): () => void {
  if (!supported) return () => undefined;
  const N = load();
  const handle = (r: import('expo-notifications').NotificationResponse | null) => {
    const id = r?.notification.request.content.data?.alertId;
    if (typeof id === 'string') open(id);
  };
  void N.getLastNotificationResponseAsync().then(handle);
  const sub = N.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}
