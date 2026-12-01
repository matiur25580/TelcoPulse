import { describe, expect, it } from "vitest";
import { canTransitionProblem, hasResolutionEvidence } from "./problemManagement.js";
describe("problem management lifecycle", () => {
  it("enforces review, known-error, resolution and terminal closure", () => {
    expect(canTransitionProblem("open", "investigating")).toBe(true);
    expect(canTransitionProblem("investigating", "known_error")).toBe(true);
    expect(canTransitionProblem("known_error", "resolved")).toBe(true);
    expect(canTransitionProblem("resolved", "investigating")).toBe(true);
    expect(canTransitionProblem("open", "resolved")).toBe(false);
    expect(canTransitionProblem("closed", "investigating")).toBe(false);
  });
  it("requires documented root cause and a corrective action before resolution", () => {
    expect(hasResolutionEvidence({ rootCauseSummary: "Optical module overheated", correctiveActions: ["Replace module"] })).toBe(true);
    expect(hasResolutionEvidence({ rootCauseSummary: "unknown", correctiveActions: [] })).toBe(false);
  });
});
