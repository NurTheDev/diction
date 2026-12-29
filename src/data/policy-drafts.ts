import type { PolicyKey } from '@/lib/content/policy-text';
// i18n-scan-allow-start — draft site content for the owner to read, change and publish; it is stored text, not interface text.
/**
 * What this site really does (checked against the code, 2026-12), written for families. Shown to an admin only, until the
 * owner publishes a text of their own. The day counts are those of the code: LoginEvent 180, recycle bin 30, PageView 13
 * months, logs 12 months and removed students 365 days (the last two are settings).
 */
export const POLICY_DRAFTS: Record<PolicyKey, { bn: string; en: string }> = {
  privacy: {
    bn: `ডিকশন কোচিং সেন্টার আপনার ও আপনার সন্তানের তথ্য যত্ন করে রাখে। আমরা কোন তথ্য নিই, কেন নিই, কে দেখতে পায়, কত দিন রাখি আর আপনি কী কী চাইতে পারেন, এখানে সহজ ভাষায় লেখা আছে।

## ১. কোন তথ্য নিই
ওয়েবসাইটের ফরম থেকে:
- ফ্রি ক্লাসের ফরম: শিক্ষার্থীর নাম, শ্রেণি, মোবাইল নম্বর এবং আপনি যা লেখেন
- ভর্তির ফরম: শিক্ষার্থীর নাম, জন্মতারিখ, লিঙ্গ, শ্রেণি, স্কুল, আগের ফলাফল; অভিভাবকের নাম, সম্পর্ক, মোবাইল, হোয়াটসঅ্যাপ ও ইমেইল; পছন্দের কোর্স ও সময়
- যোগাযোগের ফরম: নাম, ফোন বা ইমেইল এবং আপনার বার্তা

ভর্তির পরে:
- উপস্থিতি, ছুটির কারণ, পরীক্ষার নম্বর, হোমওয়ার্ক, শিক্ষকের মন্তব্য
- বেতন, জমার হিসাব ও রসিদ
- ঠিকানা, আর দরকার হলে শিক্ষার্থীর ছবি
- আপনার সঙ্গে ফোনে কথার ছোট নোট, যাতে একই কথা বারবার জিজ্ঞেস করতে না হয়

লগইনের সময়:
- কখন, কোন ধরনের ফোন বা কম্পিউটার থেকে ঢোকা হয়েছে, আর ইন্টারনেট ঠিকানার প্রথম অংশ। অচেনা কেউ ঢুকলে যেন ধরা যায়, সেজন্য এটি রাখা হয়

ওয়েবসাইট থেকে আমরা ব্যাংক, কার্ড বা বিকাশের পিন নিই না। কেউ আমাদের নামে পিন বা পাসওয়ার্ড চাইলে দেবেন না, অফিসে জানান।

## ২. কেন নিই
- ভর্তি, ক্লাস, পরীক্ষা ও ফলাফলের কাজ চালাতে
- অভিভাবককে উপস্থিতি, ফলাফল, বেতন, রুটিন ও নোটিশ জানাতে
- আপনি কিছু জানতে চাইলে উত্তর দিতে
- বেতনের সঠিক হিসাব রাখতে
- লগইন নিরাপদ রাখতে

এর বাইরে অন্য কাজে ব্যবহার করতে হলে আগে আপনাকে জানাব।

## ৩. ১৮ বছরের কম বয়সী শিক্ষার্থী
আমাদের বেশির ভাগ শিক্ষার্থীর বয়স ১৮ বছরের কম। তাই ভর্তি বা ফ্রি ক্লাসের ফরম অভিভাবক নিজে পূরণ করবেন, অথবা শিক্ষার্থী অভিভাবকের অনুমতি নিয়ে পূরণ করবে। অনুমতি ছাড়া কোনো শিশুর তথ্য এসেছে জানতে পারলে আমরা তা মুছে দেব।

## ৪. কে দেখতে পায়
- অভিভাবক শুধু নিজের সন্তানের তথ্য দেখেন
- শিক্ষার্থী শুধু নিজের তথ্য দেখে
- শিক্ষক নিজের ক্লাসের পড়াশোনার তথ্য দেখেন; অভিভাবকের ফোন নম্বর দেখেন শুধু যাঁকে সেই অনুমতি দেওয়া হয়েছে
- অফিস নিজের কাজের জন্য যা দরকার তা দেখে
- পরামর্শ বা অভিযোগ বাক্সের লেখা শুধু মালিকের (সুপার অ্যাডমিন) অ্যাকাউন্ট থেকে পড়া যায়; নাম না দিলে কে লিখেছেন তা আমরাও জানতে পারি না
- রসিদ যাচাইয়ের পাতায় রসিদ নম্বর ও গোপন কোড দিলে শিক্ষার্থীর নামের প্রথম অংশ, শ্রেণি, তারিখ ও টাকা দেখা যায়। তাই রসিদ যত্নে রাখুন

আমরা কারও তথ্য বিক্রি করি না। আইন অনুযায়ী বাধ্য হলে তবেই সরকারি কর্তৃপক্ষকে তথ্য দিই।

## ৫. ছবি ও সাফল্যের খবর
শিক্ষার্থীর ছবি, নাম বা ফলাফল ওয়েবসাইট বা ফেসবুকে দেওয়ার আগে অভিভাবকের অনুমতি নিই। পরে মত বদলালে জানাবেন, আমরা আমাদের পাতা থেকে সরিয়ে দেব। অন্য কেউ আগেই শেয়ার করে থাকলে সেটি আমরা মুছতে পারি না।

## ৬. যাদের সেবা ব্যবহার করি
কাজ চালাতে কিছু তথ্য এই ধরনের প্রতিষ্ঠানের কাছে যায়। যার যতটুকু দরকার, ততটুকুই দেওয়া হয়:
- ওয়েবসাইট, তথ্য ও ছবি রাখার সেবা: ভার্সেল, মঙ্গোডিবি, ক্লাউডিনারি
- ব্যাকআপ: গুগল ড্রাইভ বা ক্লাউডিনারি; ফাইলগুলো তালাবদ্ধ (এনক্রিপ্ট) করে রাখা হয়
- এসএমএস পাঠানোর সেবা: শুধু মোবাইল নম্বর ও বার্তাটি
- ইমেইল পাঠানোর সেবা: শুধু ইমেইল ঠিকানা ও চিঠিটি
- নোটিফিকেশন: আপনি চালু করলে আপনার ব্রাউজারের কোম্পানির মাধ্যমে আসে
- সাইটে ত্রুটি হলে তা জানার সেবা

এদের কিছু সার্ভার বাংলাদেশের বাইরে।

হোয়াটসঅ্যাপ গ্রুপে যোগ দিলে গ্রুপের অন্যরা আপনার নম্বর দেখতে পান। যোগ দেওয়া আপনার ইচ্ছা; না দিলেও দরকারি খবর পাবেন।

## ৭. কুকি ও ফেসবুক পিক্সেল
- লগইন, ভাষা ও আপনার পছন্দ (যেমন ডার্ক মোড, বড় লেখা) মনে রাখতে আপনার ব্রাউজারে ছোট তথ্য রাখা হয়
- কোন পাতা কতবার দেখা হয়েছে তা আমরা গুনি, কিন্তু কে দেখেছেন তা রাখি না
- সবার জন্য খোলা পাতাগুলোতে ফেসবুকের (মেটা) পিক্সেল আছে। পাতা দেখলে ফেসবুক সেই পাতার ঠিকানা, আপনার ব্রাউজারের তথ্য ও ইন্টারনেট ঠিকানা পায়, আর আপনাকে চিনতেও পারে। এতে আমরা বিজ্ঞাপনের ফল বুঝি। ফরমে যা লেখেন তা ফেসবুকে পাঠানো হয় না
- লগইনের পরের কোনো পাতায় পিক্সেল নেই

পিক্সেল না চাইলে ফেসবুকের সেটিংসে "Your activity off Meta technologies" বন্ধ করতে পারেন, অথবা ব্রাউজারে ট্র্যাকিং আটকে দিতে পারেন। সাইট ঠিকই চলবে।

ইউটিউবের ভিডিও বা গুগল ম্যাপ খুললে তাদের নিজের নিয়ম চলে।

## ৮. এআই সহায়ক
আপনি যা লেখেন তা উত্তর বানানোর জন্য একটি এআই সেবার কাছে যায় (যেমন গুগল)। লগইন করা শিক্ষার্থীর ক্ষেত্রে শ্রেণিও জানানো হয়, নাম নয়। আমরা এই কথাবার্তা জমা রাখি না, তবে এআই কোম্পানি নিজের নিয়মে রাখতে পারে। তাই নাম, ফোন নম্বর, ঠিকানা বা পাসওয়ার্ড লিখবেন না।

## ৯. কত দিন রাখি
- শিক্ষার্থীর তথ্য: যত দিন পড়ে। চলে যাওয়ার পরে সাধারণত এক বছর চালু তালিকার বাইরে থাকে, তারপর মূল তালিকা থেকে মুছে তালাবদ্ধ পুরোনো ফাইলে রাখা হতে পারে, যাতে পরে সনদ বা হিসাব লাগলে দেওয়া যায়
- বেতনের হিসাব ও রসিদ: হিসাব ও আইনের জন্য যত দিন দরকার
- ভর্তি না হলে ফরমের তথ্য: যোগাযোগের কাজ শেষ হওয়া পর্যন্ত, অথবা আপনি মুছতে বলা পর্যন্ত
- লগইনের তথ্য: ১৮০ দিন
- এসএমএস পাঠানোর খাতা: সাধারণত ১২ মাস
- অফিসের মুছে ফেলা জিনিস: ৩০ দিন, ভুলে মুছলে ফেরানোর জন্য
- ব্যাকআপে পুরোনো তথ্য আরও কিছুদিন থাকতে পারে

## ১০. কীভাবে নিরাপদ রাখি
- পাসওয়ার্ড এমনভাবে রাখা হয় যে আমরাও তা পড়তে পারি না
- কর্মীরা নিজের কাজের বাইরে দেখতে পারেন না
- টাকা ও গুরুত্বপূর্ণ বদলের হিসাব লেখা থাকে

তবু কোনো ওয়েবসাইট শতভাগ নিরাপদ নয়। আপনার তথ্যে ক্ষতির মতো কিছু ঘটলে আমরা আপনাকে জানাব এবং আইনে যা করতে বলা আছে তা করব।

## ১১. আপনার অধিকার
নিজের বা সন্তানের জন্য আপনি চাইতে পারেন:
- আমাদের কাছে কী তথ্য আছে তার কপি
- ভুল তথ্য ঠিক করা
- তথ্য মুছে ফেলা
- দেওয়া অনুমতি ফিরিয়ে নেওয়া, যেমন ছবি বা মেসেজের অনুমতি
- কেন বা কার কাছে তথ্য গেছে তা জানা

নিচের ইমেইলে লিখুন বা অফিসে লিখিত আবেদন দিন। তথ্য যেন ভুল মানুষের হাতে না যায়, সেজন্য আগে পরিচয় মিলিয়ে নেব। সাধারণত ৩০ দিনের মধ্যে উত্তর দেব। কোনো তথ্য আইন বা হিসাবের জন্য রাখতেই হলে কারণসহ জানাব।

অনুমতি ফিরিয়ে নিলে আগে করা কাজ বদলায় না। ক্লাস চালাতে যে তথ্য না হলেই নয়, তা মুছলে ভর্তি চালু রাখা সম্ভব না-ও হতে পারে।

## ১২. নীতি বদলালে
নতুন লেখা ও তারিখ এই পাতাতেই থাকবে। বড় কিছু বদলালে অভিভাবকদের নোটিশ দেব।`,
    en: `Diction Coaching Center looks after your information and your child's with care. This page says in plain words what we collect, why, who can see it, how long we keep it and what you can ask us to do.

## 1. What we collect
From the forms on the website:
- Free class form: the student's name, class, mobile number and anything you write
- Admission form: the student's name, date of birth, gender, class, school and last result; the guardian's name, relation, mobile, WhatsApp and email; the course and time you prefer
- Contact form: name, phone or email, and your message

After admission:
- Attendance, reasons for leave, exam marks, homework and teachers' comments
- Fees, payments and receipts
- Address and, when needed, the student's photo
- Short notes of phone calls with you, so that you are not asked the same thing again

At sign-in:
- When, from what kind of phone or computer, and the first part of the internet address. This helps us notice when a stranger gets in

The website never asks for a bank, card or bKash PIN. If anybody asks for a PIN or password in our name, do not give it, and tell the office.

## 2. Why
- To run admission, classes, exams and results
- To tell guardians about attendance, results, fees, routines and notices
- To answer when you ask us something
- To keep correct fee accounts
- To keep logins safe

We will tell you first before using the information for anything else.

## 3. Students under 18
Most of our students are under 18. A guardian should therefore fill in the admission or free class form, or the student should do it with a guardian's permission. If we learn that a child's information came without permission, we will delete it.

## 4. Who can see it
- A guardian sees only their own child
- A student sees only themself
- A teacher sees the study records of their own classes; only teachers given that permission see a guardian's phone number
- The office sees what its work needs
- Only the owner's (super admin) account can open the suggestion and complaint box; without a name, we cannot tell who wrote either
- The receipt check page shows the student's first name, class, date and amount to anyone who has both the receipt number and its secret code. Please keep your receipt safe

We never sell anybody's information. We give it to the authorities only when the law requires it.

## 5. Photos and good results
We ask a guardian before a student's photo, name or result goes on the website or Facebook. If you change your mind, tell us and we will take it off our pages. We cannot remove copies that other people have already shared.

## 6. Services we use
Some information goes to companies like these so that we can do our work. Each gets only what it needs:
- Hosting for the website, data and pictures: Vercel, MongoDB, Cloudinary
- Backup: Google Drive or Cloudinary; the files are locked (encrypted)
- The SMS service: only the mobile number and the message
- The email service: only the email address and the letter
- Notifications: if you turn them on, they come through the company that makes your browser
- A service that reports errors on the site

Some of their servers are outside Bangladesh.

If you join a WhatsApp group, the other members can see your number. Joining is your choice; you will get important news without it too.

## 7. Cookies and the Facebook pixel
- Your browser keeps small notes to remember your sign-in, language and choices such as dark mode or bigger text
- We count how often a page is viewed, but not who viewed it
- The open pages of the website carry the Facebook (Meta) pixel. When you view one, Facebook gets the address of the page, details of your browser and your internet address, and may recognise you. This tells us how our advertisements do. What you write in a form is not sent to Facebook
- No page behind a sign-in has the pixel

If you do not want the pixel, turn off "Your activity off Meta technologies" in your Facebook settings, or block tracking in your browser. The site will still work.

When you open a YouTube video or Google Maps, their own rules apply.

## 8. The AI helper
What you write goes to an AI service (such as Google) to make the answer. For a signed-in student it is also told the class, but not the name. We do not store these chats, but the AI company may keep them under its own rules. Please do not write names, phone numbers, addresses or passwords.

## 9. How long we keep it
- Student records: as long as the student studies here. After they leave, usually one year outside the active list; then they are removed from the main list and may be kept in a locked archive file, in case a certificate or an account is needed later
- Fee accounts and receipts: as long as accounting and the law need
- Forms that did not lead to admission: until we have finished contacting you, or until you ask us to delete them
- Sign-in records: 180 days
- The log of sent SMS: usually 12 months
- Things deleted by the office: 30 days, so that a mistake can be undone
- Older information may stay in backups a little longer

## 10. How we keep it safe
- Passwords are stored so that even we cannot read them
- Staff cannot open what is outside their work
- Payments and important changes are logged

Still, no website is one hundred percent safe. If something happens that could harm you, we will tell you and do what the law asks.

## 11. Your rights
For yourself or your child, you can ask us:
- For a copy of the information we have
- To correct a mistake
- To delete information
- To take back a permission, for example for a photo or for messages
- Why we hold it and who received it

Write to the email below or give the office a written request. We will check who you are first, so that the information does not reach the wrong person. We usually answer within 30 days. If something has to be kept for the law or the accounts, we will tell you why.

Taking back a permission does not change what was done before. If you ask us to delete information that classes cannot run without, we may not be able to continue the admission.

## 12. When this policy changes
The new text and its date will be on this page. If something important changes, we will send guardians a notice.`,
  },
  terms: {
    bn: `এই ওয়েবসাইট বা আমাদের পোর্টাল ব্যবহার করলে আপনি নিচের নিয়মগুলো মেনে নিচ্ছেন। শিক্ষার্থীর বয়স ১৮ বছরের কম হলে অভিভাবক তার পক্ষে নিয়মগুলো মেনে নেবেন।

## ১. ভর্তি ও ফ্রি ক্লাস
- অনলাইনে ফরম পাঠালেই ভর্তি হয়ে যায় না। অফিস যোগাযোগ করে নিশ্চিত করার পর ভর্তি বা ফ্রি ক্লাসের দিন ঠিক হয়
- ফরমে সঠিক নাম, শ্রেণি ও চালু মোবাইল নম্বর দিন
- আসন খালি থাকা সাপেক্ষে ভর্তি নেওয়া হয়
- ফোন নম্বর বা ঠিকানা বদলালে অফিসে জানান, নইলে দরকারি খবর না-ও পেতে পারেন

## ২. বেতন
- বেতনের পরিমাণ, শেষ তারিখ ও ছাড়ের নিয়ম ভর্তির সময় অফিস থেকে জেনে নিন
- বেতন ফেরত পেতে হলে টাকা দেওয়ার ৭ দিনের মধ্যে এবং শিক্ষার্থীর ক্লাস শুরু হওয়ার আগে রসিদ নিয়ে অফিসে জানাতে হবে
- ক্লাস শুরু হয়ে গেলে বা ৭ দিন পার হলে বেতন ফেরত দেওয়া হয় না
- ভর্তি ফি ফেরতের নিয়ম ভর্তির সময় অফিস থেকে জেনে নিন
- টাকা দিলে সব সময় রসিদ নিন এবং রেখে দিন
- রসিদ আসল কি না, ওয়েবসাইটের রসিদ যাচাই পাতায় দেখা যায়
- হিসাবে ভুল দেখলে রসিদ নিয়ে অফিসে জানান, আমরা মিলিয়ে ঠিক করে দেব
- কিছুদিন না পড়লে বা ছেড়ে দিলে আগে অফিসে জানান, যাতে হিসাব ঠিক রাখা যায়

## ৩. লগইন ও পাসওয়ার্ড
- প্রত্যেকের লগইন নিজের। পাসওয়ার্ড কাউকে দেবেন না
- প্রথমবার ঢুকে নিজের পাসওয়ার্ড বানিয়ে নিন
- অন্য কেউ আপনার লগইন ব্যবহার করছে মনে হলে সঙ্গে সঙ্গে অফিসে জানান
- অফিস কখনো ফোনে আপনার পাসওয়ার্ড বা পিন চাইবে না
- কোচিং ছেড়ে দিলে লগইন বন্ধ করা হতে পারে

## ৪. যা করা যাবে না
- অন্যের তথ্য দেখার বা অন্যের নামে ঢোকার চেষ্টা
- মিথ্যা তথ্য, গালি, হুমকি বা কাউকে হেয় করা লেখা পাঠানো
- পরীক্ষায় নকল করা, বা পরীক্ষা শেষ হওয়ার আগে প্রশ্ন ছড়ানো
- ওয়েবসাইট নষ্ট করার বা অতিরিক্ত চাপ দেওয়ার চেষ্টা

এমন হলে আমরা আগে কথা বলব। গুরুতর হলে সঙ্গে সঙ্গে লগইন বন্ধ করতে পারি।

## ৫. ক্লাস, রুটিন ও উপস্থিতি
- দরকারে ক্লাসের দিন, সময়, রুম বা শিক্ষক বদলাতে পারে। বদলালে পোর্টাল, নোটিশ বা ফোনে জানানোর চেষ্টা করি
- শিক্ষার্থী আসতে না পারলে অভিভাবক আগে জানাবেন। অভিভাবক পোর্টাল থেকেও জানানো যায়
- ক্লাসে বা উপস্থিতিতে ভুল দেখলে অফিসে বলুন

## ৬. পরীক্ষা ও ফলাফল
- ফলাফল যত্ন করে দেওয়া হয়, তবু ভুল হতে পারে। ভুল পেলে জানান; অফিস যাচাই করে সংশোধন করবে
- মডেল টেস্ট ও অনলাইন অনুশীলন প্রস্তুতির জন্য। বোর্ড পরীক্ষায় একই প্রশ্ন আসবে বা নির্দিষ্ট ফল হবে, এমন কথা আমরা দিই না

## ৭. এআই সহায়ক
এআই-এর উত্তর ভুল হতে পারে। পরীক্ষা বা জরুরি সিদ্ধান্তের আগে শিক্ষকের সঙ্গে মিলিয়ে নিন। এআই-কে নাম, ফোন নম্বর বা পাসওয়ার্ড লিখবেন না।

## ৮. নোট, শিট, ভিডিও ও ছবি
লেকচার শিট, প্রশ্ন, ভিডিও, ছবি ও ওয়েবসাইটের লেখা নিজের পড়ার জন্য ব্যবহার করা যাবে। লিখিত অনুমতি ছাড়া বিক্রি করা, অন্য কোচিংয়ে ব্যবহার করা বা নিজের নামে প্রকাশ করা যাবে না। আমাদের নাম ও লোগোও অনুমতি ছাড়া ব্যবহার করা যাবে না।

## ৯. মেসেজ ও হোয়াটসঅ্যাপ গ্রুপ
- উপস্থিতি, ফলাফল, বেতন ও নোটিশের খবর এসএমএস, নোটিফিকেশন, হোয়াটসঅ্যাপ বা ফোনে আসতে পারে
- মেসেজ না চাইলে অফিসে জানান। তখন দরকারি খবর পোর্টালে নিজে দেখতে হবে
- ক্লাসের হোয়াটসঅ্যাপ গ্রুপ শুধু পড়াশোনার জন্য। বিজ্ঞাপন, গুজব বা কারও ব্যক্তিগত কথা দেওয়া যাবে না

## ১০. ওয়েবসাইট বন্ধ থাকলে
আমরা সাইট সব সময় চালু রাখার চেষ্টা করি। তবু মেরামত, বিদ্যুৎ বা ইন্টারনেটের সমস্যায় কিছু সময় বন্ধ থাকতে পারে। জরুরি দরকারে অফিসে ফোন করুন।

## ১১. অন্য ওয়েবসাইটের লিঙ্ক
ইউটিউব, ফেসবুক, হোয়াটসঅ্যাপ বা অন্য সাইটে গেলে সেখানকার নিয়ম চলবে। সেসব সাইটের লেখা বা কাজের দায় আমাদের নয়।

## ১২. আপনার তথ্য
আমরা কোন তথ্য নিই ও কীভাবে রাখি, তা গোপনীয়তা নীতির পাতায় লেখা আছে।

## ১৩. সমস্যা হলে
আগে অফিসে কথা বলুন, আমরা মিটিয়ে দেওয়ার চেষ্টা করব। অভিভাবক পোর্টাল থেকে সরাসরি মালিকের কাছেও পরামর্শ বা অভিযোগ পাঠাতে পারেন। এই নিয়মগুলো বাংলাদেশের আইন অনুযায়ী চলবে, আর আইনে পাওয়া আপনার কোনো অধিকার এতে কমে না।

## ১৪. নিয়ম বদলালে
নতুন নিয়ম ও তারিখ এই পাতায় থাকবে। বড় কিছু বদলালে নোটিশ দেব। প্রশ্ন থাকলে ওয়েবসাইটের নিচে দেওয়া নম্বরে ফোন করুন।`,
    en: `By using this website or our portals you agree to the rules below. If the student is under 18, a guardian agrees to them for the student.

## 1. Admission and free classes
- Sending a form online is not yet an admission. The office contacts you to confirm the admission or the day of the free class
- Give the correct name and class, and a mobile number that works
- Admission depends on a free seat
- Tell the office when your phone number or address changes, or you may miss important news

## 2. Fees
- Please ask the office about the fee, the last date and discounts when you join
- To get a fee back, tell the office within 7 days of paying and before the student's classes start, and bring the receipt
- Once classes have started, or after 7 days, the fee is not returned
- Please ask the office about refunds of the admission fee when you join
- Always take a receipt when you pay, and keep it
- You can check that a receipt is genuine on the receipt check page of the website
- If the account looks wrong, bring the receipt to the office and we will check and correct it
- Tell the office beforehand if the student will pause or leave, so that the account stays right

## 3. Login and password
- Every login belongs to one person. Do not give your password to anybody
- Make your own password when you sign in for the first time
- If you think somebody else uses your login, tell the office at once
- The office will never ask for your password or PIN by phone
- A login may be closed after the student leaves

## 4. What is not allowed
- Trying to see other people's information or to sign in as somebody else
- Sending false information, abuse, threats or words that shame somebody
- Cheating in an exam, or sharing the questions before the exam is over
- Trying to damage or overload the website

If this happens, we will talk to you first. In a serious case we may close the login at once.

## 5. Classes, routine and attendance
- The day, time, room or teacher of a class may change when needed. We try to tell you through the portal, a notice or a call
- If a student cannot come, the guardian should tell us beforehand. The guardian portal can be used for this
- If you see a mistake in a class or in the attendance, tell the office

## 6. Exams and results
- We prepare results with care, but mistakes can happen. Tell us, and the office will check and correct them
- Model tests and online practice are for preparation. We do not promise that the same questions will come in a board exam, or any certain result

## 7. The AI helper
The AI can be wrong. Check with a teacher before an exam or an important decision. Do not write names, phone numbers or passwords to the AI.

## 8. Notes, sheets, videos and pictures
You may use our lecture sheets, questions, videos, pictures and website text for your own study. Without written permission they may not be sold, used at another coaching center or published under another name. Our name and logo may not be used without permission either.

## 9. Messages and WhatsApp groups
- News about attendance, results, fees and notices may come by SMS, notification, WhatsApp or phone
- If you do not want messages, tell the office. You will then need to look in the portal for important news
- Class WhatsApp groups are for study only. No advertisements, rumours or private matters of other people

## 10. When the website is down
We try to keep the site running all the time. It may still be down for a while because of repairs, power or internet problems. Call the office when it is urgent.

## 11. Links to other websites
On YouTube, Facebook, WhatsApp and other sites their own rules apply. We are not responsible for what those sites say or do.

## 12. Your information
The privacy policy page says what we collect and how we keep it.

## 13. If there is a problem
Please talk to the office first; we will try to settle it. Guardians can also send a suggestion or complaint straight to the owner from their portal. These rules follow the law of Bangladesh, and they do not take away any right the law gives you.

## 14. When these terms change
The new rules and their date will be on this page. If something important changes, we will send a notice. If you have a question, call the number at the bottom of the website.`,
  },
};
// i18n-scan-allow-end
