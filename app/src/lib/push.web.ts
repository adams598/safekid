export type PushState = 'ready' | 'refused' | 'unavailable';
export const enablePush = async (): Promise<PushState> => 'unavailable';
export const onPushOpened = (_open: (alertId: string) => void) => () => undefined;
