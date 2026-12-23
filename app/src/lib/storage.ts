import * as SecureStore from 'expo-secure-store';

export const saveSecret = (key: string, value: string) => SecureStore.setItemAsync(key, value);
export const readSecret = (key: string) => SecureStore.getItemAsync(key);
export const clearSecret = (key: string) => SecureStore.deleteItemAsync(key);
