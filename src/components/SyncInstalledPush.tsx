"use client";

import { useEffect } from "react";
import { savePushSubscriptionAction } from "@/lib/actions";
import { ensureInstalledSubscription } from "@/lib/push-client";

/** Keep the account pointed at this home-screen install, not a previous one. */
export function SyncInstalledPush() {
  useEffect(() => {
    void (async () => {
      const subscription = await ensureInstalledSubscription();
      if (!subscription) return;
      await savePushSubscriptionAction(subscription);
    })();
  }, []);

  return null;
}
