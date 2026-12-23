/** Browsers offer copying only on localhost or https pages. */
export const copyText: ((text: string) => Promise<void>) | null = window.isSecureContext ? (text) => navigator.clipboard.writeText(text) : null;
