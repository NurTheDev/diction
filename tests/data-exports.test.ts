import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  exportColumns,
  exportHeader,
  exportKinds,
  exportLine,
  exportRecord,
  exportStream,
} from "../src/lib/admin/data-export";

const classes = new Map([["class-9", { bn: "নবম", en: "Nine", year: 2026 }]]);
const visit = {
  leadId: "V-2026-0001",
  studentName: '=HYPERLINK("bad")',
  date: "2026-12-06",
  phones: [
    { normalized: "01712345678", original: "+8801712345678" },
    { normalized: "01812345678", original: "01812345678" },
  ],
  notes: [
    {
      text: "called, then returned\nnext day",
      outcome: "interested",
      at: new Date("2026-12-06T10:00:00Z"),
    },
  ],
  status: "called",
  doNotContact: true,
  createdAt: new Date("2026-12-06T10:00:00Z"),
  passwordHash: "must-never-export",
};
const student = {
  studentId: "DC-123",
  name: { bn: "রিমা", en: "Rima" },
  classGroup: "class-9",
  guardianPhone: "01712345678",
  startMonth: { year: 2026, month: 1 },
  feeHistory: [{ amount: 1200, effectiveFrom: { year: 2026, month: 1 } }],
  status: "active",
  notes: "@SUM(1,1)",
  removal: { reason: "moved", purgeAt: new Date() },
  passwordHash: "secret",
};
const candidate = {
  candidateId: "CV-1",
  name: "Candidate",
  phones: [{ normalized: "01912345678", original: "01912345678" }],
  subjectsText: "Physics, Mathematics",
  notes: [{ text: "Called" }],
  cvFile: "https://example.test/cv.pdf",
  status: "new",
  passwordHash: "secret",
};
const samples = {
  visitors: visit,
  students: student,
  classes: {
    _id: "class-9",
    name: { bn: "নবম", en: "Nine" },
    active: true,
    teachers: ["teacher-1"],
  },
  candidates: candidate,
  faculty: {
    _id: "faculty-1",
    name: { bn: "শিক্ষক", en: "Teacher" },
    published: true,
  },
  teacherAccounts: {
    _id: "teacher-1",
    name: "Teacher",
    email: "teach@example.test",
    active: true,
    passwordHash: "secret",
    resetTokenHash: "secret",
  },
};
for (const kind of exportKinds) {
  const row = exportRecord(kind, samples[kind], classes);
  assert.equal(
    row.length,
    exportColumns[kind].length,
    `${kind} has a value for each column`,
  );
  assert.ok(
    exportHeader(kind).startsWith('\uFEFF"'),
    `${kind} has a BOM and a header`,
  );
  const line = exportLine(kind, samples[kind], classes);
  assert.ok(line.endsWith("\r\n"), `${kind} has a complete CSV row`);
  assert.ok(
    !line.includes("must-never-export") &&
      !line.includes("passwordHash") &&
      !line.includes("resetTokenHash"),
    `${kind} cannot expose authentication fields`,
  );
}
assert.ok(
  exportLine("visitors", visit).includes(`"'=HYPERLINK(""bad"")"`),
  "formula-like text is quoted and neutralized",
);
assert.ok(
  exportLine("visitors", visit).includes("01712345678; 01812345678"),
  "all visitor phone numbers are exported",
);
assert.ok(
  exportLine("visitors", visit).includes("called, then returned\\nnext day"),
  "the entire note history is retained as JSON",
);
assert.ok(
  exportLine("students", student, classes).includes('"নবম"'),
  "student exports include their class name",
);
assert.ok(
  exportLine("students", student, classes).includes('"\'@SUM(1,1)"'),
  "student notes cannot become formulas",
);
assert.ok(
  !exportLine("students", student, classes).includes("purgeAt"),
  "recycle purge metadata is not exported",
);
assert.ok(
  exportLine("candidates", candidate).includes("https://example.test/cv.pdf"),
  "candidate file link is included",
);

const route = readFileSync(
  "src/app/[locale]/admin/exports/[kind]/route.ts",
  "utf8",
);
assert.ok(
  /kind\s*===\s*["']visitors["']\s*\?\s*await getArchiver\(\)\s*:\s*await getAdmin\(\)/.test(route),
  "student and teacher exports require admin access",
);
assert.ok(
  route.includes("isValidObjectId(classId)") &&
    route.includes("classNames.has(classId)"),
  "bad class filters cannot become all-student downloads",
);
assert.ok(
  route.includes(".cursor()") && !route.includes(".limit("),
  "exports stream complete datasets without a page cap",
);
const exportPage = readFileSync("src/app/[locale]/admin/exports/page.tsx", "utf8");
assert.ok(exportPage.includes('name="class"') && exportPage.includes('method="get"'),
  "the download screen offers a real per-class CSV selection");
assert.ok(readFileSync("src/app/[locale]/admin/students/classes/[id]/page.tsx", "utf8").includes("data-class-export"),
  "each class hub offers its own student CSV");
assert.ok(
  /["']Cache-Control["']:\s*["']private, no-store["']/.test(route) &&
    /["']data.export["']/.test(route),
  "downloads are private and audited",
);
(async () => {
  async function* records() {
    for (let i = 0; i < 5001; i++) yield { ...visit, leadId: `V-${i}` };
  }
  const csv = await new Response(
    exportStream("visitors", records()[Symbol.asyncIterator]()),
  ).text();
  assert.equal(
    csv.split("\r\n").length,
    5003,
    "stream includes the header, all 5,001 records and a final CRLF",
  );
  assert.ok(
    csv.includes("V-5000"),
    "the final record is not truncated at 5,000",
  );
  console.log(
    "Full-data CSV exports: safe quoting, full phone/note histories, stable columns, scoped class selection, admin gate and uncapped stream.",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
