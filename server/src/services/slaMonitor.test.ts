import { describe, expect, it } from "vitest";
import { evaluateIncidentSla, evaluateSla } from "./slaMonitor.js";

const now = new Date("2026-12-01T10:00:00.000Z");

describe("SLA monitoring", () => {
  it("marks an open target as on track outside the warning window", () => {
    expect(evaluateSla({ dueAt: new Date("2026-12-01T12:00:00.000Z"), now, warningWindowMinutes: 30 }).state).toBe("on_track");
  });

  it("marks an approaching target at risk", () => {
    expect(evaluateSla({ dueAt: new Date("2026-12-01T10:20:00.000Z"), now, warningWindowMinutes: 30 }).state).toBe("at_risk");
  });

  it("marks an overdue target breached and reports elapsed minutes", () => {
    const result = evaluateSla({ dueAt: new Date("2026-12-01T09:45:00.000Z"), now, warningWindowMinutes: 30 });
    expect(result.state).toBe("breached");
    expect(result.breachedMinutes).toBe(15);
  });

  it("uses acknowledgement and resolution timestamps for completed targets", () => {
    const result = evaluateIncidentSla({
      responseDueAt: new Date("2026-12-01T10:15:00.000Z"),
      resolutionDueAt: new Date("2026-12-01T11:00:00.000Z"),
      acknowledgedAt: new Date("2026-12-01T10:05:00.000Z"),
      resolvedAt: new Date("2026-12-01T10:55:00.000Z"),
      status: "resolved",
      now
    });
    expect(result.response.state).toBe("met");
    expect(result.resolution.state).toBe("met");
    expect(result.overall).toBe("met");
  });

  it("keeps a completed incident breached when its deadline was missed", () => {
    const result = evaluateIncidentSla({
      responseDueAt: new Date("2026-12-01T09:00:00.000Z"),
      resolutionDueAt: new Date("2026-12-01T11:00:00.000Z"),
      acknowledgedAt: new Date("2026-12-01T09:10:00.000Z"),
      status: "investigating",
      now
    });
    expect(result.response.state).toBe("breached");
    expect(result.overall).toBe("breached");
  });
});
