export const copyText: ((text: string) => Promise<void>) | null = (text) => navigator.clipboard.writeText(text);
