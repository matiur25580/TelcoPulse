export type IncidentStatus = "open" | "investigating" | "monitoring" | "resolved" | "closed";

const allowedTransitions: Record<IncidentStatus, IncidentStatus[]> = {
  open: ["investigating", "resolved"],
  investigating: ["monitoring", "resolved"],
  monitoring: ["investigating", "resolved"],
  resolved: ["closed", "investigating"],
  closed: []
};

export function canTransitionIncident(from: IncidentStatus, to: IncidentStatus): boolean {
  return allowedTransitions[from].includes(to);
}

export function getSlaTargets(severity: "P1" | "P2" | "P3" | "P4"): { responseMinutes: number; resolutionMinutes: number } {
  const targets = {
    P1: { responseMinutes: 15, resolutionMinutes: 240 },
    P2: { responseMinutes: 30, resolutionMinutes: 480 },
    P3: { responseMinutes: 240, resolutionMinutes: 1440 },
    P4: { responseMinutes: 480, resolutionMinutes: 4320 }
  };
  return targets[severity];
}
