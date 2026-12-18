import { Link } from "@/i18n/navigation";
import {
  BookOpen,
  ChevronRight,
  GraduationCap,
  Target,
  type LucideIcon,
} from "lucide-react";

/** Shared illustrated public masthead so blog, results, sheets, achievements and AI match. */
export function PublicPageHero({
  tag,
  title,
  desc,
  home,
  mainIcon: MainIcon = BookOpen,
  topIcon: TopIcon = GraduationCap,
  bottomIcon: BottomIcon = Target,
}: {
  tag: string;
  title: string;
  desc?: string;
  home: string;
  mainIcon?: LucideIcon;
  topIcon?: LucideIcon;
  bottomIcon?: LucideIcon;
}) {
  return (
    <section className="page-hero page-hero-illustrated">
      <div className="wrap">
        <nav className="breadcrumbs" aria-label={`${home} / ${tag}`}>
          <Link href="/">{home}</Link>
          <ChevronRight size={13} aria-hidden="true" />
          <span aria-current="page">{tag}</span>
        </nav>
        <div className="page-hero-copy">
          <span className="section-tag">✦ &nbsp; {tag}</span>
          <h1>{title}</h1>
          {desc && <p>{desc}</p>}
        </div>
        <div className="page-hero-art" aria-hidden="true">
          <span className="page-hero-art-main">
            <MainIcon size={40} />
          </span>
          <span className="page-hero-art-top">
            <TopIcon size={20} />
          </span>
          <span className="page-hero-art-bottom">
            <BottomIcon size={20} />
          </span>
        </div>
      </div>
    </section>
  );
}
