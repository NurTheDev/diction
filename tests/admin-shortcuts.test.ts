import assert from "node:assert/strict";
import { GO_SHORTCUTS, goTarget } from "../src/lib/admin/shortcuts";
import { navGroups, permitted } from "../src/components/admin/nav-items";

const navHrefs = new Map(navGroups.flatMap((g) => g.items.map(([href, key]) => [key as string, href as string])));
for (const s of GO_SHORTCUTS) assert.equal(navHrefs.get(s.nav), s.href, `${s.letter} goes where the sidebar's ${s.nav} goes`);
assert.equal(new Set(GO_SHORTCUTS.map((s) => s.letter)).size, GO_SHORTCUTS.length, "no letter is used twice");
const staff = (nav: string) => permitted(nav, "staff");
assert.equal(goTarget("V", staff), "/admin/leads", "case does not matter");
assert.equal(goTarget("c", staff), permitted("centerDailyCash", "staff") ? "/admin/students/collect" : null, "follows permitted()");
assert.equal(goTarget("s", (nav) => permitted(nav, "content_editor")), null, "a role never gets a door that bounces it");
assert.equal(goTarget("x", () => true), null);
console.log("admin-shortcuts: ok");
