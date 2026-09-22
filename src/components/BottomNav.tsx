"use client";

import Link from "next/link";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  Home,
  Users,
  GitCompareArrows,
  UserRound,
} from "lucide-react";

const items = [
  { href: "/home", label: "Home", icon: Home },
  { href: "/schedule", label: "Schedule", icon: CalendarDays },
  { href: "/friends", label: "Friends", icon: Users },
  { href: "/compare", label: "Compare", icon: GitCompareArrows },
  { href: "/profile", label: "Profile", icon: UserRound },
];

/** Keep fixed bottom UI flush with the *visible* viewport while chrome is showing. */
function useVisualViewportBottom() {
  useEffect(() => {
    const root = document.documentElement;

    const sync = () => {
      const vv = window.visualViewport;
      if (!vv) {
        root.style.setProperty("--vv-bottom", "0px");
        return;
      }
      const bottom = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      root.style.setProperty("--vv-bottom", `${bottom}px`);
    };

    sync();
    window.visualViewport?.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      window.visualViewport?.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      root.style.removeProperty("--vv-bottom");
    };
  }, []);
}

export function BottomNav() {
  const pathname = usePathname();
  useVisualViewportBottom();

  return (
    <nav className="bottom-nav" aria-label="Main">
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            prefetch
            className={`nav-item ${active ? "active" : ""}`}
          >
            <Icon size={20} strokeWidth={active ? 2.4 : 2} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
