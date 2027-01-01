import { Schema, Types, model, models } from "mongoose";
import { addRecycleFields } from "./recycle";
import { dropStale } from "./stale";
import { validExamScore } from "@/lib/exams/score";
/* Namespaced model names avoid collisions with the existing portal Student, Exam and FeePayment models.
   No existing data is migrated or deleted merely by defining these schemas. */
const month = {
  year: {
    type: Number,
    required: true,
    min: 1900,
    max: 2200,
    validate: Number.isSafeInteger,
  },
  month: {
    type: Number,
    required: true,
    min: 1,
    max: 12,
    validate: Number.isSafeInteger,
  },
};
const ym = () => new Schema(month, { _id: false });
const text = {
  bn: { type: String, required: true, trim: true, maxlength: 200 },
  en: { type: String, default: "", trim: true, maxlength: 200 },
};
const money = {
  type: Number,
  required: true,
  min: 0,
  max: 100000000,
  validate: Number.isSafeInteger,
};
const ref = (name: string) => ({
  type: Schema.Types.ObjectId,
  ref: name,
  required: true,
});
/* R5: which teachers take this class. A teacher's whole scope is this list — it is the only thing that
   decides which marks grid they may open, and it is stored on the class because that is where the owner
   reads it ("who takes 9-A?"), not on the account. A class with nobody assigned is nobody's to mark. */
/* O1 · a class is a place and a set of hours, and the owner's own sheet says so on one card.
   `shift` stays what it always was — the one shift a routine is written for — because the timetable
   reads it; `shifts` is the wider truth (a class that runs both a morning and an evening batch holds
   both), and `room` is the room the class is taught in by default, the number a period card falls back
   to. Both are optional with empty defaults, so every class written before them keeps saying exactly
   what it always said. */
