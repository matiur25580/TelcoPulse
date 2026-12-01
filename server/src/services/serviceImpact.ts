export function calculateImpactMetrics(input: {
  affectedSubscribers: number;
  impactStartedAt: Date;
  restoredAt?: Date | null;
  now?: Date;
}) {
  const end = input.restoredAt ?? input.now ?? new Date();
  const downtimeMinutes = Math.max(0, Math.floor((end.getTime() - input.impactStartedAt.getTime()) / 60_000));
  return { downtimeMinutes, subscriberMinutes: input.affectedSubscribers * downtimeMinutes, isActive: !input.restoredAt };
}
