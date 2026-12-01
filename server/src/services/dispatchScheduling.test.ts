import { describe, expect, it } from "vitest";
import { findTechnicianScheduleConflict, getScheduleEnd } from "./dispatchScheduling.js";

const at = (hour: number, minute = 0) => new Date(`2026-12-02T${String(hour).padStart(2,"0")}:${String(minute).padStart(2,"0")}:00.000Z`);

describe("technician dispatch scheduling", () => {
  it("calculates a bounded scheduled end from duration", () => {
    expect(getScheduleEnd(at(9), 90).toISOString()).toBe("2026-12-02T10:30:00.000Z");
  });

  it("detects overlapping assignments for the same technician", () => {
    const conflict = findTechnicianScheduleConflict(
      { id: "new", assignedTo: "tech-1", scheduledFor: at(10), durationMinutes: 60 },
      [{ id: "existing", assignedTo: "tech-1", scheduledFor: at(10, 30), durationMinutes: 45 }]
    );
    expect(conflict?.id).toBe("existing");
  });

  it("allows adjacent windows and different technicians", () => {
    const existing = [
      { id: "adjacent", assignedTo: "tech-1", scheduledFor: at(9), durationMinutes: 60 },
      { id: "other-tech", assignedTo: "tech-2", scheduledFor: at(10), durationMinutes: 90 }
    ];
    expect(findTechnicianScheduleConflict(
      { id: "new", assignedTo: "tech-1", scheduledFor: at(10), durationMinutes: 60 }, existing
    )).toBeUndefined();
  });

  it("ignores the work order being rescheduled", () => {
    expect(findTechnicianScheduleConflict(
      { id: "same", assignedTo: "tech-1", scheduledFor: at(10), durationMinutes: 60 },
      [{ id: "same", assignedTo: "tech-1", scheduledFor: at(10), durationMinutes: 60 }]
    )).toBeUndefined();
  });
});
