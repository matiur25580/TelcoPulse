import {Router} from "express";
import {Types} from "mongoose";
import {SlaRemediation} from "../models/SlaRemediation.js";
import {authenticate} from "../middleware/authenticate.js";
import {asyncHandler} from "../utils/asyncHandler.js";

export const slaRemediationOversightRouter=Router();
slaRemediationOversightRouter.use(authenticate);

const terminalStatuses=["verified","rejected"];
const openFilter=(organizationId:string)=>({organizationId,status:{$nin:terminalStatuses}});

slaRemediationOversightRouter.get("/",asyncHandler(async(request,response)=>{
 const organizationId=request.auth!.organizationId;
 const now=new Date();
 const dueSoonCutoff=new Date(now.getTime()+7*24*60*60*1000);
 const [summary,overdueItems]=await Promise.all([
  SlaRemediation.aggregate([
   {$match:{organizationId:new Types.ObjectId(organizationId)}},
   {$group:{
    _id:null,
    total:{$sum:1},
    proposed:{$sum:{$cond:[{$eq:["$status","proposed"]},1,0]}},
    activeExecution:{$sum:{$cond:[{$in:["$status",["approved","in_progress","rework_required"]]},1,0]}},
    awaitingVerification:{$sum:{$cond:[{$eq:["$status","submitted_for_verification"]},1,0]}},
    verified:{$sum:{$cond:[{$eq:["$status","verified"]},1,0]}},
    rejected:{$sum:{$cond:[{$eq:["$status","rejected"]},1,0]}},
    overdue:{$sum:{$cond:[{$and:[{$not:[{$in:["$status",terminalStatuses]}]},{$lt:["$dueAt",now]}]},1,0]}},
    dueSoon:{$sum:{$cond:[{$and:[{$not:[{$in:["$status",terminalStatuses]}]},{$gte:["$dueAt",now]},{$lte:["$dueAt",dueSoonCutoff]}]},1,0]}}
   }},
   {$project:{_id:0,total:1,proposed:1,activeExecution:1,awaitingVerification:1,verified:1,rejected:1,overdue:1,dueSoon:1}}
  ]),
  SlaRemediation.find({...openFilter(organizationId),dueAt:{$lt:now}})
   .sort({dueAt:1}).limit(50)
   .select("remediationNumber title status priority dueAt incidentId ownerId")
   .populate("incidentId","incidentNumber title")
   .populate("ownerId","name")
   .lean()
 ]);
 response.json({
  asOf:now.toISOString(),
  window:{dueSoonDays:7},
  summary:summary[0]??{total:0,proposed:0,activeExecution:0,awaitingVerification:0,verified:0,rejected:0,overdue:0,dueSoon:0},
  overdueItems:overdueItems.map(item=>({...item,overdueDays:Math.floor((now.getTime()-new Date(item.dueAt).getTime())/86400000)}))
 });
}));
