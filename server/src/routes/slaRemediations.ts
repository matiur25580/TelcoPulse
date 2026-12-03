import {Router} from "express";
import {Types} from "mongoose";
import {z} from "zod";
import {SlaRemediation} from "../models/SlaRemediation.js";
import {SlaRemediationEvent} from "../models/SlaRemediationEvent.js";
import {Incident} from "../models/Incident.js";
import {ServiceImpact} from "../models/ServiceImpact.js";
import {WorkOrder} from "../models/WorkOrder.js";
import {User} from "../models/User.js";
import {recordAudit} from "../services/audit.js";
import {canTransitionRemediation,canDecideRemediation,hasRemediationSubmission,type RemediationStatus} from "../services/slaRemediation.js";
import {authenticate,allowRoles} from "../middleware/authenticate.js";
import {asyncHandler} from "../utils/asyncHandler.js";
import {createReference} from "../utils/identifiers.js";
export const slaRemediationsRouter=Router();slaRemediationsRouter.use(authenticate);
async function appendEvent(input:{organizationId:string;remediationId:Types.ObjectId;remediationNumber:string;action:"created"|"approved"|"rejected"|"started"|"submitted_for_verification"|"verified"|"rework_required";fromStatus:string|null;toStatus:string;actorId:string;note?:string;sequence:number}){
 await SlaRemediationEvent.create({...input,occurredAt:new Date()});
}
const createSchema=z.object({
 incidentId:z.string().refine(Types.ObjectId.isValid),serviceImpactId:z.string().refine(Types.ObjectId.isValid).optional(),workOrderId:z.string().refine(Types.ObjectId.isValid).optional(),
 title:z.string().trim().min(4).max(180),rationale:z.string().trim().min(10).max(2000),rootCauseSummary:z.string().trim().min(10).max(3000),
 correctiveActions:z.array(z.string().trim().min(5).max(500)).min(1).max(15),ownerId:z.string().refine(Types.ObjectId.isValid),dueAt:z.coerce.date(),priority:z.enum(["low","normal","high","urgent"]).default("normal")
});
slaRemediationsRouter.get("/oversight",asyncHandler(async(request,response)=>{
 const now=new Date();const dueSoonUntil=new Date(now.getTime()+7*24*60*60*1000);const org=request.auth!.organizationId;
 const [summary,overdue]=await Promise.all([
  SlaRemediation.aggregate([
   {$match:{organizationId:new Types.ObjectId(org)}},
   {$group:{_id:null,total:{$sum:1},proposed:{$sum:{$cond:[{$eq:["$status","proposed"]},1,0]}},active:{$sum:{$cond:[{$in:["$status",["approved","in_progress","rework_required"]]},1,0]}},awaitingVerification:{$sum:{$cond:[{$eq:["$status","submitted_for_verification"]},1,0]}},verified:{$sum:{$cond:[{$eq:["$status","verified"]},1,0]}},rejected:{$sum:{$cond:[{$eq:["$status","rejected"]},1,0]}},overdue:{$sum:{$cond:[{$and:[{$not:[{$in:["$status",["verified","rejected"]]}]},{$lt:["$dueAt",now]}]},1,0]}},dueSoon:{$sum:{$cond:[{$and:[{$not:[{$in:["$status",["verified","rejected"]]}]},{$gte:["$dueAt",now]},{$lte:["$dueAt",dueSoonUntil]}]},1,0]}}}}
  ]),
  SlaRemediation.find({organizationId:org,status:{$nin:["verified","rejected"]},dueAt:{$lt:now}}).sort({dueAt:1}).limit(50).select("remediationNumber title status priority dueAt incidentId ownerId").populate("incidentId","incidentNumber title").populate("ownerId","name").lean()
 ]);
 response.json({asOf:now.toISOString(),dueSoonWindowDays:7,summary:summary[0]??{total:0,proposed:0,active:0,awaitingVerification:0,verified:0,rejected:0,overdue:0,dueSoon:0},overdue:overdue.map(item=>({...item,overdueDays:Math.floor((now.getTime()-new Date(item.dueAt).getTime())/86400000)})),overdueListLimit:50});
}));
slaRemediationsRouter.get("/",asyncHandler(async(request,response)=>{
 const parsed=z.object({status:z.enum(["proposed","approved","rejected","in_progress","submitted_for_verification","verified","rework_required"]).optional(),incidentId:z.string().refine(Types.ObjectId.isValid).optional(),page:z.coerce.number().int().min(1).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(20)}).safeParse(request.query);
 if(!parsed.success){response.status(400).json({error:{code:"VALIDATION_ERROR",message:"Remediation filters are invalid"}});return;}
 const filter:Record<string,unknown>={organizationId:request.auth!.organizationId};if(parsed.data.status)filter.status=parsed.data.status;if(parsed.data.incidentId)filter.incidentId=parsed.data.incidentId;
 const [items,total]=await Promise.all([SlaRemediation.find(filter).sort({dueAt:1,createdAt:-1}).skip((parsed.data.page-1)*parsed.data.pageSize).limit(parsed.data.pageSize).populate("incidentId","incidentNumber title severity status").populate("ownerId","name email").populate("requestedBy","name").lean(),SlaRemediation.countDocuments(filter)]);
 response.json({items,pagination:{page:parsed.data.page,pageSize:parsed.data.pageSize,total,pages:Math.ceil(total/parsed.data.pageSize)}});
}));
slaRemediationsRouter.get("/:id/events",asyncHandler(async(request,response)=>{
 if(!Types.ObjectId.isValid(String(request.params.id))){response.status(400).json({error:{code:"INVALID_ID",message:"Remediation id is invalid"}});return;}
 const item=await SlaRemediation.findOne({_id:request.params.id,organizationId:request.auth!.organizationId}).select("_id");if(!item){response.status(404).json({error:{code:"REMEDIATION_NOT_FOUND",message:"Remediation record not found"}});return;}
 const events=await SlaRemediationEvent.find({organizationId:request.auth!.organizationId,remediationId:item._id}).sort({sequence:1}).populate("actorId","name").lean();response.json({events});
}));
slaRemediationsRouter.post("/",allowRoles("owner","admin","operator"),asyncHandler(async(request,response)=>{
 const parsed=createSchema.safeParse(request.body);if(!parsed.success){response.status(400).json({error:{code:"VALIDATION_ERROR",details:parsed.error.flatten()}});return;}
 const org=request.auth!.organizationId;const data=parsed.data;
 if(data.dueAt<=new Date()){response.status(400).json({error:{code:"INVALID_DUE_DATE",message:"Remediation due date must be in the future"}});return;}
 const [incident,owner,impact,workOrder]=await Promise.all([
 Incident.findOne({_id:data.incidentId,organizationId:org}).select("_id").lean(),
 User.findOne({_id:data.ownerId,organizationId:org,active:true}).select("_id").lean(),
 data.serviceImpactId?ServiceImpact.findOne({_id:data.serviceImpactId,incidentId:data.incidentId,organizationId:org}).select("_id").lean():Promise.resolve(null),
 data.workOrderId?WorkOrder.findOne({_id:data.workOrderId,incidentId:data.incidentId,organizationId:org}).select("_id").lean():Promise.resolve(null)
 ]);
 if(!incident||!owner||(data.serviceImpactId&&!impact)||(data.workOrderId&&!workOrder)){response.status(400).json({error:{code:"INVALID_REFERENCE_SCOPE",message:"Incident, owner and optional linked service impact/work order must be active and belong to this organization and incident"}});return;}
 const item=await SlaRemediation.create({...data,remediationNumber:createReference("SRA"),organizationId:org,requestedBy:request.auth!.userId,status:"proposed",eventSequence:1});
 await appendEvent({organizationId:org,remediationId:item._id,remediationNumber:item.remediationNumber,action:"created",fromStatus:null,toStatus:"proposed",actorId:request.auth!.userId,note:"Remediation proposed",sequence:1});
 await recordAudit({organizationId:org,actorId:request.auth!.userId,action:"sla_remediation.created",entityType:"SlaRemediation",entityId:item._id,metadata:{remediationNumber:item.remediationNumber,incidentId:item.incidentId.toString(),ownerId:item.ownerId.toString()}});
 response.status(201).json({item});
}));
slaRemediationsRouter.patch("/:id/decision",allowRoles("owner","admin"),asyncHandler(async(request,response)=>{
 if(!Types.ObjectId.isValid(String(request.params.id))){response.status(400).json({error:{code:"INVALID_ID",message:"Remediation id is invalid"}});return;}
 const parsed=z.object({decision:z.enum(["approved","rejected"]),note:z.string().trim().min(10).max(1000)}).safeParse(request.body);if(!parsed.success){response.status(400).json({error:{code:"VALIDATION_ERROR",details:parsed.error.flatten()}});return;}
 const item=await SlaRemediation.findOne({_id:request.params.id,organizationId:request.auth!.organizationId});if(!item){response.status(404).json({error:{code:"REMEDIATION_NOT_FOUND",message:"Remediation record not found"}});return;}
 if(!canDecideRemediation({status:item.status as RemediationStatus,requestedBy:item.requestedBy.toString(),actorId:request.auth!.userId})){response.status(409).json({error:{code:"DECISION_NOT_ALLOWED",message:"Only an independent reviewer may decide a proposed remediation"}});return;}
 const previous=item.status;if(!canTransitionRemediation(previous as RemediationStatus,parsed.data.decision)){response.status(409).json({error:{code:"INVALID_TRANSITION",message:"Decision transition is not permitted"}});return;}
 const updated=await SlaRemediation.findOneAndUpdate({_id:item._id,organizationId:request.auth!.organizationId,status:"proposed",requestedBy:{$ne:request.auth!.userId}},{$set:{status:parsed.data.decision,decisionBy:new Types.ObjectId(request.auth!.userId),decisionAt:new Date(),decisionNote:parsed.data.note},$inc:{eventSequence:1}},{new:true,runValidators:true});
 if(!updated){response.status(409).json({error:{code:"CONCURRENT_UPDATE",message:"Remediation changed before the decision could be recorded"}});return;}
 await appendEvent({organizationId:item.organizationId.toString(),remediationId:item._id,remediationNumber:item.remediationNumber,action:parsed.data.decision,fromStatus:previous,toStatus:updated.status,actorId:request.auth!.userId,note:parsed.data.note,sequence:updated.eventSequence});
 await recordAudit({organizationId:item.organizationId.toString(),actorId:request.auth!.userId,action:"sla_remediation.decision_recorded",entityType:"SlaRemediation",entityId:item._id,metadata:{status:updated.status}});
 response.json({item:updated});
}));
slaRemediationsRouter.patch("/:id/progress",allowRoles("owner","admin","operator"),asyncHandler(async(request,response)=>{
 if(!Types.ObjectId.isValid(String(request.params.id))){response.status(400).json({error:{code:"INVALID_ID",message:"Remediation id is invalid"}});return;}
 const parsed=z.object({status:z.enum(["in_progress","submitted_for_verification"]),completionSummary:z.string().trim().max(3000).optional(),evidenceReferences:z.array(z.string().trim().min(8).max(500)).max(10).optional()}).safeParse(request.body);if(!parsed.success){response.status(400).json({error:{code:"VALIDATION_ERROR",details:parsed.error.flatten()}});return;}
 const item=await SlaRemediation.findOne({_id:request.params.id,organizationId:request.auth!.organizationId});if(!item){response.status(404).json({error:{code:"REMEDIATION_NOT_FOUND",message:"Remediation record not found"}});return;}
 const actor=request.auth!.userId;if(!["owner","admin"].includes(request.auth!.role)&&item.ownerId.toString()!==actor){response.status(403).json({error:{code:"FORBIDDEN",message:"Only the assigned owner or an administrator may update progress"}});return;}
 const next=parsed.data.status as RemediationStatus;if(!canTransitionRemediation(item.status as RemediationStatus,next)){response.status(409).json({error:{code:"INVALID_TRANSITION",message:"Progress transition is not permitted"}});return;}
 if(next==="submitted_for_verification"&&!hasRemediationSubmission({summary:parsed.data.completionSummary??"",evidenceReferences:parsed.data.evidenceReferences??[]})){response.status(400).json({error:{code:"SUBMISSION_EVIDENCE_REQUIRED",message:"Provide a completion summary and at least one secure evidence reference before review"}});return;}
 const previous=item.status;const update:Record<string,unknown>={status:next};if(next==="submitted_for_verification"){update.completionSummary=parsed.data.completionSummary!;update.evidenceReferences=parsed.data.evidenceReferences!;update.submittedAt=new Date();}
 const updated=await SlaRemediation.findOneAndUpdate({_id:item._id,organizationId:request.auth!.organizationId,status:previous,...(["owner","admin"].includes(request.auth!.role)?{}:{ownerId:actor})},{$set:update,$inc:{eventSequence:1}},{new:true,runValidators:true});
 if(!updated){response.status(409).json({error:{code:"CONCURRENT_UPDATE",message:"Remediation changed before progress could be recorded"}});return;}
 await appendEvent({organizationId:item.organizationId.toString(),remediationId:item._id,remediationNumber:item.remediationNumber,action:next==="in_progress"?"started":"submitted_for_verification",fromStatus:previous,toStatus:next,actorId:actor,note:next==="submitted_for_verification"?updated.completionSummary:"Work started",sequence:updated.eventSequence});
 await recordAudit({organizationId:item.organizationId.toString(),actorId:actor,action:"sla_remediation.progress_updated",entityType:"SlaRemediation",entityId:item._id,metadata:{status:next}});
 response.json({item:updated});
}));
slaRemediationsRouter.patch("/:id/verification",allowRoles("owner","admin"),asyncHandler(async(request,response)=>{
 if(!Types.ObjectId.isValid(String(request.params.id))){response.status(400).json({error:{code:"INVALID_ID",message:"Remediation id is invalid"}});return;}
 const parsed=z.object({decision:z.enum(["verified","rework_required"]),note:z.string().trim().min(20).max(1000)}).safeParse(request.body);if(!parsed.success){response.status(400).json({error:{code:"VALIDATION_ERROR",details:parsed.error.flatten()}});return;}
 const item=await SlaRemediation.findOne({_id:request.params.id,organizationId:request.auth!.organizationId});if(!item){response.status(404).json({error:{code:"REMEDIATION_NOT_FOUND",message:"Remediation record not found"}});return;}
 if(item.status!=="submitted_for_verification"){response.status(409).json({error:{code:"VERIFICATION_NOT_READY",message:"Only submitted remediation can be verified"}});return;}
 if(item.requestedBy.toString()===request.auth!.userId||item.ownerId.toString()===request.auth!.userId){response.status(403).json({error:{code:"SEPARATION_OF_DUTIES",message:"Requester and assigned owner cannot verify their own remediation"}});return;}
 const previous=item.status;const updated=await SlaRemediation.findOneAndUpdate({_id:item._id,organizationId:request.auth!.organizationId,status:"submitted_for_verification",requestedBy:{$ne:request.auth!.userId},ownerId:{$ne:request.auth!.userId}},{$set:{status:parsed.data.decision,verifiedBy:new Types.ObjectId(request.auth!.userId),verifiedAt:new Date(),verificationNote:parsed.data.note},$inc:{eventSequence:1}},{new:true,runValidators:true});
 if(!updated){response.status(409).json({error:{code:"CONCURRENT_UPDATE",message:"Remediation changed before verification could be recorded"}});return;}
 await appendEvent({organizationId:item.organizationId.toString(),remediationId:item._id,remediationNumber:item.remediationNumber,action:parsed.data.decision,fromStatus:previous,toStatus:updated.status,actorId:request.auth!.userId,note:parsed.data.note,sequence:updated.eventSequence});
 await recordAudit({organizationId:item.organizationId.toString(),actorId:request.auth!.userId,action:"sla_remediation.verified",entityType:"SlaRemediation",entityId:item._id,metadata:{status:item.status}});
 response.json({item:updated});
}));
