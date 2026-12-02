export interface ReliabilityIncidentInput {
  severity: string;
  status: string;
  createdAt: Date;
  acknowledgedAt?: Date | null;
  resolvedAt?: Date | null;
}
export interface ReliabilityImpactInput {
  affectedSubscribers: number;
  impactStartedAt: Date;
  restoredAt?: Date | null;
}
export interface ReliabilityProblemInput { status: string }
export interface ReliabilityChangeInput { status: string }

function elapsedMinutes(start: Date, end: Date): number {
  return Math.max(0, (end.getTime() - start.getTime()) / 60_000);
}

function average(values: number[]): number | null {
  return values.length ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10 : null;
}

export function buildReliabilityScorecard(input: {
  incidents: ReliabilityIncidentInput[];
  impacts: ReliabilityImpactInput[];
  problems: ReliabilityProblemInput[];
  changes: ReliabilityChangeInput[];
  evaluatedAt?: Date;
}) {
  const now = input.evaluatedAt ?? new Date();
  const acknowledged = input.incidents
    .filter(item => item.acknowledgedAt)
    .map(item => elapsedMinutes(item.createdAt, item.acknowledgedAt!));
  const resolved = input.incidents
    .filter(item => item.resolvedAt)
    .map(item => elapsedMinutes(item.createdAt, item.resolvedAt!));
  const impactMetrics = input.impacts.map(item => {
    const downtimeMinutes = elapsedMinutes(item.impactStartedAt, item.restoredAt ?? now);
    return { downtimeMinutes, subscriberMinutes: item.affectedSubscribers * downtimeMinutes, active: !item.restoredAt };
  });
  return {
    incidents: {
      total: input.incidents.length,
      open: input.incidents.filter(item => !["resolved", "closed"].includes(item.status)).length,
      resolved: input.incidents.filter(item => ["resolved", "closed"].includes(item.status)).length,
      critical: input.incidents.filter(item => ["P1", "P2"].includes(item.severity)).length,
      meanAcknowledgeMinutes: average(acknowledged),
      meanResolutionMinutes: average(resolved)
    },
    serviceImpact: {
      records: impactMetrics.length,
      active: impactMetrics.filter(item => item.active).length,
      downtimeMinutes: Math.round(impactMetrics.reduce((sum, item) => sum + item.downtimeMinutes, 0)),
      subscriberMinutes: Math.round(impactMetrics.reduce((sum, item) => sum + item.subscriberMinutes, 0))
    },
    problems: {
      total: input.problems.length,
      unresolved: input.problems.filter(item => !["resolved", "closed"].includes(item.status)).length,
      closed: input.problems.filter(item => item.status === "closed").length
    },
    changes: {
      total: input.changes.length,
      completed: input.changes.filter(item => item.status === "completed").length
    },
    evaluatedAt: now.toISOString()
  };
}
