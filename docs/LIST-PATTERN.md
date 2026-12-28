# The list pattern: one row, one implementation

Every operator list in the admin is the same shape, and since group 1 it is the same **code**. R8
finished the Visitors list as a reference page; the owner approved it on one condition — the next list
is not a copy of that page but a composition of shared components, so a fix in one place fixes every
page. This is the contract those components make.

* `src/components/admin/list-pattern.tsx` — the row and everything on it.
* `src/components/admin/popover.tsx` — the floating surface, the calendar and the day field.
* `src/components/admin/month-popover.tsx` — the month picker and the month field.
* `src/components/admin/recycle-toast-host.tsx` — the toast, and `toastOnWrite` for a write that files
  its own row away.

Two lists are built from it today: **Visitors** (`/bn/admin/leads`, `visitors-row.tsx`) and
**Students** (`/bn/admin/students`, `students-row.tsx` + `center-student-list.tsx`). The next list
composes the same pieces and adds nothing of its own but its fields, its verbs and its vocabulary.

---

## 1. What a row is

```
[☐] who (name / id · class) | number + Call + WhatsApp | status badge | second chip | note | [Edit] [⋯]
```

One line, at most **five visible controls** including the tick, at most **72 px** tall on a desk width,
and no long action cell. The badge and the second chip **are** controls: one tap opens, the second
commits, a toast answers. Everything else a row can do lives in the labelled **⋯** menu, and a verb that
needs words from the operator (a reason, a month) is a small form inside that menu.

| Rule | Why | Where it is enforced |
|---|---|---|
| ≤72 px per row, ≤5 visible controls | a list is read, not scrolled | `list-pattern.tsx` composition + `.list-*` CSS; asserted per row in the browser suites |
| every target ≥44 px, ≥23 px only for a desk badge that shares its cell with a second badge | a thumb, and a counter operator standing up | `.pop-anchor`, `.list-dial`, `.list-act>.admin-mini-button`; `@media(min-width:761px)` shrinks the badge only |
| no horizontal overflow at 360/768/1024/1440 | the page scrolls, the table never does | `.list-table{table-layout:fixed}` with per-list widths; `noOverflow` in the suites |
| no native `type="date"` / `type="month"` anywhere | the native box reads mm/dd/yyyy in one browser and a spinner in the next, over a date the rules act on | `DatePopover` / `DayField`, `MonthPopover` / `MonthField` |
| one word per verb | two words for one act is two decisions for the operator | both destructive labels come from one catalogue namespace (`adminWork` for the bin, `center.row` for a student) |
| every write answers with a toast, on a surface that outlives the row | the row a write changes is often the row it removes | `useRowToast` for a row that stays, `toastOnWrite(action)` for one that leaves |
| a number is printed only for the roles that dial, and travels only in `tel:` and `wa.me` | a front desk dials; a URL, a log and an audit target are not a front desk | `PhoneCell` + each page's `seesNumbers` gate |

## 2. The pieces

`kind` is the list's own name. It is what makes one list's row addressable in a test without guessing at
another's (`data-visitor-open`, `data-student-edit`), and every class is painted **twice** — the
pattern's and the list's — so a list keeps the CSS it already had:

```ts
cls('student','who')      // "list-who student-who"      — inside list-pattern.tsx
listTableClass('student') // "admin-table list-table student-table"
```

### Which module a helper lives in

`list-pattern.tsx` carries `'use client'`, and that is a border, not a hint: on the server side of it a
page does not receive the module it imported but a *client reference* standing in for each export.
Rendering a reference as a component is what the border is for. **Calling** one is not — it fails while
React renders the tree the page returned, after every `await` in the page has resolved, so no
`try`/`catch` around the page's data work catches it, no error boundary is reached, and the page's own
segment never fills: the shell paints and the screen stays empty with nothing in the app to say why.
`listTableClass('visitor')` called from the leads page did exactly that, inside the branch that runs only
when the list has rows — so an empty Visitors list painted and a list with anybody in it did not, for
eleven verification runs.

So the pattern's homes are three, and the rule for a new helper is which side of the border it may be
called from:

| Module | Directive | Holds |
|---|---|---|
| `list-class.ts` | none | `attr`, `listTableClass` — the classes and markers, which a page paints |
| `list-dates.ts` | none | `monthWord`, `dayHeaders`, `shortDate`, `shortMonth` — the words a date is read in |
| `list-pattern.tsx`, `popover.tsx`, `month-popover.tsx`, `*-row.tsx` | `'use client'` | components and hooks only |

