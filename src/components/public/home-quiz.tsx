"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";

export type QuizQuestion = { ask: string; options: string[]; right: number; why: string };

/** One question a day; a tap shows the answer and the reason, and there is always another one. */
export function HomeQuizCard({ questions, first, words }: {
  questions: QuizQuestion[];
  first: number;
  words: { right: string; wrong: string; next: string };
}) {
  const [at, setAt] = useState(first);
  const [picked, setPicked] = useState<number | null>(null);
  const { ask, options, right, why } = questions[at];
  return (
    <div className="quiz-card" data-home-quiz>
      <h3 id="home-quiz-ask">{ask}</h3>
      <div className="quiz-options" role="group" aria-labelledby="home-quiz-ask">
        {options.map((option, i) => {
          const mark = picked === null ? undefined : i === right ? "right" : i === picked ? "wrong" : "rest";
          return (
            <button key={`${at}-${i}`} type="button" data-mark={mark} aria-pressed={picked === i} aria-disabled={picked !== null} onClick={() => picked === null && setPicked(i)}>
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
        <button type="button" className="text-link" data-quiz-next onClick={() => { setAt((at + 1) % questions.length); setPicked(null); }}>
          {words.next}
        </button>
      )}
    </div>
  );
}
