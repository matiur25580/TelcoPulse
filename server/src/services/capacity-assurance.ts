export function evaluateCapacityUtilization(capacityMbps:number,observedMbps:number){
 if(!Number.isFinite(capacityMbps)||capacityMbps<=0)throw new Error("Link capacity must be positive");
 if(!Number.isFinite(observedMbps)||observedMbps<0)throw new Error("Observed throughput must be non-negative");
 const utilizationPercent=Math.round(observedMbps/capacityMbps*1000)/10;
 const band=utilizationPercent>95?"critical" as const:utilizationPercent>85?"high" as const:utilizationPercent>70?"elevated" as const:"normal" as const;
 return {capacityMbps,observedMbps,utilizationPercent,band,headroomMbps:Math.max(0,Math.round((capacityMbps-observedMbps)*10)/10)};
}
export type VerificationCheck={key:string;result:"pass"|"fail"|"not_applicable";evidenceReference?:string};
export function validateChangeVerification(checks:VerificationCheck[],result:"passed"|"partial"|"failed"){
 if(!checks.length)throw new Error("At least one verification control is required");
 if(new Set(checks.map(c=>c.key)).size!==checks.length)throw new Error("Verification control keys must be unique");
 if(checks.some(c=>!c.key.trim()))throw new Error("Verification control keys are required");
 if(checks.some(c=>c.result==="fail"&&!c.evidenceReference?.trim()))throw new Error("Failed controls require an evidence reference");
 const failures=checks.filter(c=>c.result==="fail").length,passes=checks.filter(c=>c.result==="pass").length;
 if(result==="passed"&&failures>0)throw new Error("A passed verification cannot contain failed controls");
 if(result==="failed"&&failures===0)throw new Error("A failed verification requires at least one failed control");
 if(result==="partial"&&(failures===0||passes===0))throw new Error("A partial verification requires both passed and failed controls");
 return {passed:passes,failed:failures,notApplicable:checks.length-passes-failures};
}
