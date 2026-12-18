import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  sheetClassLabel,
  sheetFileSize,
  sheetSubjectLabel,
} from "../src/lib/content/sheet-meta";

const enSubjects = JSON.parse(readFileSync("src/messages/en.json", "utf8"))
  .pages.subjects as string[];
const bnSubjects = JSON.parse(readFileSync("src/messages/bn.json", "utf8"))
  .pages.subjects as string[];

/* Raw DB "Math" / "mathematics" / "SCIENCE" resolve to the page's own catalog word. */
assert.equal(sheetSubjectLabel("Math", bnSubjects), bnSubjects[2]);
assert.equal(sheetSubjectLabel("mathematics", enSubjects), enSubjects[2]);
assert.equal(sheetSubjectLabel("  General Science ", bnSubjects), bnSubjects[3]);
assert.equal(sheetSubjectLabel("Bangla", bnSubjects), bnSubjects[0]);
assert.equal(sheetSubjectLabel("Higher Math", bnSubjects), "Higher Math");
assert.equal(sheetSubjectLabel("", bnSubjects), "");

/* Numeric class names get the translated class word + local digits; free text keeps its words. */
assert.equal(sheetClassLabel("5", "bn", "শ্রেণি"), "শ্রেণি ৫");
assert.equal(sheetClassLabel("10", "en", "Class"), "Class 10");
assert.equal(sheetClassLabel("Class 9 (Science)", "bn", "শ্রেণি"), "Class ৯ (Science)");
assert.equal(sheetClassLabel("", "bn", "শ্রেণি"), "");

/* File sizes use local digits and never divide by zero on bad data. */
assert.deepEqual(sheetFileSize(2048, "en"), { value: "2", unit: "sizeKb" });
assert.deepEqual(sheetFileSize(1536, "bn"), { value: "২", unit: "sizeKb" });
assert.deepEqual(sheetFileSize(1.5 * 1024 * 1024, "bn"), {
  value: "১.৫",
  unit: "sizeMb",
});
assert.equal(sheetFileSize(0, "bn"), null);
assert.equal(sheetFileSize(undefined, "en"), null);

console.log("Sheet metadata localization tests passed.");
