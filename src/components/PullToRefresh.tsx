"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";

export const PULL_REFRESH_EVENT = "syncopal:pull-refresh";

const THRESHOLD = 72;
const MAX_PULL = 110;

function canStartPull(target: EventTarget | null) {
  if (!(target instanceof Element)) return true;
  if (target.closest(".sheet, .sheet-backdrop, input, select, textarea, [data-no-pull-refresh]")) {
    return false;
  }
  return true;
}

function scrollTopFor(target: EventTarget | null) {
  if (target instanceof Element) {
    const scroller = target.closest(".ptr-content");
    if (scroller) return scroller.scrollTop;
  }
  return (
    document.querySelector(".ptr-content")?.scrollTop ??
    window.scrollY
  );
}

export function PullToRefresh({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const startY = useRef(0);
  const pulling = useRef(false);
  const refreshingRef = useRef(false);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const runRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    setPull(THRESHOLD);
    try {
      router.refresh();
      window.dispatchEvent(new Event(PULL_REFRESH_EVENT));
      // Give RSC refresh + listeners a beat to settle
      await new Promise((r) => setTimeout(r, 450));
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
      setPull(0);
    }
  }, [router]);

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      if (refreshing) return;
      if (scrollTopFor(e.target) > 1) return;
      if (!canStartPull(e.target)) return;
      startY.current = e.touches[0]?.clientY ?? 0;
      pulling.current = true;
    };

    const onMove = (e: TouchEvent) => {
      if (!pulling.current || refreshing) return;
      if (scrollTopFor(e.target) > 1) {
        pulling.current = false;
        setPull(0);
        return;
      }
      const y = e.touches[0]?.clientY ?? 0;
      const delta = y - startY.current;
      if (delta <= 0) {
        setPull(0);
        return;
      }
      // Resist after threshold so it doesn't feel rubber-bandy forever
      const resisted = Math.min(MAX_PULL, delta * 0.55);
      setPull(resisted);
      if (resisted > 8) {
        e.preventDefault();
      }
    };

    const onEnd = () => {
      if (!pulling.current) return;
      pulling.current = false;
      setPull((current) => {
        if (current >= THRESHOLD) {
          queueMicrotask(() => {
            void runRefresh();
          });
          return current;
        }
        return 0;
      });
    };

    const opts: AddEventListenerOptions = { passive: false };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, opts);
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [refreshing, runRefresh]);

  const progress = Math.min(1, pull / THRESHOLD);
  const visible = pull > 4 || refreshing;

  return (
    <div className="ptr-root">
      <div
        className="ptr-indicator"
        aria-hidden={!visible}
        style={{
          opacity: visible ? Math.max(progress, refreshing ? 1 : 0) : 0,
          transform: `translate(-50%, ${refreshing ? 0 : Math.max(0, pull - 36)}px)`,
        }}
      >
        <LoaderCircle
          size={22}
          className={refreshing || progress >= 1 ? "ptr-spin" : undefined}
          style={{
            transform: refreshing ? undefined : `rotate(${progress * 180}deg)`,
            color: "var(--teal)",
          }}
        />
        <span>{refreshing ? "Refreshing…" : progress >= 1 ? "Release" : "Pull to refresh"}</span>
      </div>
      <div
        className="ptr-content"
        style={{
          transform: pull > 0 || refreshing ? `translateY(${refreshing ? 48 : pull * 0.35}px)` : undefined,
          transition: pulling.current ? "none" : "transform 0.2s ease",
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Subscribe a client page to the shared pull-to-refresh event. */
export function usePullToRefresh(onRefresh: () => void | Promise<void>) {
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    const handler = () => {
      void onRefreshRef.current();
    };
    window.addEventListener(PULL_REFRESH_EVENT, handler);
    return () => window.removeEventListener(PULL_REFRESH_EVENT, handler);
  }, []);
}
