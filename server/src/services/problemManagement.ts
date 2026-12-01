export type ProblemStatus = "open" | "investigating" | "known_error" | "resolved" | "closed";
const transitions: Record<ProblemStatus, ProblemStatus[]> = {
  open: ["investigating", "closed"],
  investigating: ["known_error", "resolved", "closed"],
  known_error: ["investigating", "resolved", "closed"],
  resolved: ["investigating", "closed"],
  closed: []
};
export function canTransitionProblem(from: ProblemStatus, to: ProblemStatus): boolean {
  return transitions[from]?.includes(to) ?? false;
}
export function hasResolutionEvidence(input: { rootCauseSummary: string; correctiveActions: string[] }): boolean {
  return input.rootCauseSummary.trim().length >= 10 && input.correctiveActions.some(action => action.trim().length >= 5);
}
