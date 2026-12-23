export const saveSecret = async (key: string, value: string) => window.localStorage.setItem(key, value);
export const readSecret = async (key: string) => window.localStorage.getItem(key);
export const clearSecret = async (key: string) => window.localStorage.removeItem(key);
