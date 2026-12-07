import { Schema, model, models } from 'mongoose';
import { AREA_KEYS } from '@/lib/progress/rules';

const rating = { type: Number, min: 1, max: 5, default: null };
const assessment = new Schema({
  daysHeld: { type: Number, default: null, min: 0, max: 31 },
  daysAttended: { type: Number, default: null, min: 0, max: 31 },
  homeworkAssigned: { type: Number, default: null, min: 0, max: 200 },
  homeworkCompleted: { type: Number, default: null, min: 0, max: 200 },
  interruptsClass: { type: Boolean, default: null },
  behaviorEvidence: { type: String, default: '', maxlength: 500 },
  priorTargetStatus: { type: String, enum: ['achieved', 'partly', 'not_yet'], default: null },
  priorTargetNote: { type: String, default: '', maxlength: 500 },
  ratings: new Schema(Object.fromEntries(AREA_KEYS.map(key => [key, rating])), { _id: false }),
  strengths: { type: String, default: '', maxlength: 500 },
  improvements: { type: String, default: '', maxlength: 500 },
  targets: { type: String, default: '', maxlength: 500 },
  support: { type: String, default: '', maxlength: 500 },
  familyNote: { type: String, default: '', maxlength: 500 },
  writingFeedback: { type: String, default: '', maxlength: 500 },
  focusFeedback: { type: String, default: '', maxlength: 500 },
}, { _id: false });
/** A published copy is independent of the editable draft. Revisions survive activity-log retention. */
const snapshot = new Schema({
  assessment: { type: assessment, required: true },
  exams: [{ id: String, name: { bn: String, en: String }, percentage: { type: Number, default: null }, absent: Boolean,
    sourceRevision: Number, sourceUpdatedAt: String, examUpdatedAt: String }],
  className: { bn: String, en: String },
  priorTarget: { type: String, default: '', maxlength: 500 },
  observations: [{ id: String, day: String, kind: String, note: { type: String, maxlength: 500 } }],
  asOf: { type: String, required: true },
  index: { value: { type: Number, default: null }, coverage: Number,
    components: { type: Map, of: Number, default: {} },
    weights: { type: Map, of: Number, default: {} } },
  by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  at: { type: Date, required: true },
  reason: { type: String, default: '', maxlength: 500 },
}, { _id: false });
const schema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'CenterStudent', required: true },
  classGroup: { type: Schema.Types.ObjectId, ref: 'CenterClassGroup', required: true },
  month: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
  revision: { type: Number, default: 0, min: 0 },
  draft: { type: assessment, required: true },
  draftBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  draftDirty: { type: Boolean, default: true },
  published: { type: snapshot, default: null },
  history: { type: [snapshot], default: [] },
}, { timestamps: true });
schema.index({ student: 1, month: 1 }, { unique: true });
schema.index({ classGroup: 1, month: 1 });
export const CenterProgress = models.CenterProgress || model('CenterProgress', schema);

/** Dated observations are private until deliberately included in a published monthly snapshot. */
const observationSchema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'CenterStudent', required: true },
  classGroup: { type: Schema.Types.ObjectId, ref: 'CenterClassGroup', required: true },
  day: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/ },
  kind: { type: String, required: true, enum: ['homework', 'focus', 'behavior', 'writing', 'positive', 'other'] },
  visibility: { type: String, required: true, enum: ['family', 'staff'] },
  note: { type: String, required: true, trim: true, maxlength: 500 },
  revision: { type: Number, default: 1, min: 1 },
  recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
observationSchema.index({ student: 1, day: -1 });
observationSchema.index({ classGroup: 1, day: -1 });
export const CenterProgressObservation = models.CenterProgressObservation || model('CenterProgressObservation', observationSchema);

/** Guardian-meeting evidence; previous edits remain available to operators after log retention. */
const meetingVersion = new Schema({
  day:String,mode:String,internalSummary:String,studentAction:String,teacherAction:String,
  guardianAction:String,nextReview:String,shared:Boolean,revision:Number,acknowledgedAt:Date,at:Date,
}, {_id:false});
const meetingSchema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'CenterStudent', required: true },
  month: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
  day: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  mode: { type: String, required: true, enum: ['in_person', 'phone', 'online'] },
  internalSummary: { type: String, default: '', maxlength: 1000 },
  studentAction: { type: String, default: '', maxlength: 500 },
  teacherAction: { type: String, default: '', maxlength: 500 },
  guardianAction: { type: String, default: '', maxlength: 500 },
  nextReview: { type: String, default: '' },
  shared: { type: Boolean, default: false },
  acknowledgedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  acknowledgedAt: Date,
  revision: { type: Number, default: 1, min: 1 },
  history: { type: [meetingVersion], default: [] },
  recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });
meetingSchema.index({ student: 1, day: -1 });
export const CenterProgressMeeting = models.CenterProgressMeeting || model('CenterProgressMeeting', meetingSchema);
