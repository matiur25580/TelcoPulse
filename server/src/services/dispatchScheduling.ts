export interface ScheduledWindow {
  id: string;
  assignedTo: string;
  scheduledFor: Date;
  scheduledEndAt?: Date | null;
  durationMinutes?: number | null;
}

export function getScheduleEnd(start: Date, durationMinutes = 60): Date {
  return new Date(start.getTime() + durationMinutes * 60_000);
}

export function findTechnicianScheduleConflict<T extends ScheduledWindow>(
  candidate: ScheduledWindow,
  existing: T[]
): T | undefined {
  if (!candidate.assignedTo) return undefined;
  const candidateEnd = candidate.scheduledEndAt ?? getScheduleEnd(candidate.scheduledFor, candidate.durationMinutes ?? 60);
  return existing.find((item) => {
    if (item.id === candidate.id || item.assignedTo !== candidate.assignedTo) return false;
    const itemEnd = item.scheduledEndAt ?? getScheduleEnd(item.scheduledFor, item.durationMinutes ?? 60);
    return candidate.scheduledFor.getTime() < itemEnd.getTime()
      && item.scheduledFor.getTime() < candidateEnd.getTime();
  });
}
