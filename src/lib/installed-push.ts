export type LocalPush = "pending" | "subscribed" | "missing" | "unavailable";

/** What Profile should show for this home-screen install, not an older one. */
export function installedPushView(local: LocalPush, serverHasSubscription: boolean) {
  if (local === "pending") {
    return { enabled: false, needsReenable: false, checking: true };
  }
  if (local === "unavailable") {
    return { enabled: serverHasSubscription, needsReenable: false, checking: false };
  }
  if (local === "subscribed") {
    return { enabled: true, needsReenable: false, checking: false };
  }
  return {
    enabled: false,
    needsReenable: serverHasSubscription,
    checking: false,
  };
}
