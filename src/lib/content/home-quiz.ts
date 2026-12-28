/** The right letter of each front-page question; the texts are `homeStart.quiz.q1`… in both languages. */
export const QUIZ_RIGHT=['b','a','c','d','b','a','c','b','d','a','c','b', 'b','b','d','c', 'b','a','d','b','c','b','c','d'] as const;
export const QUIZ_LETTERS=['a','b','c','d'] as const;
/** Question numbers by the visitor's class: 4–5, 6–8, 9–12. Every question belongs to one of them. */
export const QUIZ_LEVELS={small:[2,3,8,11,13,14,15,16],middle:[1,4,5,6,7,9,10,12],big:[17,18,19,20,21,22,23,24]} as const;
export type QuizLevel=keyof typeof QUIZ_LEVELS;

/** The number of a Dhaka day: everybody sees the same question on one day, and another one tomorrow. */
export const quizDay=(now:Date=new Date()):number=>Math.floor((now.getTime()+6*3_600_000)/86_400_000);

export type Streak={day:number;days:number};
/** Answering on days in a row grows it; a missed day starts it again. The answer itself, right or wrong, does not matter. */
export const nextStreak=(old:Streak|null,today:number):Streak=>
  old?.day===today?old:{day:today,days:old?.day===today-1?old.days+1:1};
