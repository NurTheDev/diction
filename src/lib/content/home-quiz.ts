/** The right letter of each front-page question; the texts are `homeStart.quiz.q1`… in both languages. */
export const QUIZ_RIGHT=['b','a','c','d','b','a','c','b','d','a','c','b'] as const;
export const QUIZ_LETTERS=['a','b','c','d'] as const;

/** Everybody sees the same question on one Dhaka day, and another one tomorrow. */
export const quizOfDay=(now:Date=new Date()):number=>Math.floor((now.getTime()+6*3_600_000)/86_400_000)%QUIZ_RIGHT.length;
