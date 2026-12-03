import {describe,it,expect} from "vitest";
import {classifyRemediationDueState} from "./slaRemediationOversight.js";

describe("SLA remediation oversight due-state classification",()=>{
 const now=new Date("2026-12-03T06:00:00.000Z");
 it("classifies open remediation past its persisted due date as overdue",()=>{
  expect(classifyRemediationDueState({status:"in_progress",dueAt:"2026-12-02T06:00:00.000Z",now})).toBe("overdue");
 });
 it("classifies open remediation due within seven days as due soon",()=>{
  expect(classifyRemediationDueState({status:"submitted_for_verification",dueAt:"2026-12-10T06:00:00.000Z",now})).toBe("due_soon");
 });
 it("classifies later open work as on track",()=>{
  expect(classifyRemediationDueState({status:"approved",dueAt:"2026-12-11T06:00:00.000Z",now})).toBe("on_track");
 });
 it("excludes terminal states from overdue regardless of due date",()=>{
  expect(classifyRemediationDueState({status:"verified",dueAt:"2026-12-01T06:00:00.000Z",now})).toBe("closed");
  expect(classifyRemediationDueState({status:"rejected",dueAt:"2026-12-01T06:00:00.000Z",now})).toBe("closed");
 });
 it("rejects invalid persisted dates instead of silently classifying them",()=>{
  expect(()=>classifyRemediationDueState({status:"in_progress",dueAt:"invalid",now})).toThrow("Invalid remediation due date");
 });
});
