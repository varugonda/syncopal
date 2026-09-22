"use client";

import { useEffect } from "react";

/**
 * Keeps layout height and fixed bottom UI aligned to the *visible* viewport.
 * Mobile browsers (esp. iOS Safari) resize chrome on scroll; without this,
 * `bottom: 0` can sit on the larger layout viewport and leave a dead strip.
 */
export function VisualViewportLock() {
  useEffect(() => {
    const root = document.documentElement;

    const sync = () => {
      const vv = window.visualViewport;
      const height = vv?.height ?? window.innerHeight;
      const offsetTop = vv?.offsetTop ?? 0;
      const bottomInset = Math.max(0, window.innerHeight - height - offsetTop);
      root.style.setProperty("--app-height", `${height}px`);
      root.style.setProperty("--vv-bottom", `${bottomInset}px`);
    };

    sync();
    window.visualViewport?.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      window.visualViewport?.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, []);

  return null;
}
