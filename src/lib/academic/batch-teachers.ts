import type {Types} from 'mongoose';

/** New batches use `teachers`; older batches have only `teacher`. An explicit empty
 * teachers array must never grant access via the legacy primary teacher. */
export function batchTeacherIds(batch:{teacher:Types.ObjectId;teachers?:Types.ObjectId[]}):Types.ObjectId[]{
  return batch.teachers === undefined ? [batch.teacher] : batch.teachers;
}

/** Mongo matches an id in an array directly. Restrict the legacy branch to old rows,
 * otherwise a removed primary teacher could retain access to a newly edited batch. */
export function assignedBatchFilter(id:string){
  return {$or:[{teachers:id},{teachers:{$exists:false},teacher:id}]};
}
