import { useEffect, useRef } from 'react';

const findScrollParent = (el: HTMLElement): HTMLElement => {
  let p = el.parentElement;
  while (p) {
    const oy = getComputedStyle(p).overflowY;
    if (oy === 'auto' || oy === 'scroll') return p;
    p = p.parentElement;
  }
  return el;
};

export const useFindScrollbarWidth = () => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const content = ref.current;
    if (!content) return;

    const scroller = findScrollParent(content);
    const root = document.documentElement;
    const sync = () =>
      root.style.setProperty(
        '--sbw',
        `${scroller.offsetWidth - scroller.clientWidth}px`,
      );

    const ro = new ResizeObserver(sync);
    ro.observe(scroller);
    ro.observe(content);
    sync();

    return () => {
      ro.disconnect();
      root.style.removeProperty('--sbw');
    };
  }, []);

  return ref;
};