const groupSchema = new Schema(
  {
    name: text,
    level: { type: String, trim: true, maxlength: 80, default: "" },
    shift: { type: String, trim: true, maxlength: 100, default: "" },
    shifts: {
      type: [{ type: String, trim: true, maxlength: 40 }],
      default: [],
    },
    room: { type: String, trim: true, maxlength: 80, default: "" },
    academicYear: {
      type: Number,
      required: true,
      min: 1900,
      max: 2200,
      validate: Number.isSafeInteger,
    },
    active: {
      type: Boolean,
      default: true,
    } /* Group 3: what a month in this class costs. Fees live per student in
   `feeHistory` and stay the truth a receipt is checked against; this is the class's own advertised month,
   the number the hub header shows and a new enrolment starts from. Zero means "not set", not "free". */,
    monthlyFee: {
      type: Number,
      default: 0,
      min: 0,
      max: 100000000,
      validate: Number.isSafeInteger,
    },
    /* F-16 · a class that costs nothing and a class whose fee nobody has decided both stored 0, so the
      hub could not tell "free" from "not set" and an operator who cleared a fee by accident had no way
      to say which they meant. The number stays the number; this flag is the sentence behind a zero. */
    feeFree: { type: Boolean, default: false },
    /* How this class's week is made: times, rooms, days and who teaches what (lib/routine/centre-plan.ts). Checked by its schema on every write, read only by the routine maker. */
    routinePlan: { type: Schema.Types.Mixed, select: false },
    /* The invite link of this year's WhatsApp group, shown to the class's own families; a class with shifts has one for each. */
    /* One entry for each group: of a shift, of a department of a shift, or ('' and '') of the class; `name` only when the office chose its own, `invited` the numbers its link was sent to. */
    whatsappShifts: { type: [{ _id: false, shift: { type: String, trim: true, maxlength: 100 }, group: { type: String, enum: ["science", "commerce", "arts"] }, name: { type: String, trim: true, maxlength: 100 }, link: { type: String, trim: true, maxlength: 80 }, invited: { type: [{ type: String, match: /^01[3-9]\d{8}$/ }], default: undefined } }], default: undefined },
    /* Class 9 and up: Science, Commerce and Arts each have their own group. */
    whatsappByGroup: { type: Boolean },
    whatsappLink: { type: String, trim: true, default: "", match: /^(?:|https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40})$/ },
    order: {
      type: Number,
      default: 0,
      min: 0,
      max: 10000,
      validate: Number.isSafeInteger,
    },
    teachers: {
      type: [{ type: Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },
  },
  { timestamps: true },
);
addRecycleFields(groupSchema);
groupSchema.index({ academicYear: 1, active: 1, order: 1 });
/* F-09 · the name rule, and the classes it applies to.
   Two live classes may not wear the same name in the same session and shift — that is the duplicate an
   owner means when they say "there are two Class Nines". But a class that has been archived, or filed
   in the Recycle Bin, is a record of last year rather than a class anybody can enrol into, and while
   the index covered those too, the name stayed taken: archiving Class Nine and opening this year's
   Class Nine was refused as a duplicate of a class nobody is running. So the rule is partial — it
   binds only the classes that are live and running, and an archived or binned class gives its name
   back. (An old database still carries the wider index under this index's own name; the daily job runs
   `syncIndexes()` for this model, which drops what the schema no longer declares.) */
groupSchema.index(
  { "name.bn": 1, academicYear: 1, shift: 1 },
  {
    name: "class_name_year_shift_active_unique",
    unique: true,
    partialFilterExpression: { deletedAt: null, active: true },
  },
);
groupSchema.index({ teachers: 1 });
/* S1 · who changed a price or a class, when, and why. Every one of the three is optional with an empty
   default, so a fee written at enrolment — and every row written before this slice — keeps saying
   exactly what it always said, and only a change made through its own door carries the stamp. */
const stamp = {
  reason: { type: String, default: "", trim: true, maxlength: 500 },
  changedBy: { type: Schema.Types.ObjectId, ref: "User" },
  changedAt: { type: Date },
};
/* F-03 · the fee a month is billed at. The dues engine reads `effectiveFrom` and `amount` and nothing
   else, so a change of price is one more line here rather than an edit of the line before it: the
   months already settled keep the price they were settled at, and the record says who moved it. */
const history = new Schema(
  { effectiveFrom: { type: ym(), required: true }, amount: money, ...stamp },
  { _id: false },
);
/* F-02 · one step of the classes a student has sat in: the class, the month it became theirs, the name
   the class wore that day (a class can be renamed or archived, and a history line that has to join to
   read itself is a history nobody prints), and the same stamp. */
/* The name a class wore is allowed to be missing: both import paths and every enrolment written before
   this slice put a line in the timeline with no name on it, and a required name would refuse to store
   the record the centre already has. A line with no name still answers which class and from which
   month, and the transfer door fills the name in the day the student moves. */
const wornName = {
  bn: { type: String, default: "", trim: true, maxlength: 200 },
  en: { type: String, default: "", trim: true, maxlength: 200 },
};
const classStep = new Schema(
  {
    classGroup: ref("CenterClassGroup"),
    name: wornName,
    effectiveFrom: { type: ym(), required: true },
    ...stamp,
  },
  { _id: false },
);
/* F-01 · a pause the fee run honours. `start` is the first month the centre did not bill, `end` the last
   one it did not bill — empty while the pause is open, and written as the month BEFORE the one the
   student resumes in, so the resume month itself is a month the centre bills. `reason` is what the
   operator typed and may be empty: a pause is a fact whether or not anybody wrote down why. */
const hold = new Schema(
  {
    start: { type: ym(), required: true },
    end: { type: ym(), default: undefined },
    reason: { type: String, default: "", trim: true, maxlength: 500 },
    recordedBy: ref("User"),
    endedBy: { type: Schema.Types.ObjectId, ref: "User" },
    createdAt: { type: Date, default: Date.now },
    closedAt: { type: Date },
  },
  { _id: false },
);
/* Science, Commerce or Arts, set once. `subjectsOff` / `subjectsOn` hold only where this student differs
   from their group (no 4th subject, or one taken from another group). See lib/exams/subject-groups.ts. */
const groupFields = {
  group: { type: String, enum: ["", "science", "commerce", "arts"], default: "" },
  subjectsOff: { type: [String], default: [] },
  subjectsOn: { type: [String], default: [] },
};
const studentSchema = new Schema(
  {
    revision: {
      type: Number,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },
    studentId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 40,
    },
    name: text,
    classGroup: ref("CenterClassGroup"),
    roll: { type: String, trim: true, maxlength: 40, default: "" },
    school: { type: String, trim: true, maxlength: 160, default: "" },
    /* Optional (roadmap #51): only for a birthday wish. `YYYY-MM-DD` or empty. */
    dob: { type: String, default: "", match: /^(?:|\d{4}-\d{2}-\d{2})$/ },
    guardianName: { type: String, default: "", trim: true, maxlength: 120 },
    guardianPhone: { type: String, default: "", match: /^(?:|01[3-9]\d{8})$/ },
    studentPhone: { type: String, default: "", match: /^(?:|01[3-9]\d{8})$/ },
    altPhone: { type: String, default: "", match: /^(?:|01[3-9]\d{8})$/ },
    /* Numbers the desk has checked by hand; a number in neither list is simply not known. */
    hasWhatsapp: { type: [String], default: undefined },
    noWhatsapp: { type: [String], default: undefined },
    /* Optional contact/sign-in email, and the portal login issued with the enrolment. Both are
       additive: students imported or enrolled before portal auto-provisioning have neither. */
    email: { type: String, default: "", trim: true, lowercase: true, maxlength: 254 },
    portalAccount: { type: Schema.Types.ObjectId, ref: "User" },
    address: { type: String, default: "", trim: true, maxlength: 500 },
    photo: {
      type: String,
      default: "",
      maxlength: 1000,
      validate: (v: string) =>
        !v || /^https:\/\/res\.cloudinary\.com\//.test(v),
    },
    admissionDate: {
      type: String,
      default: "",
      match: /^(?:|\d{4}-\d{2}-\d{2})$/,
    },
    examShift: { type: String, trim: true, maxlength: 100, default: '' },
    defaultExamSubjects: { type: [String], default: [] },
    ...groupFields,
    startMonth: { type: ym(), required: true },
    feeHistory: {
      type: [history],
      required: true,
      validate: (v: unknown[]) => v.length > 0,
    },
    classHistory: { type: [classStep], default: [] },
    /* The office's answer for one 1 January: is this student already in that year's class (stays), or one class up? */
    newYear: { type: new Schema({ year: { type: Number, required: true }, stays: { type: Boolean, required: true } }, { _id: false }), default: undefined },
    holds: { type: [hold], default: [] },
    status: {
      type: String,
      enum: ["active", "on_hold", "removed"],
      default: "active",
    },
    smsOptOut: { type: Boolean, default: false },
    notes: { type: String, default: "", trim: true, maxlength: 3000 },
    removal: {
      removedAt: Date,
      removedBy: { type: Schema.Types.ObjectId, ref: "User" },
      reason: String,
      leaveDate: String,
      purgeAt: Date,
    },
    removalHistory: { type: [Schema.Types.Mixed], default: [] },
    importSource: {
      sheet: String,
      row: Number,
      fileHash: String,
      batch: { type: Schema.Types.ObjectId, ref: "CenterImportBatch" },
    },
  },
  { timestamps: true },
);
studentSchema.index({ classGroup: 1, status: 1, "name.bn": 1 });
studentSchema.index({ guardianPhone: 1 });
studentSchema.index({ portalAccount: 1 }, { sparse: true });
studentSchema.index({ "name.bn": 1 });
studentSchema.index({ "name.en": 1 });
studentSchema.index({ "removal.purgeAt": 1 }, { sparse: true });
const paymentSchema = new Schema(
  {
    revision: {
      type: Number,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },
    student: ref("CenterStudent"),
    classGroupAtPayment: ref("CenterClassGroup"),
    type: {
      type: String,
      required: true,
      enum: ["monthly", "admission", "exam_fee", "other"],
    },
    otherLabel: { type: String, default: "", trim: true, maxlength: 100 },
    academicYear: {
      type: Number,
      required: true,
      min: 1900,
      max: 2200,
      validate: Number.isSafeInteger,
    },
    month: {
      type: Number,
      min: 1,
      max: 12,
      validate: Number.isSafeInteger,
      required: function (this: { type: string }) {
        return this.type === "monthly";
      },
    },
    amount: {
      ...money,
      min: 1,
    } /* Group 3: the taka the centre let go on this row, stored beside the taka it
     took, so a concession is a fact in the book rather than a whisper in the note. Default 0 keeps every
     row written before this field saying exactly what it always said. */,
    discount: {
      type: Number,
      default: 0,
      min: 0,
      max: 100000000,
      validate: Number.isSafeInteger,
    },
    receiptKey: { type: String, trim: true, maxlength: 120 },
    receiptNo: {
      type: String,
      trim: true,
      maxlength: 120,
      required: function (this: {
        importSource?: { batch?: unknown; noReceiptReason?: string };
      }) {
        return !(
          this.importSource?.batch && this.importSource?.noReceiptReason
        );
      },
    },
    paidOn: {
      type: String,
      match: /^\d{4}-\d{2}-\d{2}$/,
      required: function (this: { importSource?: { batch?: unknown } }) {
        return !this.importSource?.batch;
      },
    },
    importSource: {
      batch: { type: Schema.Types.ObjectId, ref: "CenterImportBatch" },
      sheet: String,
      row: Number,
      noReceiptReason: { type: String, maxlength: 500 },
      dateUnknown: { type: Boolean, default: false },
      importedBy: { type: Schema.Types.ObjectId, ref: "User" },
    },
    receivedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: function (this: { importSource?: { batch?: unknown } }) {
        return !this.importSource?.batch;
      },
    },
    note: { type: String, default: "", maxlength: 2000 },
    groupId: { type: String, required: true, maxlength: 80 },
    status: { type: String, enum: ["valid", "void"], default: "valid" },
    voidReason: String,
    voidedBy: { type: Schema.Types.ObjectId, ref: "User" },
    voidedAt: Date,
  },
  { timestamps: true },
);
paymentSchema.index({ student: 1, academicYear: 1, month: 1, status: 1 });
paymentSchema.index({ receiptNo: 1 });
paymentSchema.index({ receiptKey: 1 });
paymentSchema.index({ paidOn: -1, status: 1 });
paymentSchema.index({ groupId: 1 });
const waiverSchema = new Schema(
  {
    student: ref("CenterStudent"),
    year: { type: Number, required: true, min: 1900, max: 2200 },
    month: { type: Number, required: true, min: 1, max: 12 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    status: { type: String, enum: ["valid", "void"], default: "valid" },
    importBatch: { type: Schema.Types.ObjectId, ref: "CenterWorkbookBatch" },
    voidReason: String,
  },
  { timestamps: true },
);
waiverSchema.index({ student: 1, year: 1, month: 1 }, { unique: true });
/* Group 3: a subject's components. `parts` is how an exam says "CQ 30, MCQ 40" — each part names itself and
   its own ceiling, and their sum is the subject's full marks. An exam written before parts, or one that
   wants a single total, carries an empty list and behaves exactly as it did. */
const subjectPart = new Schema(
  {
    name: text,
    marks: {
      type: Number,
      required: true,
      min: 1,
      max: 10000,
      validate: Number.isSafeInteger,
    },
  },
  { _id: false },
);
const subject = new Schema(
  {
    name: text,
    fullMarks: { ...money, min: 1, max: 10000 },
    passMarks: { ...money, max: 10000 },
    parts: { type: [subjectPart], default: [] },
    /* Science and Commerce may sit Mathematics on different days: only these departments sit this one. */
    groups: { type: [{ type: String, enum: ["science", "commerce", "arts"] }], default: undefined },
  },
  { _id: true },
);
const examSchema = new Schema(
  {
    requestId: { type: String, match: /^[a-f0-9-]{36}$/ },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    } /* R5: a band carries its GPA point as well as its label, because a result that says "A+" and cannot say
   "5.00" leaves the report card to invent a number. `point` defaults to 0 so a band written before R5
   still reads: the grade it gives is unchanged, and the scale screen shows the points it is missing. */,
    gradeBands: [
      {
        min: { type: Number, min: 0, max: 100, required: true },
        label: { type: String, required: true, maxlength: 20 },
        point: { type: Number, min: 0, max: 5, default: 0 },
      },
    ],
    name: text,
    type: {
      type: String,
      required: true,
      enum: ["monthly", "model_test", "term", "class_test", "other"],
    },
    scaleName: { type: String, trim: true, maxlength: 80, default: "" },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    classGroups: [ref("CenterClassGroup")],
    subjects: [subject],
    requireSubjectSelection: {type: Boolean, default: false},
    subjectSelections: [{ _id: false, student: {type: Schema.Types.ObjectId, required: true}, subjects: [Schema.Types.ObjectId],
      /* What the exam held when this was chosen: a subject added later is decided by the student's group. */
      offered: [Schema.Types.ObjectId] }],
    /* A student left out of this exam. Their saved result is moved in here (never deleted) so no reader
       of CenterExamResult can count, rank or text it, and bringing them back puts the same marks back. */
    excludedStudents: [{ _id: false, student: {type: Schema.Types.ObjectId, required: true}, classGroup: Schema.Types.ObjectId,
      guest: {type: Boolean, default: false}, by: Schema.Types.ObjectId, at: Date, result: Schema.Types.Mixed }],
    /* Students who sat this exam and have since moved to the next class (lib/exams/exam-roster.ts). */
    movedStudents: [{ _id: false, student: Schema.Types.ObjectId, classGroup: Schema.Types.ObjectId, examShift: {type: String, default: ""} }],
    /* A class can be deleted while its old exams stay: the name it wore is kept here. */
    pastClasses: [{ _id: Schema.Types.ObjectId, name: {bn: String, en: String}, shift: String, academicYear: Number }],
    /* The monthly-routine line of a binned exam, waiting for a restore (recycle.ts). */
    routineLine: Schema.Types.Mixed,
    // Only routine-created exams have a shift. Existing class-wide exams remain unchanged.
    examShift: { type: String, trim: true, maxlength: 100, default: "" },
    status: { type: String, enum: ["draft", "published"], default: "draft" },
  },
  { timestamps: true },
);
examSchema.index({ classGroups: 1, date: -1 });
examSchema.index(
  { requestId: 1 },
  { unique: true, partialFilterExpression: { requestId: { $type: "string" } } },
);
addRecycleFields(examSchema);
// Exam-only admissions are separate from CenterStudent. They have no class attendance and never enter
// coaching dues. A monthly exam-program fee is tracked in its own ledger, not feeHistory.
const examAdmissionSchema = new Schema({
  requestId: {type:String,required:true,match:/^[0-9a-f-]{36}$/},
  name: {type:String,required:true,trim:true,maxlength:200},
  guardianPhone: {type:String,required:true,match:/^01[3-9]\d{8}$/},
  // Assigned exam cohort; legacy admissions remain unassigned until the operator chooses one.
  classGroup: {type:Schema.Types.ObjectId,ref:'CenterClassGroup'},
  examShift: {type:String,trim:true,maxlength:100,default:''},
  smsOptOut: {type:Boolean,default:false},
  plan: {type:String,required:true,enum:['one_time','monthly']},
  amount: {...money,min:1,required:true},
  startMonth: {type:String,required:true,match:/^\d{4}-(0[1-9]|1[0-2])$/},
  status: {type:String,enum:['active','closed'],default:'active'},
  endMonth: {type:String,match:/^\d{4}-(0[1-9]|1[0-2])$/},
  ...groupFields,
  admittedBy: ref('User'),
}, {timestamps:true});
examAdmissionSchema.index({requestId:1},{unique:true});
examAdmissionSchema.index({guardianPhone:1,name:1,status:1});
examAdmissionSchema.index({classGroup:1,examShift:1,status:1});
const examFeePaymentSchema = new Schema({
  requestId: {type:String,required:true,match:/^[0-9a-f-]{36}$/},
  admission: ref('CenterExamAdmission'),
  month: {type:String,default:'',match:/^(?:|\d{4}-(0[1-9]|1[0-2]))$/},
  amount: {...money,min:1,required:true},
  receiptNo: {type:String,required:true,unique:true,maxlength:40},
  // Normalized receipt identifiers are unique even across letter case and Bangla/English digits.
  // Legacy auto-issued EO receipts have no key, so only new operator-entered receipts are indexed.
  receiptKey: {type:String,maxlength:40},
  paidOn: {type:String,required:true,match:/^\d{4}-\d{2}-\d{2}$/},
  receivedBy: ref('User'),
  status: {type:String,enum:['valid','void'],default:'valid'},
  voidReason: {type:String,trim:true,maxlength:500},
  voidedBy: {type:Schema.Types.ObjectId,ref:'User'},
  voidedAt: Date,
}, {timestamps:true});
examFeePaymentSchema.index({receiptKey:1},{unique:true,partialFilterExpression:{receiptKey:{$type:'string'}}});
examFeePaymentSchema.index({requestId:1},{unique:true});
examFeePaymentSchema.index({admission:1,month:1,status:1});
// An exam registration snapshots the name and contact for its result. The admission is the reusable
// exam-only membership: several exams must not create several monthly fee obligations.
const examParticipantSchema = new Schema({
  exam: ref("CenterExam"), classGroup: ref("CenterClassGroup"),
  admission: {type:Schema.Types.ObjectId,ref:'CenterExamAdmission'},
  name: {type:String,required:true,trim:true,maxlength:200},
  guardianPhone: {type:String,required:true,match:/^01[3-9]\d{8}$/},
  smsOptOut: {type:Boolean,default:false},
  roll: {type:String,trim:true,maxlength:40,default:""},
}, {timestamps:true});
examParticipantSchema.index({exam:1,classGroup:1});
examParticipantSchema.index({exam:1,classGroup:1,name:1,guardianPhone:1},{unique:true});
examParticipantSchema.index({exam:1,admission:1},{unique:true,partialFilterExpression:{admission:{$type:'objectId'}}});

