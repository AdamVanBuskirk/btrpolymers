import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

export default function SalesScrollManager() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const previous = useRef<{ pathname: string; hash: string } | null>(null);
  const positions = useRef(new Map<string, number>());

  useLayoutEffect(() => {
    const prior = previous.current;
    previous.current = { pathname: location.pathname, hash: location.hash };
    const changed = !prior || prior.pathname !== location.pathname;
    const anchorChanged = !prior || prior.hash !== location.hash || changed;
    const saved = positions.current.get(location.key);
    let observer: MutationObserver | undefined;
    let timeout: number | undefined;
    const stop = () => { observer?.disconnect(); if (timeout !== undefined) window.clearTimeout(timeout); };
    const top = (y: number) => window.scrollTo({ top: y, behavior: 'auto' });
    if (location.hash && anchorChanged) {
      let id = location.hash.slice(1);
      try { id = decodeURIComponent(id); } catch { /* use raw fragment */ }
      const jump = () => {
        const target = document.getElementById(id);
        if (!target) return false;
        const header = document.querySelector('.sales-header');
        top(Math.max(0, target.getBoundingClientRect().top + window.scrollY - (header?.getBoundingClientRect().height || 0) - 12));
        stop();
        return true;
      };
      if (!jump()) {
        if (changed) top(0);
        observer = new MutationObserver(jump);
        observer.observe(document.body, { childList: true, subtree: true });
        timeout = window.setTimeout(stop, 10000);
      }
    } else if (changed || (anchorChanged && !location.hash)) {
      if (navigationType === 'POP' && saved !== undefined) {
        top(saved);
        if (window.scrollY < saved) {
          observer = new MutationObserver(() => { top(saved); if (window.scrollY >= saved) stop(); });
          observer.observe(document.body, { childList: true, subtree: true });
          timeout = window.setTimeout(stop, 10000);
        }
      } else top(0);
    }
    const cancel = () => stop();
    window.addEventListener('wheel', cancel, { passive: true });
    window.addEventListener('touchstart', cancel, { passive: true });
    const record = () => positions.current.set(location.key, window.scrollY);
    record();
    window.addEventListener('scroll', record, { passive: true });
    return () => {
      stop();
      window.removeEventListener('scroll', record);
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('touchstart', cancel);
    };
  }, [location.pathname, location.hash, location.key, navigationType]);

  useLayoutEffect(() => {
    const old = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = old; };
  }, []);
  return null;
}
