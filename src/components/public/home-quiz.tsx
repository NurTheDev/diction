"use client";

import { useEffect, useState } from "react";
import { Check, Flame, MessageCircle, X } from "lucide-react";
import { nextStreak, type QuizLevel, type Streak } from "@/lib/content/home-quiz";

export type QuizQuestion = { ask: string; options: string[]; right: number; why: string };
type Words = { right: string; wrong: string; next: string; level: string; streak: string; share: string; shareText: string };
const KEY = "diction-quiz";

/** One question a day for the visitor's own class; a tap shows the answer and the reason, and there is always another one. */
export function HomeQuizCard({ levels, today, words, link, locale }: {
  levels: { key: QuizLevel; name: string; questions: QuizQuestion[] }[];
  today: number;
  words: Words;
  link: string;
  locale: string;
}) {
  const [level, setLevel] = useState<QuizLevel>("middle");
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [streak, setStreak] = useState<Streak | null>(null);
  // Kept in this browser only: which class, and how many days in a row.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "{}") as { level?: QuizLevel; streak?: Streak };
      if (levels.some((row) => row.key === saved.level)) setLevel(saved.level!);
      if (saved.streak && saved.streak.day >= today - 1 && saved.streak.days > 0) setStreak(saved.streak);
    } catch { /* a private window simply starts fresh */ }
  }, [levels, today]);
  const save = (next: { level: QuizLevel; streak: Streak | null }) => { try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* the quiz works without it */ } };
  const { questions } = levels.find((row) => row.key === level)!;
  const { ask, options, right, why } = questions[(today + step) % questions.length];
  const number = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en");
  const answer = (i: number) => {
    if (picked !== null) return;
    const grown = nextStreak(streak, today);
    setPicked(i); setStreak(grown); save({ level, streak: grown });
  };
  const choose = (key: QuizLevel) => { setLevel(key); setStep(0); setPicked(null); save({ level: key, streak }); };
  return (
    <div className="quiz-card" data-home-quiz>
      <div className="quiz-top">
        <div className="quiz-levels" role="group" aria-label={words.level}>
          {levels.map(({ key, name }) => <button key={key} type="button" aria-pressed={key === level} data-quiz-level={key} onClick={() => choose(key)}>{name}</button>)}
        </div>
        {streak && <span className="quiz-streak" data-quiz-streak={streak.days}><Flame size={19} aria-hidden="true" />{words.streak.replace("{count}", number.format(streak.days))}</span>}
      </div>
      <h3 id="home-quiz-ask">{ask}</h3>
      <div className="quiz-options" role="group" aria-labelledby="home-quiz-ask">
        {options.map((option, i) => {
          const mark = picked === null ? undefined : i === right ? "right" : i === picked ? "wrong" : "rest";
          return (
            <button key={`${level}-${step}-${i}`} type="button" data-mark={mark} aria-pressed={picked === i} aria-disabled={picked !== null} onClick={() => answer(i)}>
              {option}
              {mark === "right" && <Check size={20} aria-hidden="true" />}
              {mark === "wrong" && <X size={20} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <div className="quiz-answer" role="status">
        {picked !== null && (
          <p data-quiz-answer={picked === right ? "right" : "wrong"}>
            <strong>{picked === right ? words.right : words.wrong}</strong> {why}
          </p>
        )}
      </div>
      {picked !== null && (
        <div className="quiz-after">
          <button type="button" className="text-link" data-quiz-next onClick={() => { setStep(step + 1); setPicked(null); }}>{words.next}</button>
          <a className="text-link" data-quiz-share target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${ask}\n${words.shareText}\n${link}`)}`}><MessageCircle size={17} aria-hidden="true" /> {words.share}</a>
        </div>
      )}
    </div>
  );
}
