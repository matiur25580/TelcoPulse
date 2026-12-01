import {describe,it,expect} from "vitest";
import {evaluateCapacityUtilization,validateChangeVerification} from "./capacity-assurance.js";
describe("capacity utilization",()=>{
 it("classifies utilization with explicit thresholds and headroom",()=>{
  expect(evaluateCapacityUtilization(1000,920)).toMatchObject({utilizationPercent:92,band:"high",headroomMbps:80});
  expect(evaluateCapacityUtilization(1000,600).band).toBe("normal");
 });
 it("rejects impossible capacity measurements",()=>{
  expect(()=>evaluateCapacityUtilization(0,20)).toThrow();
  expect(()=>evaluateCapacityUtilization(100,-1)).toThrow();
 });
});
describe("change verification",()=>{
 it("requires evidence for failed checks and validates outcome consistency",()=>{
  expect(validateChangeVerification([{key:"routing",result:"pass"},{key:"service",result:"fail",evidenceReference:"evidence://1"}],"partial")).toMatchObject({passed:1,failed:1});
  expect(()=>validateChangeVerification([{key:"service",result:"fail"}],"failed")).toThrow();
  expect(()=>validateChangeVerification([{key:"service",result:"fail",evidenceReference:"evidence://1"}],"passed")).toThrow();
  expect(()=>validateChangeVerification([{key:"service",result:"pass"}],"failed")).toThrow();
 });
});
