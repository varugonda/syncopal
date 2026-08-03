import { Serwist, NetworkFirst, CacheFirst } from "serwist";
import type { PrecacheEntry } from "serwist";

declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      matcher: ({ request }) => request.destination === "document",
      handler: new NetworkFirst({
        cacheName: "pages",
        networkTimeoutSeconds: 5,
      }),
    },
    {
      matcher: ({ request }) =>
        request.destination === "style" ||
        request.destination === "script" ||
        request.destination === "worker",
      handler: new CacheFirst({ cacheName: "assets" }),
    },
    {
      matcher: ({ url }) => url.pathname.startsWith("/icons/"),
      handler: new CacheFirst({ cacheName: "icons" }),
    },
  ],
});

serwist.addEventListeners();

self.addEventListener("push", (event: PushEvent) => {
  const data = event.data?.json() as
    | { title?: string; body?: string; url?: string }
    | undefined;
  const title = data?.title ?? "Shift Happens";
  const options: NotificationOptions = {
    body: data?.body ?? "You have an update",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url: data?.url ?? "/home" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event: NotificationEvent) => {
  event.notification.close();
  const url = (event.notification.data as { url?: string } | undefined)?.url ?? "/home";
  event.waitUntil(self.clients.openWindow(url));
});
