import { useSyncExternalStore } from 'react';

let selected: string | null = null;
const listeners = new Set<() => void>();
export function selectChild(id: string | null) {
  selected = id;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** The child shown on the map, shared by the sidebar and the map page. */
export const useSelectedChild = () => useSyncExternalStore(subscribe, () => selected, () => selected);
