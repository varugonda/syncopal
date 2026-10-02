/**
 * BETA — temporary config for beta-only features.
 * Delete `src/beta/` and all `// BETA:` call sites when graduating.
 */

/** Developer account that receives beta feedback push notifications. */
export const BETA_DEVELOPER_EMAIL = "vamshimithra@gmail.com";

export const BETA_FEATURES = {
  ocrMisreadReport: true,
} as const;
