import type { RemediationStatus } from "./slaRemediation.js";

export type RemediationDueState = "overdue" | "due_soon" | "on_track" | "closed";

const closedStatuses: RemediationStatus[] = ["verified", "rejected"];

export function classifyRemediationDueState(input: {
  status: RemediationStatus;
  dueAt: Date | string;
  now: Date;
}): RemediationDueState {
  if (closedStatuses.includes(input.status)) return "closed";
  const dueAt = new Date(input.dueAt);
  if (!Number.isFinite(dueAt.getTime())) throw new Error("Invalid remediation due date");
  if (dueAt.getTime() < input.now.getTime()) return "overdue";
  const sevenDays = 7 * 24 * 60 * 60 * 1000;
  if (dueAt.getTime() <= input.now.getTime() + sevenDays) return "due_soon";
  return "on_track";
}