Anything a Server Component may call is declared in a module **without** the directive, and the client
modules import those words rather than the other way round. `tests/rsc-boundary.test.ts` sweeps all of
`src/` for the mistake and names the file, the symbol and the module — a lowercase import from a
`'use client'` module fails the core unit suite before it can blank a screen.

| Piece | What it renders | Markers it owns |
|---|---|---|
| `ListRow` | the `<tr>` | `tr[data-{kind}-row]` |
| `Cell` | a `<td>` that wraps something the list owns; `part` is its place in the row, which is what gives it a width on a desk and an `order` in the phone card | `.list-{part} .{kind}-{part}`, `data-label` |
| `WhoCell` | the name on one line (a flag beside it, never a third line) and the identity line under it; a long name truncates and rides whole in its `title` | `.list-name strong`, `.list-sub` |
| `PhoneCell` | the number for the roles that dial, then **Call** and **WhatsApp**; or the catalogue's word for "no number" | `[data-{kind}-phone]`, `[data-{kind}-call]`, `[data-{kind}-wa]`, `.list-dial` |
| `NoteCell` | one truncating line, or a dash rather than a hole | `.list-note-text` |
| `StatusChipMenu` | the badge as the menu: tap the badge, tap the new status. `hideCurrent` keeps the status it has out of its own menu; `extra` is a second badge a row owes (a do-not-contact warning) | `[data-status-badge]`, `[data-status-menu]`, `[data-status-option]` |
| `ChipPopover` + `ListChip` | a second chip that opens something — a menu of verbs, a calendar, a read-out. `value` is what a test reads it by and `tone` is what colours it, and they are not always the same word (a follow-up promised for tomorrow reads `tomorrow` and is coloured `later`) | `[data-{marker}-chip]`, `.list-chip.{tone}` |
| `RowMenu` | the ⋯ and its menu | `.pop-more .pop-anchor`, `[data-more-menu]` |
| `MenuForm` | a real submit inside the menu, for a verb that needs words. It closes when the write **lands**, not on click: closing detaches a form before the browser runs the click's activation behaviour, so a submit that shuts its own menu never submits and the tap looks accepted while nothing is written. It stays open on a refusal, where the operator can correct what they typed | `[data-more-{marker}]` |
| `MenuItem`-shaped buttons | `type="button"`, their own `FormData`, then `close()` — the same reason | `[data-more-{verb}]` |
| `MenuHint` | the sentence at the foot of a menu naming who may use the verb this role may not | `[data-more-admin-only]` |
| `ActCell` | the row's visible controls, then its ⋯, then anything the list owns (a drawer, a dialog) | `[data-{kind}-open]`, `[data-{kind}-edit]` |
| `RowEditForm` | the inline edit a row opens, in its own `<tr>` so the display row keeps its budget. It takes an `onChange` so the list can keep what the operator typed in state: a refused write re-reads the row, and a field whose only copy of the typing was the DOM hands back the seed it was opened with | `.list-edit-form`, `[data-{kind}-edit-save]`, `[data-{kind}-edit-cancel]` |
| `FormBox` | the one box an add or edit form opens in, in the middle over its list (full screen on a phone). A page renders it for `?new=1` or `?edit=id` with `closeHref={listHref(path, query)}`; a component with its own open state passes `onClose`. Only what must be filled shows, the rest is in one `<details>` fold that opens when a field inside is refused. A form tells the box it saved through `FormBoxContext`, which closes it and shows a toast; closing with unsaved typing asks first. The box goes at once, without waiting for the list behind it to come from the server. Do not put an add form inside the page or on a page of its own | `[data-form-box]`, `dialog.form-box` |
| `BulkBar` + `BulkMenu` | raised only while rows are ticked, and it says how many | `[data-{kind}-bulk-bar]`, `[data-bulk-count]`, `[data-bulk-clear]`, `[data-bulk-{verb}]` |
| `ListFilters` + `FilterToggle` | the filter panel: open on a desk by default (collapsed everywhere when `defaultOpen={false}`, as on Visitors), collapsed on a phone, and its summary says what is on so a collapsed panel is never the only sign a filter is active. A toggle is uncontrolled inside a GET form, or controlled by a list that searches by POST and keeps names out of the address bar | `[data-{kind}-filters]`, `summary`, `.list-filter-toggle` |

A list's search verb inside the panel is an explicit `type="submit"` button: the verb a test and a screen reader reach for has to be findable without guessing at an implicit one.

### The pickers

