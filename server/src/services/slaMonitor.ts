export type SlaState = "on_track" | "at_risk" | "breached" | "met";

export interface SlaEvaluation {
  state: SlaState;
  dueAt: Date;
  remainingMinutes: number;
  breachedMinutes: number;
}

export function evaluateSla(input: {
  dueAt: Date;
  completedAt?: Date | null;
  now?: Date;
  warningWindowMinutes: number;
}): SlaEvaluation {
  const now = input.now ?? new Date();
  const effectiveAt = input.completedAt ?? now;
  const deltaMinutes = Math.ceil((input.dueAt.getTime() - effectiveAt.getTime()) / 60_000);
  if (input.completedAt) {
    return {
      state: deltaMinutes >= 0 ? "met" : "breached",
      dueAt: input.dueAt,
      remainingMinutes: Math.max(0, deltaMinutes),
      breachedMinutes: Math.max(0, -deltaMinutes)
    };
  }
  if (deltaMinutes < 0) {
    return { state: "breached", dueAt: input.dueAt, remainingMinutes: 0, breachedMinutes: -deltaMinutes };
  }
  return {
    state: deltaMinutes <= input.warningWindowMinutes ? "at_risk" : "on_track",
    dueAt: input.dueAt,
    remainingMinutes: deltaMinutes,
    breachedMinutes: 0
  };
}

export function evaluateIncidentSla(input: {
  responseDueAt: Date;
  resolutionDueAt: Date;
  acknowledgedAt?: Date | null;
  resolvedAt?: Date | null;
  status: string;
  now?: Date;
  warningWindowMinutes?: number;
}) {
  const warningWindowMinutes = input.warningWindowMinutes ?? 30;
  const response = evaluateSla({
    dueAt: input.responseDueAt,
    completedAt: input.acknowledgedAt,
    now: input.now,
    warningWindowMinutes
  });
  const resolution = evaluateSla({
    dueAt: input.resolutionDueAt,
    completedAt: input.resolvedAt,
    now: input.now,
    warningWindowMinutes
  });
  return {
    response,
    resolution,
    overall: response.state === "breached" || resolution.state === "breached"
      ? "breached"
      : response.state === "at_risk" || resolution.state === "at_risk"
        ? "at_risk"
        : input.status === "resolved" || input.status === "closed"
          ? "met"
          : "on_track"
  } as const;
}
