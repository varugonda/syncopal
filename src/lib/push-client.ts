export function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

export function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

export function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

async function registration() {
  if (typeof window === "undefined") return null;
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const existing = await navigator.serviceWorker.getRegistration();
  if (!existing) return null;
  if (existing.active) return existing;
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
  ]);
}

export async function readInstalledPush() {
  const reg = await registration();
  if (!reg) return { state: "unavailable" as const, subscription: null };
  const subscription = await reg.pushManager.getSubscription();
  return {
    state: subscription ? ("subscribed" as const) : ("missing" as const),
    subscription,
  };
}

export async function subscribeThisInstall(options?: { fresh?: boolean }) {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    throw new Error("Push not supported in this browser");
  }
  if (isIos() && !isStandalone()) {
    throw new Error(
      "Open Syncopals from your home screen icon, then enable notifications there.",
    );
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Notifications blocked");
  }
  const reg = await navigator.serviceWorker.ready;
  const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!vapid) throw new Error("VAPID public key not configured");
  if (options?.fresh) {
    const current = await reg.pushManager.getSubscription();
    if (current) await current.unsubscribe();
  }
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapid),
  });
  return sub.toJSON();
}

/** Save this install's subscription when permission was already granted. */
export async function ensureInstalledSubscription() {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    return null;
  }
  const reg = await registration();
  if (!reg) return null;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const vapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapid) return null;
    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid),
      });
    } catch {
      return null;
    }
  }
  return sub.toJSON();
}