| Piece | Reads back as | Markers |
|---|---|---|
| `DatePopover` | our own calendar: month name from `Intl` in the account's language, weekday headers too, Dhaka's today ringed, `‹ ›` for months | `[data-cal-back]`, `[data-cal-month]`, `[data-cal-forward]`, `[data-cal-day="YYYY-MM-DD"]` |
| `DayField` | a box to type the day (`31/12/2026`, `31122026`, `31/12`, Bangla digits) and a calendar button; `min`, `max`, `required` | `[data-day-field]`, `[data-day-text]`, `[data-day-pick]`, `[data-day-clear]` |
| `DayInput` | the same box for a plain form: `name`, `defaultValue` | same hooks |
| `MonthPopover` | twelve months of one year, `‹ ›` for years, Dhaka's own month ringed, `notBefore`/`notAfter` switch off the months the rules would refuse anyway | `[data-month-back]`, `[data-month-year]`, `[data-month-forward]`, `[data-month-pick="YYYY-MM"]` |
| `MonthField` | the month in the operator's words and digits | `[data-month-field]`, `[data-month-choose]`, `[data-month-clear]` |

Both fields carry their value in a **hidden input** under the name the query or action already reads.
A hidden input is barred from constraint validation, so `required` cannot hold a submit back: the caller
tracks the pick and **disables the verb until one has happened**. A dead button beats an error after a
submit.

Dhaka's day and Dhaka's month come from `dhakaDay()` / `dhakaCalendar()`, never from `new Date()`: the
operator's midnight is six hours ahead of UTC, so a picker built from the machine's clock opens on the
wrong month for six hours at every month's end.

## 3. The CSS

The pattern's rules live in `src/app/globals.css` under `.list-*` and `.pop-*`. A list adds **only** its
own column widths, because the widths are what a list owns:

```css
.list-table{table-layout:fixed}                 /* the pattern: cells own their width, text truncates */
.visitor-table,.student-table{min-width:880px}   /* who takes what is left · call 212 (318 from 1600 px) ·
                                                   the rest: exams-results-core.css */
```

Chip tones are the pattern's vocabulary, not each list's private colours: `none`/`clear` grey,
`today`/`paid` blue, `later`/`ok` green, `overdue`/`due` red, `held` amber.

From 761 to 1599 px Call and WhatsApp show the icon only (the word stays in `title`); to 1180 px the note
column is hidden. Below 761 px the row becomes a **card** under 225 px high: name and status, the second
chip, **Call** and **WhatsApp** side by side, the note, then one main button and the ⋯. The card is one
shared rule, `.list-table tbody tr.list-row` in `exams-results-core.css`: a new list gives its row
`list-row` and its cells `list-who`, `list-call`, `list-status`, `list-follow`, `list-note` and `list-act`.

## 4. What a new list has to decide

1. **`kind`** — one word, singular, ASCII (`visitor`, `student`). It names the markers and the classes.
2. **Its columns** — seven is the budget the reference rows use; a per-list width block in `globals.css`
   is the only CSS it should need.
3. **Its verbs** — which are visible (Edit, and one more at most), which live in the ⋯, and which of
   those need words. One word per act, from one catalogue namespace, and the destructive end is the
   role's own: the verb this role may use, otherwise `MenuHint` naming who may.
4. **Its second chip** — what it reads (`value`, for a test) and how it colours (`tone`, for an
   operator), which are not always the same word.
5. **Its filters** — GET (values in the address bar) or POST (a name or a number never in a URL), and
   which of them *widens* the list to rows that are filed away rather than deleted (show closed, show
   removed).
6. **Which writes remove their own row** — those go through `toastOnWrite`; the rest can answer with
   `useRowToast`. A list whose rows are client state also has to **re-read** after a write, and must
   re-read on a *refusal* too: a conflict means somebody else wrote first, and a form left holding the
   old version numbers would be refused again for as long as the operator typed.

## 5. Proofs

| List | Suite | Registry rows | Screenshots |
|---|---|---|---|
| Visitors | `tests/visitors-reference-browser.integration.ts` (`npm run test:visitors:reference`) | R8.1 | `screenshots/r8/` |
| Students + profile | `tests/students-reference-browser.integration.ts` (`npm run test:students:reference`) | G1.1, G1.2 | `screenshots/g1/` |

`tests/rsc-boundary.test.ts` (inside `npm run test:unit:core`, row R0.7) is the sweep that keeps a page
from calling a value across the client border — see §2.

The Visitors and Students click checklists (R8, G1) were retired on 2026-12-16 and live in git history;
every step in them is still asserted by the suite beside it.
