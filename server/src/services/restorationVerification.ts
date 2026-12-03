export type RestorationDecision = "approve" | "reject" | "request_rework";

export function hasCompleteRestorationCoverage(
  activeServiceImpactIds: readonly string[],
  approvedServiceImpactIds: readonly string[]
): boolean {
  if (activeServiceImpactIds.length === 0) return true;
  const approved = new Set(approvedServiceImpactIds);
  return activeServiceImpactIds.every((id) => approved.has(id));
}

export function canReviewRestoration(proposedBy: string, reviewerId: string): boolean {
  return proposedBy !== reviewerId;
}

export function getRestorationReviewStatus(decision: RestorationDecision): "approved" | "rejected" | "rework_required" {
  if (decision === "approve") return "approved";
  if (decision === "reject") return "rejected";
  return "rework_required";
}
