import { getTranslations } from "next-intl/server";
import type { CSSProperties, ReactNode } from "react";
import { ArrowRight, ChartNoAxesCombined, NotebookPen, Presentation, UserPlus } from "lucide-react";
import { Link } from "@/i18n/navigation";

/* The drawn parts of the front page. The drawings follow the scroll in home-scenes.css; a browser that cannot do that, or a
   visitor who asked for less motion, sees them finished and still. */
const digits = (locale: string) => new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en", { useGrouping: false });

/** The school bus of the About page from the side. Its wheels stand on (0, 0). */
function Bus() {
  return (
    <g className="bus theme-keep" transform="translate(-61 -59)">
      <rect x="3" y="4" width="100" height="45" rx="10" /><path d="M96 24h11q12 0 12 12v13H96z" />
      <path className="bus-line" d="M3 36h116" />
      {[11, 32, 53].map((x) => <rect key={x} className="bus-glass" x={x} y="12" width="16" height="15" rx="3.5" />)}
      <path className="bus-glass" d="M75 12h17q6 0 7 6l2 9H75z" />
      <rect className="bus-light" x="113" y="38" width="6" height="7" rx="2" />
      {[27, 95].map((x) => <g key={x} className="bus-wheel"><circle cx={x} cy="49" r="10" /><circle cx={x} cy="49" r="4" /></g>)}
    </g>
  );
}

/** The wave under the first screen, as the road the trip starts on. */
const WAVE = "M-60 106C200 124 430 98 720 108S1180 138 1500 92";
export function HeroRoad() {
  return (
    <svg className="hero-road" viewBox="0 0 1440 140" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <path d={`${WAVE}V141H-60z`} /><path className="climb-road" d={WAVE} /><path className="climb-dash" d={WAVE} /><g><Bus /></g>
    </svg>
  );
}

const PATH = [
  { key: "trial", href: "/trial-class", icon: Presentation, x: 170, y: 330 },
  { key: "admit", href: "/admission", icon: UserPlus, x: 470, y: 285 },
  { key: "learn", href: "/practice-tests", icon: NotebookPen, x: 765, y: 225 },
  { key: "follow", href: "/portal", icon: ChartNoAxesCombined, x: 1050, y: 145 },
] as const;
/** The ridge every stop stands on; `offset-path` in home-scenes.css drives the bus along the same curve. */
const RIDGE = "M-20 356C50 356 90 330 170 330C300 330 340 285 470 285C600 285 640 225 765 225C890 225 930 145 1050 145C1120 145 1170 158 1220 172";

