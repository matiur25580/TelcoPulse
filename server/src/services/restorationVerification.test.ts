import { describe, expect, it } from "vitest";
import { canReviewRestoration, getRestorationReviewStatus, hasCompleteRestorationCoverage } from "./restorationVerification.js";

describe("restoration verification policy", () => {
  it("requires every active service impact to have an approved review", () => {
    expect(hasCompleteRestorationCoverage(["a", "b"], ["a"])).toBe(false);
    expect(hasCompleteRestorationCoverage(["a", "b"], ["a", "b", "c"])).toBe(true);
  });

  it("allows closure when there are no active service impacts", () => {
    expect(hasCompleteRestorationCoverage([], [])).toBe(true);
  });

  it("requires a reviewer distinct from the proposer", () => {
    expect(canReviewRestoration("operator-1", "operator-1")).toBe(false);
    expect(canReviewRestoration("operator-1", "reviewer-2")).toBe(true);
  });

  it("maps decisions to controlled lifecycle states", () => {
    expect(getRestorationReviewStatus("approve")).toBe("approved");
    expect(getRestorationReviewStatus("reject")).toBe("rejected");
    expect(getRestorationReviewStatus("request_rework")).toBe("rework_required");
  });
});
