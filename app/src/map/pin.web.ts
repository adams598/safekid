import { ALERT_COLOR, MapMarker, OLD_COLOR } from './types';

export function pinElement(m: MapMarker): HTMLElement {
  const el = document.createElement('div');
  const size = m.look === 'me' ? 22 : 44;
  el.textContent = m.look === 'me' ? '' : m.look === 'alert' ? `${m.letter}!` : m.letter;
  el.style.cssText = `box-sizing:border-box;width:${size}px;height:${size}px;border-radius:50%;display:flex;align-items:center;justify-content:center;
    color:#fff;font:700 18px system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.35);cursor:pointer;background:${m.look === 'old' ? OLD_COLOR : m.color};
    border:${m.look === 'alert' ? `5px solid ${ALERT_COLOR}` : `3px ${m.look === 'old' ? 'dashed' : 'solid'} #fff`}`;
  return el;
}
