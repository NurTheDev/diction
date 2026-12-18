# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Office staff and the owner (admin dashboard):** run the centre day to day: collect monthly fees, check dues, enrol students, manage classes, batches, routines and exams, follow up leads, send SMS. They use it equally on an office desktop/laptop and on phones.
- **Students, parents and teachers (portals):** students check routine, results, fees and study material; parents follow their linked children; teachers see assigned work, routine and enter marks.
- **Public visitors (website):** parents comparing coaching centres for their child, and students choosing for themselves. Parents decide; students influence.

## Product Purpose

The one system Diction Coaching Center (Dhaka, est. 2011) runs on: public website, admin dashboard and three portals. Success is staff finishing daily money and student work quickly without mistakes, and families trusting the centre enough to enrol.

## Positioning

A real, long-running local coaching centre with its own records, teachers, results and routine, not a generic course platform. Bangla-first, built around how a Dhaka coaching centre actually works (monthly fees, batches, model tests, SMS to guardians).

## Operating Context

Front-desk fee collection with receipts, due lists printed or exported to Excel, month-end snapshots, spreadsheet imports, SMS to guardians, exam routine and marks entry, lecture sheets and practice tests. Used in Bangla and English.

## Capabilities and Constraints

- Bilingual: Bangla primary, English secondary; every string exists in both.
- Money is integer Taka; dates in Asia/Dhaka.
- No hard deletes (recycle bin); every feature must be kept.
- Self-hosted fonts only; no CDN.
- Next.js App Router, Tailwind 4, plain CSS partials in `src/styles`.

## Brand Commitments

- Name: Diction Coaching Center / ডিকশন কোচিং সেন্টার. Tagline "Learning today, leading tomorrow".
- Logo: a school crest (`public/brand/logo.png`): red ring and lettering, green laurel wreath, navy "Est : 2011" ribbon, open book with pen. The crest's navy, red and green are the brand identity.
- Must not feel like a generic tech startup, and must not feel playful or childish.

## Evidence on Hand

Logo, classroom and student photos and illustrations in `public/brand/`. Real teachers, courses, results and achievements live in the database; no testimonials or statistics may be invented.

## Product Principles

1. Daily money work first: fees and dues must be fast and impossible to misread.
2. Bangla is a first-class script, never an afterthought in layout or type.
3. Trust over flash: a 15-year institution, shown with real records.
4. Every feature stays; redesign changes how things look and feel, not what they do.

## Accessibility & Inclusion

Readable on low-end Android phones and office monitors; large touch targets; reduced-motion respected; Bangla digits and dates throughout.
