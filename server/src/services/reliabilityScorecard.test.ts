import { describe, expect, it } from "vitest";
import { buildReliabilityScorecard } from "./reliabilityScorecard.js";

describe("buildReliabilityScorecard", () => {
  const now = new Date("2026-12-10T12:00:00.000Z");
  it("calculates incident, impact, problem and change measures deterministically", () => {
    const result = buildReliabilityScorecard({
      evaluatedAt: now,
      incidents: [
        { severity: "P1", status: "resolved", createdAt: new Date("2026-12-10T10:00:00Z"), acknowledgedAt: new Date("2026-12-10T10:10:00Z"), resolvedAt: new Date("2026-12-10T11:00:00Z") },
        { severity: "P3", status: "investigating", createdAt: new Date("2026-12-10T11:00:00Z") }
      ],
      impacts: [{ affectedSubscribers: 100, impactStartedAt: new Date("2026-12-10T10:00:00Z"), restoredAt: new Date("2026-12-10T11:00:00Z") }],
      problems: [{ status: "investigating" }, { status: "closed" }],
      changes: [{ status: "completed" }, { status: "scheduled" }]
    });
    expect(result.incidents).toEqual({ total: 2, open: 1, resolved: 1, critical: 1, meanAcknowledgeMinutes: 10, meanResolutionMinutes: 60 });
    expect(result.serviceImpact).toEqual({ records: 1, active: 0, downtimeMinutes: 60, subscriberMinutes: 6000 });
    expect(result.problems).toEqual({ total: 2, unresolved: 1, closed: 1 });
    expect(result.changes).toEqual({ total: 2, completed: 1 });
    expect(result.evaluatedAt).toBe(now.toISOString());
  });

  it("uses evaluation time for active impacts and reports null averages when no timestamps exist", () => {
    const result = buildReliabilityScorecard({
      evaluatedAt: now,
      incidents: [{ severity: "P4", status: "open", createdAt: new Date("2026-12-10T11:00:00Z") }],
      impacts: [{ affectedSubscribers: 25, impactStartedAt: new Date("2026-12-10T11:30:00Z") }],
      problems: [],
      changes: []
    });
    expect(result.incidents.meanAcknowledgeMinutes).toBeNull();
    expect(result.incidents.meanResolutionMinutes).toBeNull();
    expect(result.serviceImpact).toEqual({ records: 1, active: 1, downtimeMinutes: 30, subscriberMinutes: 750 });
  });

  it("never returns negative elapsed time for inconsistent historical timestamps", () => {
    const result = buildReliabilityScorecard({
      evaluatedAt: now,
      incidents: [{ severity: "P2", status: "resolved", createdAt: now, resolvedAt: new Date(now.getTime() - 60_000) }],
      impacts: [{ affectedSubscribers: 5, impactStartedAt: new Date(now.getTime() + 60_000) }],
      problems: [],
      changes: []
    });
    expect(result.incidents.meanResolutionMinutes).toBe(0);
    expect(result.serviceImpact.downtimeMinutes).toBe(0);
  });
});