/** What happens after the first visit: four stops on the way up a hill. On a phone the hill passes by and the stops are a list. */
export async function HomePath({ locale }: { locale: string }) {
  const t = await getTranslations("homeStart.path"), number = digits(locale);
  return (
    <section className="section home-path" aria-labelledby="home-path-title">
      <div className="wrap">
        <div className="section-head">
          <div className="section-tag">✦ &nbsp; {t("tag")}</div>
          <h2 id="home-path-title">{t("title")}</h2>
        </div>
        <div className="climb" data-climb>
          <div className="climb-view" aria-hidden="true">
            <svg viewBox="0 0 1200 500">
              <defs>
                <linearGradient id="climb-far" x1="0" y1="0" x2="0" y2="1"><stop offset=".1" /><stop offset="1" /></linearGradient>
                <linearGradient id="climb-near" x1="0" y1="0" x2="0" y2="1"><stop offset=".15" /><stop offset="1" /></linearGradient>
              </defs>
              <g className="climb-sun"><circle cx="1050" cy="96" r="104" /><circle cx="1050" cy="96" r="72" /></g>
              <path className="climb-cloud" d="M250 120a26 26 0 0 1 48-12a22 22 0 0 1 40 8a16 16 0 0 1 4 32h-88a16 16 0 0 1-4-28z" />
              <path className="climb-cloud" d="M600 62a22 22 0 0 1 41-10a19 19 0 0 1 34 7a13 13 0 0 1 3 27h-75a13 13 0 0 1-3-24z" />
              <path fill="url(#climb-far)" d="M-20 330C90 250 170 210 270 225C350 236 400 190 490 168C590 144 650 190 740 176C840 160 880 80 1000 84C1090 88 1150 140 1220 130V500H-20z" />
              <path fill="url(#climb-near)" d={`${RIDGE}V500H-20z`} />
              {[[62, 344], [322, 306], [600, 262], [902, 188], [1168, 158]].map(([x, y], i) => (
                <g key={x} className="climb-tree" transform={`translate(${x} ${y}) scale(${i % 2 ? 0.8 : 1})`}><path d="M0 0v-30" /><circle cy="-44" r="21" /><circle cx="13" cy="-31" r="13" /></g>
              ))}
              {PATH.map(({ key, x, y }, i) => (
                <g key={key} className="climb-post" transform={`translate(${x} ${y})`}>
                  <path d="M0 0v-90" /><g><circle cy="-104" r="30" /><text y="-93">{number.format(i + 1)}</text></g>
                </g>
              ))}
              <path className="climb-road" d={RIDGE} /><path className="climb-dash" d={RIDGE} />
              <g className="climb-bus"><Bus /></g>
            </svg>
          </div>
          <ol>
            {PATH.map(({ key, href, icon: Icon }, i) => (
              <li key={key}>
                <Link href={href}>
                  <span className="climb-sign"><Icon size={30} aria-hidden="true" /><b>{number.format(i + 1)}</b></span>
                  <strong>{t(`${key}.title`)}</strong>
                  <span>{t(`${key}.text`)}</span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/** Each reason is drawn, not only named: a board, an answer sheet, a rising line, a corrected sum. */
export async function HomeReasons({ locale }: { locale: string }) {
  const f = await getTranslations("features"), n = digits(locale);
  const scenes: [string, ReactNode][] = [
    ["one", <>
      <path className="ink-soft" d="M78 112l-10 22M162 112l10 22" /><rect className="paper" x="24" y="12" width="192" height="100" rx="10" />
      <path className="draw" pathLength={1} d="M46 88h54V36z" /><path className="draw late" pathLength={1} d="M90 88V78h10" />
      <text className="write" x="116" y="72">a² + b² = c²</text>
    </>],
    ["two", <>
      <rect className="paper" x="54" y="10" width="106" height="120" rx="9" transform="rotate(-3 107 70)" />
      {[34, 58, 82, 106].map((y, row) => <g key={y} transform="rotate(-3 107 70)"><text className="tiny" x="68" y={y + 5}>{n.format(row + 1)}</text>
        {[0, 1, 2, 3].map((c) => <circle key={c} className="ring" cx={88 + c * 18} cy={y} r="6.5" />)}
        <circle className="fill" style={{ "--turn": row } as CSSProperties} cx={88 + [1, 3, 0, 2][row] * 18} cy={y} r="6.5" /></g>)}
      <circle className="paper" cx="188" cy="54" r="24" /><path className="ink" d="M188 24v6M181 24h14M188 54V40" /><path className="draw" pathLength={1} d="M188 34a20 20 0 1 1-20 20" />
    </>],
    ["three", <>
      <path className="ink-soft" d="M30 18v104h186M30 92h186M30 62h186M30 32h186" />
      <path className="area" d="M30 104L74 90L118 94L160 58L204 28V122H30z" /><path className="draw" pathLength={1} d="M30 104L74 90L118 94L160 58L204 28" />
      {[[74, 90], [118, 94], [160, 58], [204, 28]].map(([x, y], i) => <circle key={x} className="dot" style={{ "--turn": i } as CSSProperties} cx={x} cy={y} r="6" />)}
    </>],
    ["four", <>
      <rect className="paper" x="40" y="10" width="160" height="120" rx="9" transform="rotate(2 120 70)" />
      <g transform="rotate(2 120 70)"><path className="ink-soft" d="M52 56h136M52 92h136" />{[[46, 54], [82, 56]].map(([y, answer], i) => <g key={y} className={i ? "write" : undefined}><text className="sum" x="126" y={y} textAnchor="end">{n.format(7)} × {n.format(8)} =</text><text className="sum" x="132" y={y}>{n.format(answer)}</text></g>)}
        <path className="draw wrong" pathLength={1} d="M128 46l34-14" /><path className="draw late right" pathLength={1} d="M166 77l7 7l14-18" /></g>
    </>],
  ];
  return (
    <section className="section home-features" data-home-reasons>
      <div className="wrap">
        <div className="section-head">
          <div className="section-tag">✦ &nbsp; {f("tag")}</div>
          <h2>{f("title")} <span>{f("titleAccent")}</span></h2>
          <p>{f("description")}</p>
        </div>
        <div className="reasons">
          {scenes.map(([key, scene]) => (
            <article className="feature" key={key}>
              <svg viewBox="0 0 240 140" aria-hidden="true">{scene}</svg>
              <h3>{f(key as "one")}</h3>
              <p>{f(`${key}Desc` as "oneDesc")}</p>
            </article>
          ))}
        </div>
        <div className="center-link"><Link className="text-link" href="/facilities">{f("all")} <ArrowRight size={16} aria-hidden="true" /></Link></div>
      </div>
    </section>
  );
}

/** The last word of the page: the bus stops in front of the center and waits. */
export async function HomeStop() {
  const t = await getTranslations("cta");
  return (
    <section className="section home-stop" aria-labelledby="home-stop-title" data-home-stop>
      <div className="wrap">
        <div className="stop-card">
          <div className="stop-words">
            <div className="section-tag">✦ &nbsp; {t("tag")}</div>
            <h2 id="home-stop-title">{t("title")}</h2>
            <p>{t("description")}</p>
            <Link href="/trial-class" className="button button-red">{t("button")} <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
          <svg viewBox="0 0 1200 420" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
            <circle className="stop-sun" cx="1010" cy="96" r="42" />
            <path className="climb-cloud" d="M720 92a26 26 0 0 1 48-12a22 22 0 0 1 40 8a16 16 0 0 1 4 32h-88a16 16 0 0 1-4-28z" />
            <path className="stop-hill" d="M-20 330C200 262 420 300 640 282C840 266 980 224 1220 262V420H-20z" />
            <g className="stop-school">
              <path d="M880 172L985 116L1090 172z" /><rect x="892" y="172" width="186" height="160" rx="4" /><path className="pole" d="M985 116V82" /><path className="flag" d="M985 82h32l-9 9l9 9h-32z" />
              {[910, 954, 998, 1042].map((x) => <rect key={x} className="glass" x={x} y="190" width="20" height="28" rx="4" />)}
              {[910, 1042].map((x) => <rect key={x} className="glass" x={x} y="244" width="20" height="28" rx="4" />)}
              <path className="door" d="M962 332v-62a23 23 0 0 1 46 0v62z" /><path className="pole" d="M985 247v85" />
            </g>
            {[[842, 332, 1.25], [1134, 332, 1.5], [30, 330, 1.1]].map(([x, y, k]) => <g key={x} className="climb-tree" transform={`translate(${x} ${y}) scale(${k})`}><path d="M0 0v-30" /><circle cy="-44" r="21" /><circle cx="13" cy="-31" r="13" /></g>)}
            <path className="stop-road" d="M-20 362H1220" /><path className="climb-dash" d="M-20 362H1220" />
            <g className="stop-sign"><path d="M770 332V212" /><rect x="744" y="172" width="52" height="52" rx="14" /><path className="mini" d="M758 188h24q4 0 4 4v14h-32v-14q0-4 4-4zM754 198h32M760 210v2M780 210v2" /></g>
            <g className="stop-bus"><g transform="translate(640 366) scale(1.5)"><Bus /></g></g>
          </svg>
        </div>
      </div>
    </section>
  );
}
