export const remediationStatuses=["proposed","approved","rejected","in_progress","submitted_for_verification","verified","rework_required"] as const;
export type RemediationStatus=typeof remediationStatuses[number];
export function canTransitionRemediation(from:RemediationStatus,to:RemediationStatus):boolean{
 const transitions:Record<RemediationStatus,RemediationStatus[]>={proposed:["approved","rejected"],approved:["in_progress"],rejected:[],in_progress:["submitted_for_verification"],submitted_for_verification:["verified","rework_required"],verified:[],rework_required:["in_progress"]};
 return transitions[from].includes(to);
}
export function canDecideRemediation(input:{status:RemediationStatus;requestedBy:string;actorId:string}):boolean{return input.status==="proposed"&&input.requestedBy!==input.actorId;}
export function hasRemediationSubmission(input:{summary:string;evidenceReferences:string[]}):boolean{return input.summary.trim().length>=20&&input.evidenceReferences.length>0&&input.evidenceReferences.every(value=>/^(vault:\/\/[A-Za-z0-9._/-]{3,240}|https:\/\/[A-Za-z0-9.-]+(?::\d+)?(?:\/[^\s]*)?)$/.test(value)&&!value.includes(".."));}

export type RemediationOversightStatus="overdue"|"due_soon"|"on_track"|"terminal";
export function classifyRemediationDueDate(input:{status:RemediationStatus;dueAt:Date|string;now:Date;dueSoonDays?:number}):RemediationOversightStatus{
 if(input.status==="verified"||input.status==="rejected")return "terminal";
 const dueAt=new Date(input.dueAt).getTime();const now=input.now.getTime();
 if(dueAt<now)return "overdue";
 const windowDays=input.dueSoonDays??7;
 if(dueAt<=now+windowDays*86400000)return "due_soon";
 return "on_track";
}
