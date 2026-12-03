import { Schema,model } from "mongoose";
const remediationSchema=new Schema({
 organizationId:{type:Schema.Types.ObjectId,ref:"Organization",required:true,immutable:true},
 remediationNumber:{type:String,required:true,trim:true,uppercase:true},
 incidentId:{type:Schema.Types.ObjectId,ref:"Incident",required:true,immutable:true},
 serviceImpactId:{type:Schema.Types.ObjectId,ref:"ServiceImpact",default:null,immutable:true},
 workOrderId:{type:Schema.Types.ObjectId,ref:"WorkOrder",default:null,immutable:true},
 title:{type:String,required:true,trim:true,maxlength:180},
 rationale:{type:String,required:true,trim:true,maxlength:2000},
 rootCauseSummary:{type:String,required:true,trim:true,maxlength:3000},
 correctiveActions:{type:[{type:String,trim:true,maxlength:500}],required:true},
 ownerId:{type:Schema.Types.ObjectId,ref:"User",required:true},
 dueAt:{type:Date,required:true},
 priority:{type:String,enum:["low","normal","high","urgent"],default:"normal"},
 status:{type:String,enum:["proposed","approved","rejected","in_progress","submitted_for_verification","verified","rework_required"],default:"proposed"},
 eventSequence:{type:Number,default:0,min:0},
 requestedBy:{type:Schema.Types.ObjectId,ref:"User",required:true,immutable:true},
 decisionBy:{type:Schema.Types.ObjectId,ref:"User",default:null},
 decisionAt:{type:Date,default:null},
 decisionNote:{type:String,trim:true,default:"",maxlength:1000},
 completionSummary:{type:String,trim:true,default:"",maxlength:3000},
 evidenceReferences:{type:[{type:String,trim:true,maxlength:500}],default:[]},
 submittedAt:{type:Date,default:null},
 verifiedBy:{type:Schema.Types.ObjectId,ref:"User",default:null},
 verifiedAt:{type:Date,default:null},
 verificationNote:{type:String,trim:true,default:"",maxlength:1000}
},{timestamps:true});
remediationSchema.index({organizationId:1,remediationNumber:1},{unique:true});
remediationSchema.index({organizationId:1,status:1,dueAt:1});
remediationSchema.index({organizationId:1,incidentId:1,createdAt:-1});
export const SlaRemediation= model("SlaRemediation",remediationSchema);
