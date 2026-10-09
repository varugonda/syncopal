import { BottomNav } from "@/components/BottomNav";
import { PullToRefresh } from "@/components/PullToRefresh";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-shell">
      <PullToRefresh>
        <main className="app-main app-main-nav">{children}</main>
      </PullToRefresh>
      <BottomNav />
    </div>
  );
}