const resultSchema = new Schema(
  {
    revision: {
      type: Number,
      default: 0,
      min: 0,
      validate: Number.isSafeInteger,
    },
    exam: ref("CenterExam"),
    student: ref("CenterStudent"),
    classGroup: ref("CenterClassGroup"),
    marks: [
      {
        subject: Schema.Types.ObjectId,
        obtained: { type: Number, default: null },
        absent: { type: Boolean, default: false },
        /* Group 3: the component scores behind the subject's total, as typed. Empty for every result written
      before parts existed, and for exams that hold a single total. */
        parts: {
          type: [
            {
              name: { type: String, required: true, maxlength: 200 },
              obtained: { type: Number, default: null },
              absent: { type: Boolean, default: false },
            },
          ],
          default: [],
        },
      },
    ],
    total: { ...money, default: 0, validate: validExamScore },
    fullTotal: { ...money, default: 0 },
    percentage: { type: Number, min: 0, max: 100, default: 0 },
    grade: String,
    point: { type: Number, min: 0, max: 5, default: 0 },
    position: { type: Number, min: 1 },
    recordedBy: ref("User"),
  },
  { timestamps: true },
);
resultSchema.index({ exam: 1, student: 1 }, { unique: true });
resultSchema.index({ student: 1, createdAt: -1 });
const gradingSchema = new Schema(
  {
    name: { type: String, required: true, maxlength: 100 },
    ranges: [
      {
        min: { type: Number, min: 0, max: 100, required: true },
        max: { type: Number, min: 0, max: 100, required: true },
        grade: { type: String, required: true, maxlength: 30 },
        point: { type: Number, min: 0, max: 5, required: true },
      },
    ],
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
const templateSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, maxlength: 80 },
    name: { type: String, required: true, maxlength: 120 },
    body: { bn: { type: String, required: true, maxlength: 2000 }, en: {type:String,maxlength:2000} },
    variables: [String],
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
const smsBatchSchema = new Schema(
  {
    requestId: { type: String, match: /^[0-9a-f-]{36}$/ },
    purpose: {
      type: String,
      required: true,
      enum: [
        "payment_receipt",
        "due_reminder",
        "exam_result",
        "visitor_thanks",
        "teacher_opening",
        "notice",
        "custom",
      ],
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    exam: { type: Schema.Types.ObjectId, ref: "CenterExam" },
    topic: { type: String, trim: true, maxlength: 120, default: "" },
    trigger: {
      type: String,
      enum: ["manual", "auto_receipt", "auto_due", "auto_result", "scheduled"],
      default: "manual",
    },
    templateKey: String,
    audience: {
      type: String,
      enum: ["guardian", "student", "both"],
      default: "guardian",
    },
    recipientCount: { ...money, default: 0 },
    segmentCount: { ...money, default: 0 },
    estimatedCost: { type: Number, min: 0, default: 0 },
    sentCount: { ...money, default: 0 },
    failedCount: { ...money, default: 0 },
    skippedCount: { ...money, default: 0 },
    status: {
      type: String,
      enum: ["queued", "sending", "done", "partial", "failed"],
      default: "queued",
    },
    scheduledFor: Date,
    quiet: { type: Boolean, default: false },
  },
  { timestamps: true },
);
smsBatchSchema.index({ createdAt: -1 });
// R2 idempotency: one batch per requestId, so a double-click or a refresh cannot send twice. The
// unique index is partial because pre-R2 batches and system-generated ones carry no requestId.
smsBatchSchema.index(
  { requestId: 1 },
  { unique: true, partialFilterExpression: { requestId: { $type: "string" } } },
);
smsBatchSchema.index({ status: 1, scheduledFor: 1 });
// batch and student are CONTEXT, not required refs: a connection test to the operator's own number
// and a visitor/teacher message have neither, and the durable facts are the phone, the text, the
// segments and the cost. Real sends always set both (src/lib/center/sms-send.ts).
const smsLogSchema = new Schema(
  {
    batch: { type: Schema.Types.ObjectId, ref: "CenterSmsBatch" },
    student: { type: Schema.Types.ObjectId, ref: "CenterStudent" },
    lead: { type: Schema.Types.ObjectId, ref: "Lead" },
    examParticipant: { type: Schema.Types.ObjectId, ref: "CenterExamParticipant" },
    phone: { type: String, required: true },
    message: { type: String, required: true, maxlength: 2000 },
    segments: { type: Number, required: true, min: 1 },
    cost: { type: Number, min: 0, default: 0 },
    templateKey: String,
    month: String,
    providerCode: String,
    providerMessage: String,
    status: {
      type: String,
      enum: ["sent", "failed", "skipped", "queued"],
      required: true,
    },
    reason: String,
    /** How many provider calls this row took. More than one means an automatic retry, which is only
      ever allowed for a failure that proved the first attempt was not submitted. */
    attempts: { type: Number, min: 1, default: 1 },
    sentAt: Date,
  },
  { timestamps: true },
);
smsLogSchema.index({ student: 1, createdAt: -1 });
smsLogSchema.index({ batch: 1, status: 1 });
smsLogSchema.index({ createdAt: 1 });
// Entered-number batches warn about earlier sends without scanning every historical message.
smsLogSchema.index({ phone: 1, templateKey: 1, createdAt: -1 });
// R2: the 24-hour "same template/student/month was already sent" warning reads this index.
smsLogSchema.index({ templateKey: 1, student: 1, month: 1, createdAt: -1 });
// R3.9: the same warning for a visitor send, which points at the lead and never at a student. One row
// carries one subject or the other, so a `ref:'CenterStudent'` field is never asked to hold a lead id —
// a reference that populates as null is a lie that only shows up in somebody's report.
smsLogSchema.index({ templateKey: 1, lead: 1, month: 1, createdAt: -1 });

/**
 * An automatic send that did not go out. All three auto-sends are best-effort ON PURPOSE — a message
 * that cannot be sent must never turn a saved payment or a published result into an error for the
 * operator — which also means a failure has nowhere to surface unless it is stored. So it is stored
 * here, with the context needed to run it again, and the SMS page and Overview show it.
 *
 * `key` folds one repeating problem into one row (`attempts` counts the tries) instead of piling up a
 * row per payment, and its unique index is partial on `resolved:false`, so a problem that was fixed
 * can come back later as a new row. `createdBy` is deliberately absent: nobody asked for this.
 */
const smsAutoProblemSchema = new Schema(
  {
    key: { type: String, required: true, maxlength: 64 },
    trigger: {
      type: String,
      required: true,
      enum: ["auto_receipt", "auto_due", "auto_result"],
    },
    /** The failure in the operator's own words — never a stack trace, never a credential. */
    messageBn: { type: String, required: true, maxlength: 300 },
    messageEn: { type: String, required: true, maxlength: 300 },
    /** A provider code or a short internal reason, for the technical reader. */
    code: { type: String, maxlength: 40 },
    /** Which receipt / class / exam this was, as one line the card can show. */
    who: { type: String, maxlength: 200 },
    /** JSON: exactly what retryAutoSmsProblem has to run again. */
    context: { type: String, required: true, maxlength: 2000 },
    batch: { type: Schema.Types.ObjectId, ref: "CenterSmsBatch" },
    student: { type: Schema.Types.ObjectId, ref: "CenterStudent" },
    classGroup: { type: Schema.Types.ObjectId, ref: "CenterClassGroup" },
    attempts: { type: Number, min: 1, default: 1 },
    lastAttemptAt: Date,
    resolved: { type: Boolean, default: false },
    resolvedAt: Date,
    resolvedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);
smsAutoProblemSchema.index({ resolved: 1, createdAt: -1 });
smsAutoProblemSchema.index(
  { key: 1 },
  { unique: true, partialFilterExpression: { resolved: false } },
);
const snapshotSchema = new Schema(
  {
    requestId: { type: String, match: /^[a-f0-9-]{36}$/ },
    classGroup: { type: Schema.Types.ObjectId, ref: "CenterClassGroup" },
    month: { type: Number, required: true, min: 1, max: 12 },
    year: { type: Number, required: true, min: 1900, max: 2200 },
    takenAt: { type: Date, required: true },
    takenBy: ref("User"),
    rows: {
      type: [
        {
          student: ref("CenterStudent"),
          classGroup: ref("CenterClassGroup"),
          studentId: String,
          nameBn: String,
          amountDue: money,
          monthsDue: [Number],
          monthsDetail: [{ year: Number, month: Number, amount: Number }],
        },
      ],
      immutable: true,
    },
  },
  { timestamps: true },
);
snapshotSchema.index({ year: 1, month: 1, takenAt: -1 });
snapshotSchema.index(
  { requestId: 1 },
  { unique: true, partialFilterExpression: { requestId: { $type: "string" } } },
);
snapshotSchema.index({ classGroup: 1, takenAt: -1 });
// Application-level immutability; database administrators can still bypass Mongoose.
for (const operation of [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "replaceOne",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
] as const)
  snapshotSchema.pre(operation, function () {
    throw Error("SNAPSHOT_IMMUTABLE");
  });
snapshotSchema.pre("save", function () {
  if (!this.isNew) throw Error("SNAPSHOT_IMMUTABLE");
});
snapshotSchema.pre("deleteOne", { document: true, query: false }, function () {
  throw Error("SNAPSHOT_IMMUTABLE");
});
const settingsSchema = new Schema(
  {
    key: { type: String, default: "main", unique: true },
    dueDay: { type: Number, min: 1, max: 31, default: 10 },
    /* #10 · the sibling discount the collect screen SUGGESTS (never applies). 0 = off, the default. */
    siblingDiscountPercent: { type: Number, min: 0, max: 50, default: 0, validate: Number.isInteger },
    smsUnitCost: { type: Number, min: 0, default: 0 },
    quietStart: { type: String, default: "21:00" },
    quietEnd: { type: String, default: "07:00" },
    autoReceipt: { type: Boolean, default: false },
    autoResult: { type: Boolean, default: false },
    autoDue: { type: Boolean, default: false },
    autoDueDay: { type: Number, min: 1, max: 31, default: 10 },
    /* The owner's morning summary SMS: off unless ticked, because each one costs money. */
    morningSummary: { type: Boolean, default: false },
    ownerPhone: { type: String, default: "" },
    disabledRoles: { type: [String], default: [] },
    /* A parent sees only children the office confirmed, never one by a matching number alone. */
    confirmedParentsOnly: { type: Boolean, default: false },
    institutePhone: { type: String, default: "" },
    dailySmsLimitPerUser: { type: Number, min: 0, default: 30 },
    purgeRetentionDays: { type: Number, min: 1, default: 365 },
    logRetentionMonths: { type: Number, min: 1, default: 12 },
    /* R6 slice 2: the backup reminder on Overview is a promise kept in writing — the month counter starts
     from the last export the owner actually took, not from a guess. */
    lastBackupAt: { type: Date, default: undefined },
    /* The school years whose standard classes were already added by themselves (see ensureClassYears). */
    classYearsReady: { type: [Number], default: [] },
    /* The years whose classes already took over last year's teachers, room and timetable (new-year.ts). */
    classYearsCarried: { type: [Number], default: [] },
    /* Class 1-3, once added by themselves and not taught here, were closed where nobody sat in them (new-year.ts). */
    untaughtClosed: { type: Boolean, default: false },
    /* Ready-made website content already added or turned down, as "blogs/<slug>" (src/lib/content/starter.ts). */
    starterSeen: { type: [String], default: [] },
    /* Which subjects each group sits. Empty until the owner changes the built-in list. */
    subjectGroups: { common: [String], science: [String], commerce: [String], arts: [String] },
  },
  { timestamps: true },
);
const cashBatchSchema = new Schema(
  {
    requestId: {
      type: String,
      required: true,
      unique: true,
      match: /^[0-9a-f-]{36}$/,
    },
    planHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    student: ref("CenterStudent"),
    receiptNo: { type: String, required: true, maxlength: 120 },
    receiptKey: { type: String, required: true, maxlength: 120 },
    paidOn: { type: String, required: true },
    actor: ref("User"),
    paymentIds: [ref("CenterPayment")],
    status: { type: String, enum: ["valid", "void"], default: "valid" },
    voidReason: { type: String, maxlength: 500 },
    voidedBy: { type: Schema.Types.ObjectId, ref: "User" },
    voidedAt: Date,
  },
  { timestamps: true },
);
cashBatchSchema.index({ student: 1, createdAt: -1 });
cashBatchSchema.index({ receiptKey: 1 });
const importLockSchema = new Schema(
  {
    _id: { type: String, required: true, maxlength: 100 },
    revision: { type: Number, default: 0 },
  },
  { timestamps: true },
);
const importBatchSchema = new Schema(
  {
    sourceKey: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    planHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    approvalId: { type: String, required: true, match: /^[a-f0-9]{32}$/ },
    fileHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    sheet: { type: String, required: true, maxlength: 100 },
    year: { type: Number, required: true },
    classGroup: ref("CenterClassGroup"),
    actor: ref("User"),
    active: { type: Boolean, default: true },
    status: { type: String, enum: ["completed", "undone"], required: true },
    items: [
      {
        row: Number,
        student: ref("CenterStudent"),
        studentRevision: Date,
        studentVersion: Number,
        evidence: Schema.Types.Mixed,
        identity: ref("CenterImportIdentity"),
        payments: [
          { payment: ref("CenterPayment"), revision: Date, version: Number },
        ],
      },
    ],
    undoReason: { type: String, maxlength: 500 },
    undoneBy: { type: Schema.Types.ObjectId, ref: "User" },
    undoneAt: Date,
  },
  { timestamps: true },
);
importBatchSchema.index(
  { sourceKey: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);
importBatchSchema.index({ createdAt: -1 });
importBatchSchema.index({ approvalId: 1, sourceKey: 1 });
const importIdentitySchema = new Schema(
  {
    identityKey: { type: String, required: true },
    sourceRowKey: { type: String, required: true },
    student: ref("CenterStudent"),
    batch: ref("CenterImportBatch"),
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
importIdentitySchema.index(
  { identityKey: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);
importIdentitySchema.index(
  { sourceRowKey: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);
const workbookBatchSchema = new Schema(
  {
    approvalId: { type: String, required: true, match: /^[a-f0-9]{32}$/ },
    fileHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    planHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    actor: ref("User"),
    status: { type: String, enum: ["completed", "undone"], required: true },
    active: { type: Boolean, default: true },
    report: { type: Schema.Types.Mixed, required: true },
    choices: { type: Schema.Types.Mixed, required: true },
    mapping: { type: Schema.Types.Mixed, required: true },
    items: { type: [Schema.Types.Mixed], default: [] },
    undoReason: String,
    undoneBy: { type: Schema.Types.ObjectId, ref: "User" },
    undoneAt: Date,
  },
  { timestamps: true },
);
workbookBatchSchema.index(
  { fileHash: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);
workbookBatchSchema.index({ createdAt: -1, _id: -1 });
const legacyLinkSchema = new Schema(
  {
    legacyStudent: {
      type: Schema.Types.ObjectId,
      ref: "Student",
      required: true,
    },
    centerStudent: ref("CenterStudent"),
    linkedBy: ref("User"),
    confirmation: { type: String, required: true, maxlength: 500 },
  },
  { timestamps: true },
);
legacyLinkSchema.index({ legacyStudent: 1 }, { unique: true });
legacyLinkSchema.index({ centerStudent: 1 }, { unique: true });
const activitySchema = new Schema(
  {
    actor: ref("User"),
    action: { type: String, required: true, maxlength: 100 },
    target: { type: Schema.Types.ObjectId },
    before: { type: Schema.Types.Mixed },
    after: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);
activitySchema.index({ target: 1, createdAt: -1 });
activitySchema.index({ createdAt: 1 });
dropStale("CenterClassGroup", groupSchema);
dropStale("CenterStudent", studentSchema);
export const CenterClassGroup =
  models.CenterClassGroup || model("CenterClassGroup", groupSchema);
export const CenterStudent =
  models.CenterStudent || model("CenterStudent", studentSchema);
export const CenterPayment =
  models.CenterPayment || model("CenterPayment", paymentSchema);
export const CenterFeeWaiver =
  models.CenterFeeWaiver || model("CenterFeeWaiver", waiverSchema);
export const CenterExam = models.CenterExam || model("CenterExam", examSchema);
export const CenterExamAdmission = models.CenterExamAdmission || model('CenterExamAdmission',examAdmissionSchema);
export const CenterExamFeePayment = models.CenterExamFeePayment || model('CenterExamFeePayment',examFeePaymentSchema);
export const CenterExamParticipant = models.CenterExamParticipant || model("CenterExamParticipant", examParticipantSchema);
export const CenterExamResult =
  models.CenterExamResult || model("CenterExamResult", resultSchema);
export const CenterGradingScale =
  models.CenterGradingScale || model("CenterGradingScale", gradingSchema);
export const CenterSmsTemplate =
  models.CenterSmsTemplate || model("CenterSmsTemplate", templateSchema);
export const CenterSmsBatch =
  models.CenterSmsBatch || model("CenterSmsBatch", smsBatchSchema);
export const CenterSmsLog =
  models.CenterSmsLog || model("CenterSmsLog", smsLogSchema);
export const CenterSmsAutoProblem =
  models.CenterSmsAutoProblem ||
  model("CenterSmsAutoProblem", smsAutoProblemSchema);
export const CenterDueSnapshot =
  models.CenterDueSnapshot || model("CenterDueSnapshot", snapshotSchema);
export const CenterSettings =
  models.CenterSettings || model("CenterSettings", settingsSchema);
export const CenterCashBatch =
  models.CenterCashBatch || model("CenterCashBatch", cashBatchSchema);
export const CenterImportLock =
  models.CenterImportLock || model("CenterImportLock", importLockSchema);
export const CenterImportBatch =
  models.CenterImportBatch || model("CenterImportBatch", importBatchSchema);
export const CenterImportIdentity =
  models.CenterImportIdentity ||
  model("CenterImportIdentity", importIdentitySchema);
export const CenterWorkbookBatch =
  models.CenterWorkbookBatch ||
  model("CenterWorkbookBatch", workbookBatchSchema);
export const CenterLegacyLink =
  models.CenterLegacyLink || model("CenterLegacyLink", legacyLinkSchema);
export const CenterActivityLog =
  models.CenterActivityLog || model("CenterActivityLog", activitySchema);
export type CenterId = Types.ObjectId;
