import { describe, expect, it } from "vitest";
import { canTransitionIncident, getSlaTargets } from "./incidentLifecycle.js";

describe("incident lifecycle", () => {
  it("allows only defined operational transitions", () => {
    expect(canTransitionIncident("open", "investigating")).toBe(true);
    expect(canTransitionIncident("investigating", "monitoring")).toBe(true);
    expect(canTransitionIncident("closed", "open")).toBe(false);
    expect(canTransitionIncident("open", "closed")).toBe(false);
  });

  it("assigns stricter SLA targets to higher severity incidents", () => {
    expect(getSlaTargets("P1")).toEqual({ responseMinutes: 15, resolutionMinutes: 240 });
    expect(getSlaTargets("P4").resolutionMinutes).toBeGreaterThan(getSlaTargets("P1").resolutionMinutes);
  });
});
