"use client";

import {
  BookOpenCheck,
  Calculator,
  GraduationCap,
  Languages,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

export const AI_STARTER_EVENT = "diction:ai-starter";

const STARTERS = [
  { key: "starterConcept", icon: BookOpenCheck },
  { key: "starterMath", icon: Calculator },
  { key: "starterEnglish", icon: Languages },
  { key: "starterCenter", icon: GraduationCap },
] as const satisfies readonly { key: string; icon: LucideIcon }[];

/** Fills (never auto-sends) the public assistant textarea so the visitor reviews the prompt first. */
export function AssistantStarters({ enabled }: { enabled: boolean }) {
  const pub = useTranslations("publicPages.assistant");
  return (
    <div className="ai-starter-list">
      {STARTERS.map(({ key, icon: Icon }) => (
        <button
          key={key}
          type="button"
          className="ai-starter"
          data-ai-starter={key}
          disabled={!enabled}
          onClick={() => {
            window.dispatchEvent(
              new CustomEvent<string>(AI_STARTER_EVENT, {
                detail: pub(`${key}Prompt`),
              }),
            );
          }}>
          <span className="ai-starter-icon" aria-hidden="true">
            <Icon size={17} />
          </span>
          <span>{pub(key)}</span>
          <ChevronRight size={15} aria-hidden="true" className="ai-starter-go" />
        </button>
      ))}
    </div>
  );
}
