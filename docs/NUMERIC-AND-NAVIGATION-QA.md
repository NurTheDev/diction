# Mobile numeric input and unsaved navigation check

Automated coverage: `npm run test:lead:screens` runs with a disposable database and Playwright Chromium in `.github/workflows/visitor-navigation.yml`. It checks Bangla digits in the visitor phone field and a native `type="number"` year field at a 360 px viewport (including a simulated rejected IME composition), plus the visitor leave dialog on links, code-driven search, Navigation API Back and legacy Back/Forward. A narrow viewport is **not** a physical mobile keyboard; passing CI does not prove Android/iOS keyboard behavior.

Before release, on a real Android device with a Bangla keyboard and an iPhone/iPad with a Bangla keyboard, use a **disposable account/test database**, not live visitor or payment data:

1. In Visitors, open New visitor, enter `০১৭১২৩৪৫৬৭৮` in Phone. The field should show `01712345678`, and the saved test visitor should retain that number. Paste Bangla digits and try replacing a selected middle digit; the cursor should not jump or duplicate a digit.
2. In Admin → Reports → Year, clear the native number input and enter `২০২৬` using the on-screen keyboard. Verify the field contains `2026`, paste `২০২৬`, then replace a selected digit; confirm the report opens for the intended year. Repeat on any teacher payment amount/year field accessible in the test environment.
3. In a visitor New form, type a draft. Try Back, Forward, a sidebar link and a name search. Each should ask *only on leave*, Stay should retain the draft, Leave should navigate; a successfully saved visitor should not warn. Repeat in Safari/Firefox or a browser without Navigation API if available.

Record the device, OS, browser version, keyboard, exact input method, expected/actual value and a screenshot for any failure. Do not mark physical-device entry or browsers without Navigation API as verified solely from CI.
