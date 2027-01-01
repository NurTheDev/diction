/** The cards an admin may keep on their own home page. "Do next" is not one of them: it is always there. */
export const HOME_CARDS=['trial','numbers','classes','exams','dues','work','requests','feeYear','site'] as const;
export type HomeCard=typeof HOME_CARDS[number];
/** What an admin who never changed anything sees; every other card repeats a page of its own. */
export const USUAL_HOME:readonly HomeCard[]=['trial','numbers','classes','exams'];

/** The saved choice, in its order, without cards that no longer exist or that this person may not see. */
export function homeCards(saved:readonly string[]|undefined|null,may:(card:HomeCard)=>boolean=()=>true):HomeCard[]{
  return [...new Set(saved||USUAL_HOME)].filter((card):card is HomeCard=>HOME_CARDS.includes(card as HomeCard)&&may(card as HomeCard));
}
