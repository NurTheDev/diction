import type { PolicyKey } from '@/lib/content/policy-text';
// i18n-scan-allow-start — draft site content for the owner to read, change and publish; it is stored text, not interface text.
/** What this site really does (2026-12), written for families. Shown to an admin only, until the owner publishes a text of their own. */
export const POLICY_DRAFTS: Record<PolicyKey, { bn: string; en: string }> = {
  privacy: {
    bn: `ডিকশন কোচিং সেন্টার আপনার ও আপনার সন্তানের তথ্য যত্ন করে রাখে। কোন তথ্য নিই, কেন নিই আর কে দেখতে পায়, এখানে সহজ ভাষায় লেখা আছে।

## কোন তথ্য নিই
- ফ্রি ক্লাস, ভর্তি বা যোগাযোগের ফরমে আপনি যা লেখেন: শিক্ষার্থীর নাম, শ্রেণি, স্কুল, অভিভাবকের নাম ও মোবাইল নম্বর
- ভর্তির পরে: উপস্থিতি, পরীক্ষার নম্বর, হোমওয়ার্ক, শিক্ষকের মন্তব্য, বেতন ও রসিদ
- লগইনের সময়: কখন, কোন ধরনের ফোন বা কম্পিউটার থেকে ঢোকা হয়েছে (অ্যাকাউন্ট নিরাপদ রাখতে, ১৮০ দিন রাখা হয়)

## কেন নিই
- ক্লাস, পরীক্ষা ও ফলাফলের কাজ চালাতে
- অভিভাবককে উপস্থিতি, ফলাফল, বেতন ও নোটিশের খবর দিতে
- আপনি জানতে চাইলে ফোন বা মেসেজে উত্তর দিতে

## কে দেখতে পায়
- অভিভাবক শুধু নিজের সন্তানের তথ্য দেখেন, শিক্ষার্থী শুধু নিজের
- শিক্ষক শুধু নিজের ক্লাসের যা দরকার তা দেখেন
- আমরা কারও তথ্য বিক্রি করি না

## ছবি ও সাফল্যের খবর
শিক্ষার্থীর ছবি বা নাম ওয়েবসাইটে দেওয়ার আগে অভিভাবকের অনুমতি নিই। পরে মত বদলালে জানাবেন, আমরা সরিয়ে দেব।

## যাদের সেবা ব্যবহার করি
ওয়েবসাইট চালাতে, তথ্য ও ছবি রাখতে, এসএমএস, ইমেইল ও নোটিফিকেশন পাঠাতে এবং এআই সহায়কের উত্তর দিতে আমরা অন্য প্রতিষ্ঠানের সেবা ব্যবহার করি। তাদের কিছু সার্ভার বাংলাদেশের বাইরে।

## ফেসবুক ও কুকি
লগইন মনে রাখতে কুকি ব্যবহার হয়। ওয়েবসাইটের খোলা পাতাগুলোতে ফেসবুকের পিক্সেল আছে; কেউ পাতাটি দেখলে ফেসবুক তা জানতে পারে, এতে আমরা বিজ্ঞাপনের ফল বুঝি। লগইনের পরের কোনো পাতায় এটি নেই।

## এআই সহায়ক
এআই-কে প্রশ্ন করার সময় নাম, ফোন নম্বর বা ঠিকানা লিখবেন না।

## আপনার অধিকার
নিজের বা সন্তানের তথ্য দেখতে, ভুল ঠিক করতে বা মুছে ফেলার অনুরোধ করতে আমাদের ফোন বা ইমেইল করুন। হিসাবের রসিদ আইন ও হিসাবের প্রয়োজনে রেখে দিতে হতে পারে।

## পরিবর্তন
এই নীতি বদলালে এই পাতাতেই নতুন লেখা ও তারিখ দেওয়া হবে।`,
    en: `Diction Coaching Center looks after your information and your child's with care. This page says in plain words what we collect, why, and who can see it.

## What we collect
- What you write in the free class, admission or contact form: the student's name, class and school, the guardian's name and mobile number
- After admission: attendance, exam marks, homework, teachers' comments, fees and receipts
- At sign-in: when, and from what kind of phone or computer (to keep the account safe, kept for 180 days)

## Why
- To run classes, exams and results
- To tell guardians about attendance, results, fees and notices
- To answer by phone or message when you ask us something

## Who can see it
- A guardian sees only their own child, a student only themself
- A teacher sees only what their own classes need
- We never sell anybody's information

## Photos and good results
We ask a guardian before a student's photo or name goes on the website. If you change your mind, tell us and we will take it down.

## Services we use
Other companies help us run the website, keep data and pictures, send SMS, email and notifications, and answer in the AI helper. Some of their servers are outside Bangladesh.

## Facebook and cookies
A cookie remembers your sign-in. The open pages of the website carry the Facebook pixel: Facebook learns that a page was viewed, which tells us how our advertisements do. No page behind a sign-in has it.

## The AI helper
Please do not write names, phone numbers or addresses when you ask the AI.

## Your rights
Call or email us to see your information or your child's, to correct it or to ask for it to be removed. Receipts may have to be kept for the accounts and the law.

## Changes
When this policy changes, the new text and its date appear on this page.`,
  },
  terms: {
    bn: `ডিকশন কোচিং সেন্টারের ওয়েবসাইট ব্যবহার করলে নিচের কথাগুলো মেনে চলতে হবে।

## লগইন
- প্রত্যেকের লগইন নিজের। পাসওয়ার্ড কাউকে দেবেন না
- অন্য কেউ আপনার লগইন ব্যবহার করছে মনে হলে সঙ্গে সঙ্গে অফিসে জানান
- অন্যের তথ্য দেখার চেষ্টা করলে লগইন বন্ধ করা হতে পারে

## ভর্তি ও ফ্রি ক্লাস
অনলাইনে ফরম পাঠালেই ভর্তি হয়ে যায় না। অফিস ফোন করে নিশ্চিত করার পর ভর্তি বা ফ্রি ক্লাসের দিন ঠিক হয়।

## বেতন
বেতনের পরিমাণ, শেষ তারিখ ও ফেরতের নিয়ম ভর্তির সময় অফিস থেকে জেনে নিন। ওয়েবসাইটের হিসাবে ভুল দেখলে রসিদ নিয়ে অফিসে জানান, আমরা মিলিয়ে ঠিক করে দেব।

## ফলাফল ও রুটিন
ফলাফল ও রুটিন যত্ন করে দেওয়া হয়, তবু ভুল হতে পারে। দরকারে অফিস তা সংশোধন করতে পারে।

## এআই সহায়ক
এআই-এর উত্তর ভুল হতে পারে। পরীক্ষা বা জরুরি সিদ্ধান্তের আগে শিক্ষকের সঙ্গে মিলিয়ে নেবে।

## নোট, শিট ও ছবি
লেকচার শিট, প্রশ্ন, ভিডিও ও ছবি শুধু নিজের পড়ার জন্য। অনুমতি ছাড়া বিক্রি বা অন্য কোথাও প্রকাশ করা যাবে না।

## অন্য ওয়েবসাইটের লিঙ্ক
ইউটিউব, ফেসবুক বা অন্য সাইটের লিঙ্কে গেলে সেখানকার নিয়ম চলবে।

## পরিবর্তন ও যোগাযোগ
নিয়ম বদলালে এই পাতায় তারিখসহ লেখা থাকবে। প্রশ্ন থাকলে অফিসে ফোন করুন।`,
    en: `By using the website of Diction Coaching Center you agree to the following.

## Sign-in
- Every login belongs to one person. Do not give your password to anybody
- If you think somebody else uses your login, tell the office at once
- A login may be closed when somebody tries to see other people's information

## Admission and free classes
Sending a form online is not yet an admission. The office calls you to confirm the admission or the day of the free class.

## Fees
Please ask the office about the fee, the last date and refunds when you join. If the account on the website looks wrong, bring the receipt and we will check and correct it.

## Results and routines
We prepare results and routines with care, but mistakes can happen, and the office may correct them.

## The AI helper
The AI can be wrong. Check with a teacher before an exam or an important decision.

## Notes, sheets and pictures
Lecture sheets, questions, videos and pictures are for your own study. They may not be sold or published elsewhere without permission.

## Links to other websites
On YouTube, Facebook and other sites their own rules apply.

## Changes and contact
When these terms change, the new text and its date appear here. Please call the office with any question.`,
  },
};
// i18n-scan-allow-end
