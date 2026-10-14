/** Account that receives product feedback. Override with FEEDBACK_EMAIL. */
export const DEVELOPER_EMAIL = (
  process.env.FEEDBACK_EMAIL?.trim() || "vamshimithra@gmail.com"
).toLowerCase();
