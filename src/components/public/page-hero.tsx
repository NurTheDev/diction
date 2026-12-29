import { ChevronRight } from "lucide-react";
import { PageScene, type SceneName } from "@/components/public/page-scene";
import { Link } from "@/i18n/navigation";

/** The top of every public page: its words on the left, and the place it is on the road (page-scene.tsx). */
export function PublicPageHero({
  tag,
  title,
  desc,
  home,
  scene,
}: {
  tag: string;
  title: string;
  desc?: string;
  home: string;
  scene: SceneName;
}) {
  return (
    <section className="page-hero">
      <div className="wrap">
        <nav className="breadcrumbs" aria-label={`${home} / ${tag}`}>
          <Link href="/">{home}</Link>
          <ChevronRight size={13} aria-hidden="true" />
          <span aria-current="page">{tag}</span>
        </nav>
        <div className="page-hero-copy">
          <h1>{title}</h1>
          {desc && <p>{desc}</p>}
        </div>
      </div>
      <PageScene name={scene} />
    </section>
  );
}
