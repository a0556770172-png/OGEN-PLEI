// קדימות בתור הבדיקה: העלאה פרטית של מפתח (או שותף) במסלול PRO MAX.
export function hasReviewPriority(app: { source?: string | null; developer?: unknown; partner?: unknown }): boolean {
  if (app.source === "public_suggestion") return false;
  const isMax = (p: unknown) => !!(p as { is_pro_max?: boolean } | null | undefined)?.is_pro_max;
  return isMax(app.developer) || isMax(app.partner);
}
