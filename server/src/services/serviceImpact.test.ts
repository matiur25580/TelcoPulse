import { describe, expect, it } from "vitest";
import { calculateImpactMetrics } from "./serviceImpact.js";
describe("service impact metrics", () => {
  it("calculates downtime and subscriber-minutes from recorded timestamps", () => {
    expect(calculateImpactMetrics({ affectedSubscribers: 1200, impactStartedAt: new Date("2026-12-01T10:00:00Z"), restoredAt: new Date("2026-12-01T11:30:00Z") })).toEqual({ downtimeMinutes: 90, subscriberMinutes: 108000, isActive: false });
  });
  it("uses evaluation time for an ongoing incident and clamps negative duration", () => {
    expect(calculateImpactMetrics({ affectedSubscribers: 5, impactStartedAt: new Date("2026-12-01T10:00:00Z"), now: new Date("2026-12-01T10:20:00Z") }).downtimeMinutes).toBe(20);
    expect(calculateImpactMetrics({ affectedSubscribers: 5, impactStartedAt: new Date("2026-12-02T10:00:00Z"), now: new Date("2026-12-01T10:00:00Z") }).downtimeMinutes).toBe(0);
  });
});
