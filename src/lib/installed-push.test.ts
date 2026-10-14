import assert from "node:assert/strict";
import { installedPushView } from "./installed-push";

assert.deepEqual(installedPushView("pending", true), {
  enabled: false,
  needsReenable: false,
  checking: true,
});
assert.deepEqual(installedPushView("unavailable", true), {
  enabled: true,
  needsReenable: false,
  checking: false,
});
assert.deepEqual(installedPushView("subscribed", false), {
  enabled: true,
  needsReenable: false,
  checking: false,
});
assert.deepEqual(installedPushView("missing", true), {
  enabled: false,
  needsReenable: true,
  checking: false,
});
assert.deepEqual(installedPushView("missing", false), {
  enabled: false,
  needsReenable: false,
  checking: false,
});

console.log("installed-push: ok");
