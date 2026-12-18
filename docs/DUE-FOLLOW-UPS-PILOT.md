# Dues calling worklist — two-staff pilot

**Status: NOT RUN on live centre data.** The repository's Chromium/disposable-MongoDB tests are synthetic; they do not verify your actual balances, guardian numbers, staff access, or real conversations. The pilot needs two authorised staff and access to the centre's own environment. Do not enter a fabricated contact outcome or place a test call to a guardian.

## Before starting

- Arrange two named staff with **Payments: write**; optionally a third with **Payments: read**. Do not share logins. Have them use separate browser sessions/devices.
- A supervisor selects at least one genuinely owed student, one shared guardian number with two students, and one missing/invalid-number student if present. Use only internal student references in the pilot record; do not copy names, numbers, contact notes, or screenshots containing private details into tickets or this document.
- Reconcile three representative live balances against valid monthly receipts, waivers, and held-month rules. Stop the pilot and report a mismatch instead of quoting a questionable balance to a guardian.
- Conduct coordination checks at a quiet time. Claims last 15 minutes; release each test claim promptly. **Do not record an outcome unless an actual conversation or attempted call occurred.** Never use the unfiltered dues page's SMS controls as part of this pilot.

## Staff checklist

| Check | What staff should observe | Result / non-personal note |
| --- | --- | --- |
| Queue | Overview previews four cards; Today's dues worklist contains all due cards. Scheduled follow-ups are absent until due. Shared valid numbers appear once, with separate student amounts and last contact details. Missing or invalid numbers appear individually in **Needs phone correction** with no call, chat, claim, or outcome action; only Students: write staff get a direct edit link. | ☐ Pass ☐ Issue |
| First claim | Staff A presses **Start calling** on a chosen card. A sees Call/WhatsApp, Record outcome, their name, and a countdown. | ☐ Pass ☐ Issue |
| Concurrent view | Staff B opens or returns to the tab. B sees A's name/countdown but no call links, renewal, or outcome form for that card. A different number remains claimable by B. | ☐ Pass ☐ Issue |
| Renewal | A presses **Renew 15 min** before expiry. Countdown increases toward 15 minutes; B is still blocked. | ☐ Pass ☐ Issue |
| Handoff | A presses **Release call** without saving. On tab return (or within about 30 seconds), B sees a free card and can claim it. B releases promptly. No contact history, payment, or message should have been created. | ☐ Pass ☐ Issue |
| Genuine outcome only | If staff actually contact a guardian, the claimant explicitly selects **only** the students discussed, records the true outcome and next date, and saves. The claim clears. Each selected student gains their own last-contact entry; unselected siblings do not. | ☐ Pass ☐ Issue ☐ Not applicable |
| Later reminder | On the selected next day, confirm the still-unpaid student reappears. A fully paid or waived debt disappears without deleting its contact history. Contact alone does not change the balance or issue a receipt. | ☐ Pass ☐ Issue ☐ Awaiting date |
| Read-only access | Payments-read staff can review the queue but cannot claim, renew, release, or record an outcome. | ☐ Pass ☐ Issue ☐ Not tested |
| Privacy and messaging | Internal card links contain no phone number; WhatsApp has no prefilled demand. No mass SMS is sent by queue viewing, claiming, renewal, release, or saving contact. | ☐ Pass ☐ Issue |

**Expiry:** An abandoned claim expires after 15 minutes; another writer can then claim the card. Test expiry on a disposable/staging database or rely on the existing automated expiry/reclaim test; do not deliberately hold up a live queue for 15 minutes just to watch it expire.

## Sign-off

Record the pilot date, environment (production or staging), staff initials, the internal reference for the checked cases, and any issue/ticket IDs in the centre's approved private channel. Do not paste personal data or account credentials here. The pilot is complete only after the staff have filled in the results above and a supervisor has reviewed balance discrepancies and any failed checks.
