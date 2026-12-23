import * as Haptics from 'expo-haptics';

export const attention = () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
