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

export const useScrollbarWidth = () => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const content = ref.current;
    if (!content) return;

    const root = document.documentElement;
    const sync = () => {
      if (!content.isConnected) return;
      const scroller = findScrollParent(content);
      if (scroller.offsetWidth === 0) return;
      root.style.setProperty(
        '--sbw',
        `${scroller.offsetWidth - scroller.clientWidth}px`,
      );
    };

    const ro = new ResizeObserver(sync);
    ro.observe(findScrollParent(content));
    ro.observe(content);
    sync();

    return () => {
      ro.disconnect();
      root.style.removeProperty('--sbw');
    };
  }, []);

  return ref;
};
