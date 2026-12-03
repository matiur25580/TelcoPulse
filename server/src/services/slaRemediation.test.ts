import {describe,it,expect} from "vitest";
import {canTransitionRemediation,canDecideRemediation,hasRemediationSubmission,classifyRemediationDueDate} from "./slaRemediation.js";
describe("SLA remediation governance",()=>{
 it("allows only the defined review and execution transitions",()=>{expect(canTransitionRemediation("proposed","approved")).toBe(true);expect(canTransitionRemediation("proposed","in_progress")).toBe(false);expect(canTransitionRemediation("submitted_for_verification","verified")).toBe(true);expect(canTransitionRemediation("verified","in_progress")).toBe(false);expect(canTransitionRemediation("rework_required","in_progress")).toBe(true);});
 it("prevents requesters from approving their own remediation",()=>{expect(canDecideRemediation({status:"proposed",requestedBy:"u1",actorId:"u2"})).toBe(true);expect(canDecideRemediation({status:"proposed",requestedBy:"u1",actorId:"u1"})).toBe(false);expect(canDecideRemediation({status:"approved",requestedBy:"u1",actorId:"u2"})).toBe(false);});
 it("requires a meaningful completion summary and secure evidence reference before verification",()=>{expect(hasRemediationSubmission({summary:"Replaced the failed optical module and validated service recovery.",evidenceReferences:["vault://telcopulse/evidence/change-1"]})).toBe(true);expect(hasRemediationSubmission({summary:"Done",evidenceReferences:[]})).toBe(false);expect(hasRemediationSubmission({summary:"Completed corrective work and validated affected service recovery.",evidenceReferences:["http://unsafe.example/evidence"]})).toBe(false);});
});


describe("SLA remediation due-date oversight",()=>{
 const now=new Date("2026-12-03T12:00:00.000Z");
 it("classifies overdue and due-soon work from persisted due dates",()=>{
  expect(classifyRemediationDueDate({status:"in_progress",dueAt:"2026-12-02T12:00:00.000Z",now})).toBe("overdue");
  expect(classifyRemediationDueDate({status:"approved",dueAt:"2026-12-10T12:00:00.000Z",now})).toBe("due_soon");
  expect(classifyRemediationDueDate({status:"approved",dueAt:"2026-12-11T12:00:00.000Z",now})).toBe("on_track");
 });
 it("does not flag terminal records as overdue even when their due date passed",()=>{
  expect(classifyRemediationDueDate({status:"verified",dueAt:"2026-11-01T00:00:00.000Z",now})).toBe("terminal");
  expect(classifyRemediationDueDate({status:"rejected",dueAt:"2026-11-01T00:00:00.000Z",now})).toBe("terminal");
 });
});
