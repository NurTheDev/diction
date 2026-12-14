# Dues collection follow-ups

The existing overdue list remains the source of balances. The follow-up control beside a student records an outcome (promised to pay, could not reach, disputed amount, or contact later), a future Dhaka day, and an optional short note. A dispute requires a reason. The last contact is visible on the list; the form is available only to staff with **Payments: write**. Staff with **Payments: read** may see it without saving. Other roles cannot open the dues page.

Overview shows only saved follow-ups due today or already overdue. Its count and the filtered dues-list link are checked against **live** unpaid months. A receipt or waiver that clears those months removes the prompt without deleting the historical contact note; an unrelated later debt does not inherit the old reminder. Earlier arrears of a held student remain visible to staff, but the existing SMS pipeline excludes held students from fee demands.

Recording contact never writes a payment, marks one as paid, starts an automatic family message, or turns on the existing optional monthly auto-SMS setting. The filtered follow-up view deliberately does not offer the class-wide SMS button, since it would target more people than the filtered list. For family communication, use the existing SMS preview from the unfiltered class dues screen with its consent, quiet-hours, deduplication, and skip rules. Actual money received must be entered separately with a receipt.

Contact notes (last 30 per student), outcome, next day, staff ID and associated unpaid months are stored in `CenterDueFollowUp`, without cached balances or phone numbers. They are included in Super Admin backup exports. Avoid sensitive details in free-text notes.
