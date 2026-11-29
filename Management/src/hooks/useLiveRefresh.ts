import { createContext, useContext, useEffect, useRef } from 'react';
import { subscribeApiCache } from '@/services/apiCache';

export const PageActiveContext = createContext(true);

const DEBOUNCE_MS = 250;

function pathOf(key: string) {
  try {
    return new URL(key, window.location.origin).pathname;
  } catch {
    return key;
  }
}

export function useLiveRefresh(reload: () => void, paths: string[]) {
  const active = useContext(PageActiveContext);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  const activeRef = useRef(active);
  const pendingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pathsKey = paths.join('|');

  useEffect(() => {
    const watched = pathsKey.split('|').filter(Boolean);
    const unsubscribe = subscribeApiCache((key) => {
      const path = pathOf(key);
      if (!watched.some((watchedPath) => path.includes(watchedPath))) return;
      if (!activeRef.current) {
        pendingRef.current = true;
        return;
      }
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        reloadRef.current();
      }, DEBOUNCE_MS);
    });
    return () => {
      unsubscribe();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [pathsKey]);

  useEffect(() => {
    const wasActive = activeRef.current;
    activeRef.current = active;
    if (active && !wasActive) {
      pendingRef.current = false;
      reloadRef.current();
    }
  }, [active]);
}
