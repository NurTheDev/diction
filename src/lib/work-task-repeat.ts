import 'server-only';
import {audit} from '@/lib/admin/helpers';
import {dhakaDay} from '@/lib/admin/today';
import {nextRepeatDay} from '@/lib/work-tasks';
import {CenterSettings} from '@/models/CenterRecords';
import {User} from '@/models/User';
import {WorkTask} from '@/models/WorkTask';

/** Somebody who can really do a task: an open login with a working role. */
export async function eligibleAssignee(id:unknown){
  const user=await User.findOne({_id:id,active:true,deletedAt:null,mustChangePassword:false,
    role:{$in:['teacher','staff','content_editor','exam_manager']}}).select('role').lean();
  if(!user)return false;
  const settings=await CenterSettings.findOne({}).select('disabledRoles').lean<{disabledRoles?:string[]}>();
  return !(settings?.disabledRoles||[]).includes(user.role);
}

/**
 * The night job's half of a repeating task: the next copy, once the last one was reported done and its next
 * day has come. Never two open copies, so a task nobody does stays one late task instead of piling up.
 * `repeatOf` is unique, so a job that runs twice still makes one copy.
 */
export async function repeatTasks(now=new Date()){
  const today=dhakaDay(now);let made=0,skipped=0;
  const due=await WorkTask.find({repeat:{$in:['daily','weekly','monthly']},status:{$in:['reported','verified']},archivedAt:{$exists:false},dueDay:{$lt:today}}).limit(500).lean();
  if(due.length)await WorkTask.init();
  for(const task of due){
    const day=nextRepeatDay(task.repeat!,task.dueDay,today,task.repeatDate);
    if(!day)continue;
    if(!await eligibleAssignee(task.assignee)){skipped++;continue}
    const copy=await WorkTask.create({title:task.title,instructions:task.instructions,kind:task.kind,priority:task.priority,requiresEvidence:task.requiresEvidence,
      steps:(task.steps||[]).map(step=>({label:step.label})),assignee:task.assignee,assignedBy:task.assignedBy,dueDay:day,
      repeat:task.repeat,repeatDate:task.repeatDate,repeatOf:task._id}).catch((error:{code?:number})=>{if(error.code!==11000)throw error;return null});
    // The new copy carries the repeat from here on; the old one stays as it was, without a new "changed" time.
    await WorkTask.updateOne({_id:task._id},{$set:{repeat:''}},{timestamps:false});
    if(copy){made++;await audit(String(task.assignedBy),'work-task.repeat',String(copy._id))}
  }
  return {made,skipped};
}
