import {Schema,model} from "mongoose";
const eventSchema=new Schema({
 organizationId:{type:Schema.Types.ObjectId,ref:"Organization",required:true,immutable:true},
 remediationId:{type:Schema.Types.ObjectId,ref:"SlaRemediation",required:true,immutable:true},
 remediationNumber:{type:String,required:true,immutable:true},
 sequence:{type:Number,required:true,min:1,immutable:true},
 action:{type:String,enum:["created","approved","rejected","started","submitted_for_verification","verified","rework_required"],required:true,immutable:true},
 fromStatus:{type:String,default:null,immutable:true},
 toStatus:{type:String,required:true,immutable:true},
 actorId:{type:Schema.Types.ObjectId,ref:"User",required:true,immutable:true},
 note:{type:String,trim:true,default:"",maxlength:1000,immutable:true},
 occurredAt:{type:Date,required:true,immutable:true}
},{timestamps:false});
eventSchema.index({organizationId:1,remediationId:1,sequence:1},{unique:true});
eventSchema.index({organizationId:1,occurredAt:-1});
export const SlaRemediationEvent=model("SlaRemediationEvent",eventSchema);
