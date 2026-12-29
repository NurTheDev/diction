import bn from "@/messages/bn.json";
import en from "@/messages/en.json";
import { formatDigits } from "@/lib/admin/format";
import { defaultCards, type ExamDays, type HomeCards } from "./home-season";

/** The cards of a site whose owner has not saved any yet, in both languages. */
export const usualCards = (days: ExamDays): HomeCards => defaultCards(days, (exam, year) => ({
  title: { bn: bn.homeStart.season[exam].replace("{year}", formatDigits(year, "bn")), en: en.homeStart.season[exam].replace("{year}", year) },
  text: { bn: bn.homeStart.season.starts, en: en.homeStart.season.starts },
  button: { bn: bn.homeStart.season.model, en: en.homeStart.season.model },
}));
