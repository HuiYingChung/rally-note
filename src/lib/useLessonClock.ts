'use client';
import { useEffect, useState } from 'react';
import { now } from './clock';

export function useLessonClock() {
  const [at, setAt] = useState(now);
  useEffect(() => {
    const refresh = () => setAt(now());
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      refresh();
      timer = setTimeout(tick, 60000 - (Date.now() % 60000));
    }
    timer = setTimeout(tick, 60000 - (Date.now() % 60000));
    window.addEventListener('focus', refresh);
    return () => { clearTimeout(timer); window.removeEventListener('focus', refresh); };
  }, []);
  return at;
}
