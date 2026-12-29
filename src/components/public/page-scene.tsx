import { useLocale } from "next-intl";
import type { CSSProperties, ReactNode } from "react";

/* The site is one bus trip: the front page is the road, and every other public page is a place on it. The bus drives in once
   and stops there. Drawn in page-scenes.css with the shared colours; finished and still for whoever asked for less motion. */
const turn = (at: number) => ({ "--turn": at }) as CSSProperties;

/** The school bus from the side. Its wheels stand on (0, 0). */
export function Bus() {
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

/** The center: a roof, a flag, a door. The door stands on (0, 0). */
export function School() {
  return (
    <g className="stop-school" transform="translate(-985 -332)">
      <path d="M880 172L985 116L1090 172z" /><rect x="892" y="172" width="186" height="160" rx="4" /><path className="pole" d="M985 116V82" /><path className="flag" d="M985 82h32l-9 9l9 9h-32z" />
      {[910, 954, 998, 1042].map((x) => <rect key={x} className="glass" x={x} y="190" width="20" height="28" rx="4" />)}
      {[910, 1042].map((x) => <rect key={x} className="glass" x={x} y="244" width="20" height="28" rx="4" />)}
      <path className="door" d="M962 332v-62a23 23 0 0 1 46 0v62z" /><path className="pole" d="M985 247v85" />
    </g>
  );
}

export const Tree = ({ x, y, k = 1 }: { x: number; y: number; k?: number }) => (
  <g className="climb-tree" transform={`translate(${x} ${y}) scale(${k})`}><path d="M0 0v-30" /><circle cy="-44" r="21" /><circle cx="13" cy="-31" r="13" /></g>
);

/** Lines of writing on a sheet. */
const Lines = ({ x, y, widths, gap = 16 }: { x: number; y: number; widths: number[]; gap?: number }) => (
  <path className="line" d={widths.map((w, i) => `M${x} ${y + i * gap}h${w}`).join("")} />
);
const Cap = ({ x, y, r = 0, at = 0 }: { x: number; y: number; r?: number; at?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${r})`}><g className="pop" style={turn(at)}><path className="a" d="M-19 5v13q19 12 38 0V5" /><path className="a deep" d="M0-15L38 1L0 17L-38 1z" /><path className="ink thin" d="M0 1l26 7v16" /><circle className="e deep" cx="26" cy="27" r="4" /></g></g>
);
const Pencil = ({ x, y, r = 0 }: { x: number; y: number; r?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${r})`}><path className="e" d="M0 0l7-16h0V-86q0-6-7-6t-7 6v70z" /><path className="b" d="M-7-78h14v-8q0-6-7-6t-7 6z" /><path className="fill" d="M0 0l3-7h-6z" /></g>
);
const Star = ({ x, y, k = 1, at = 0 }: { x: number; y: number; k?: number; at?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${k})`}><path className="e deep pop" style={turn(at)} d="M0-14l4 9l10 1l-7 7l2 10l-9-5l-9 5l2-10l-7-7l10-1z" /></g>
);
const Tick = ({ x, y, k = 1, late }: { x: number; y: number; k?: number; late?: boolean }) => (
  <path className={`draw ok${late ? " late" : ""}`} pathLength={1} d={`M${x} ${y}l${7 * k} ${8 * k}l${14 * k} ${-17 * k}`} />
);
const Lock = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}><path className="ink" d="M-24-88v-26a24 24 0 0 1 48 0v26" /><rect className="e deep" x="-44" y="-92" width="88" height="92" rx="16" /><circle className="fill" cy="-54" r="9" /><path className="ink" d="M0-50v20" /></g>
);
const Key = ({ x, y, r = 0 }: { x: number; y: number; r?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${r})`}><g className="pop"><path className="ink" d="M20 0h58M62 0v13M75 0v13" /><circle className="paper heavy" r="20" /><circle className="line" r="7" /></g></g>
);

function place(name: SceneName, digits: (value: number) => string, mark?: string): ReactNode {
  switch (name) {
    case "about": return <g transform="translate(250 240) scale(.88)"><School /></g>;

    /* One step for every class the center teaches; a class page puts the flag on its own step. */
    case "courses": {
      const own = Math.max(-1, [4, 5, 6, 7, 8, 9, 10, 11, 12].indexOf(Number(mark))), top = own < 0 ? 8 : own;
      return <>
        {Array.from({ length: 9 }, (_, i) => <g key={i} className="rise" style={turn(i)}>
          <rect className={`${"acdb"[i % 4]}${i === own ? " deep" : ""}`} x={40 + i * 42} y={202 - i * 17} width="42" height={38 + i * 17} />
          <text x={61 + i * 42} y={226 - i * 17}>{digits(i + 4)}</text></g>)}
        <g transform={`translate(${61 + top * 42} ${202 - top * 17})`}><g className="drop" style={turn(9)}><path className="ink" d="M0 0v-50" /><path className="b deep" d="M0-50h32l-9 10l9 10H0z" /></g></g>
      </>;
    }

    case "teachers": return <>
      <path className="ink thin" d="M92 178L70 240M288 178l22 62" /><rect className="wood" x="50" y="26" width="280" height="158" rx="10" /><rect className="c" x="60" y="36" width="260" height="138" rx="5" />
      <path className="draw" pathLength={1} d="M88 146h72V74z" /><path className="draw late" pathLength={1} d="M148 146v-12h12" /><text className="write big" x="244" y="92">a² + b² = c²</text><path className="draw late" pathLength={1} d="M190 124h106M190 146h70" />
      <rect className="wood" x="328" y="186" width="106" height="9" rx="3" /><path className="ink thin" d="M340 195v45M422 195v45" />
      <rect className="a" x="346" y="172" width="50" height="14" rx="3" /><rect className="b" x="350" y="158" width="44" height="14" rx="3" /><g className="drop"><circle className="b deep" cx="414" cy="176" r="10" /><path className="ok" d="M414 166q2-8 9-8" /></g>
    </>;

    case "facilities": return <>
      <rect className="d" x="52" y="24" width="132" height="116" rx="8" /><circle className="e deep" cx="146" cy="62" r="17" /><path className="c" d="M54 138v-22q34-28 66-8t62-6v36z" /><path className="frame" d="M118 24v116M52 82h132" /><rect className="frame" x="52" y="24" width="132" height="116" rx="8" />
      <path className="wood" d="M222 92h190v8H222z" />{[[232, 44, "a"], [250, 38, "b"], [268, 50, "c"], [286, 40, "d"], [304, 46, "e"]].map(([x, h, tone], i) => <rect key={x} className={`${tone} rise`} style={turn(i)} x={x} y={92 - Number(h)} width="16" height={h} rx="2" />)}
      <circle className="paper heavy" cx="372" cy="52" r="26" /><path className="ink thin" d="M372 52V36M372 52l11 7" />
      <path className="e glow" d="M300 146l-34 46h96l-34-46z" /><path className="wood" d="M196 192h230v9H196z" /><path className="ink thin" d="M212 201v39M410 201v39M314 192v-26" /><path className="b deep" d="M290 148q24-34 48 0z" />
      <path className="paper" d="M224 188q18-10 36 0q18-10 36 0v4h-72z" /><rect className="a" x="376" y="170" width="24" height="22" rx="4" /><path className="ink thin" d="M382 170l-4-18M392 170l5-22" />
    </>;

    case "contact": return <>
      <path className="c" d="M62 84l84-26v156L62 240z" /><path className="d" d="M146 58l84 26v156l-84-26z" /><path className="c" d="M230 84l84-26v156l-84 26z" />
      <path className="line" d="M62 150l84-30l84 40l84-34M104 72v154M268 72v156" /><path className="draw dash" d="M88 206q40-50 78-28t92-42" />
      <g className="drop"><path className="b deep" d="M258 138q-34-42-34-66a34 34 0 0 1 68 0q0 24-34 66z" /><circle className="paper" cx="258" cy="72" r="13" /></g>
      <path className="ink thin" d="M378 190v50" /><path className="b" d="M342 190v-52a36 36 0 0 1 72 0v52z" /><path className="ink thin" d="M358 148h40" /><g className="drop" style={turn(3)}><rect className="paper" x="350" y="48" width="56" height="38" rx="4" /><path className="line" d="M350 52l28 20l28-20" /></g>
    </>;

    case "demo-classes": return <>
      <path className="ink thin" d="M210 178v30M210 208l-46 32M210 208l46 32" /><rect className="wood" x="62" y="14" width="296" height="12" rx="6" /><rect className="paper heavy" x="74" y="26" width="272" height="152" rx="4" />
      <path className="line" d="M112 44v108h202" /><path className="fillsoft" d="M112 152Q180 148 208 104T300 52V152z" /><path className="draw" pathLength={1} d="M112 152Q180 148 208 104T300 52" />{[[164, 141], [208, 104], [258, 69]].map(([x, y], i) => <circle key={x} className="a deep pop" style={turn(i * 2)} cx={x} cy={y} r="6" />)}
      {[[112, "b"], [210, "d"], [308, "c"]].map(([x, tone]) => <g key={x} transform={`translate(${x} 240)`}><path className={`${tone}`} d="M-30 0q0-32 30-32t30 32z" /><circle className="head" cy="-44" r="16" /></g>)}
      <rect className="d" x="386" y="186" width="44" height="28" rx="6" /><circle className="paper" cx="390" cy="200" r="8" /><path className="ink thin" d="M408 214v26" />
    </>;

    case "blog": return <>
      <path className="a" d="M44 62q94-26 186 6q92-32 186-6v164q-94-24-186 8q-92-32-186-8z" /><path className="paper" d="M54 54q90-22 176 10v160q-88-30-176-10zM406 54q-90-22-176 10v160q88-30 176-10z" /><path className="line" d="M230 64v160" />
      <path className="d" d="M78 76q38-7 76 0v60q-38-7-76 0z" /><path className="c" d="M80 130q14-30 30-14t42-16v32q-36-6-72 0z" /><circle className="e deep" cx="134" cy="92" r="8" />
      <path className="line" d="M78 158q64-9 126 8M78 180q50-8 96 2" /><path className="draw" pathLength={1} d="M256 92q64-22 126-14" /><path className="draw late" pathLength={1} d="M256 118q64-22 126-14" /><path className="draw late" pathLength={1} d="M256 144q40-14 78-16" />
      <Pencil x={338} y={127} r={34} />
    </>;

    case "gallery": return <>
      <path className="ink thin" d="M40 240V50M420 240V50" /><path className="line heavy" d="M40 60Q230 118 420 60" />
      {[[96, 74, -5, "d"], [184, 87, 4, "b"], [276, 87, -3, "c"], [364, 74, 6, "e"]].map(([x, y, r, tone], i) => (
        <g key={x} transform={`translate(${x} ${y}) rotate(${r})`}><g className="sway" style={turn(i)}>
          <rect className="paper" x="-37" y="4" width="74" height="88" rx="4" /><rect className={`${tone}`} x="-29" y="12" width="58" height="54" rx="2" /><rect className="wood" x="-4" y="-6" width="8" height="18" rx="2" />
          {i === 0 && <><circle className="e deep" cx="12" cy="28" r="8" /><path className="c" d="M-28 65v-12l16-16l14 14l10-8l16 14v8z" /></>}
          {i === 1 && <><circle className="head" cx="-10" cy="38" r="8" /><circle className="head" cx="11" cy="36" r="8" /><path className="a" d="M-25 65q2-16 15-16t14 16zM-3 65q2-18 14-18t15 18z" /></>}
          {i === 2 && <g transform="translate(0 38) scale(.62)"><path className="a" d="M-19 5v13q19 12 38 0V5" /><path className="a deep" d="M0-15L38 1L0 17L-38 1z" /></g>}
          {i === 3 && <path className="paper" d="M-22 32q11-6 22 0q11-6 22 0v22q-11-6-22 0q-11-6-22 0z" />}
        </g></g>
      ))}
    </>;

    case "notices": return <>
      <path className="ink" d="M92 200v40M368 200v40" /><path className="b" d="M44 48L230 12l186 36z" /><rect className="wood" x="56" y="44" width="348" height="160" rx="8" /><rect className="e" x="67" y="55" width="326" height="138" rx="4" />
      {[[84, 70, 82, 104, -3, "a"], [184, 66, 90, 62, 2, "b"], [186, 140, 88, 44, -2, "c"], [292, 72, 84, 102, 3, "d"]].map(([x, y, w, h, r, tone], i) => (
        <g key={i} transform={`rotate(${r} ${Number(x) + Number(w) / 2} ${y})`}><g className="drop" style={turn(i)}><rect className="paper" x={x} y={y} width={w} height={h} rx="3" />
          <Lines x={Number(x) + 13} y={Number(y) + 22} widths={(h as number) > 70 ? [44, 56, 50, 32] : (h as number) > 50 ? [60, 40] : [50]} /><circle className={`${tone} deep`} cx={Number(x) + Number(w) / 2} cy={Number(y) + 4} r="6" /></g></g>
      ))}
    </>;

    case "results": return <>
      <rect className="d rise" style={turn(1)} x="78" y="164" width="100" height="76" rx="4" /><rect className="a rise" x="178" y="128" width="104" height="112" rx="4" /><rect className="c rise" style={turn(2)} x="282" y="186" width="100" height="54" rx="4" />
      <text className="big" x="128" y="212">{digits(2)}</text><text className="big" x="230" y="192">{digits(1)}</text><text className="big" x="332" y="224">{digits(3)}</text>
      <g className="drop" style={turn(3)}><path className="ink thin" d="M202 46h-18q0 34 28 36M258 46h18q0 34-28 36" /><path className="e deep" d="M200 34h60v24q0 34-30 34t-30-34z" /><path className="e deep" d="M224 90h12v18h-12z" /><rect className="wood" x="208" y="108" width="44" height="18" rx="3" /></g>
      <Star x={128} y={132} at={5} /><Star x={332} y={152} at={6} /><Star x={150} y={44} k={0.7} at={7} /><Star x={312} y={56} k={0.8} at={8} /><Star x={356} y={98} k={0.55} at={9} />
    </>;

    case "alumni": return <>
      <path className="ink heavy" d="M230 240V96" /><g className="drop"><path className="d" d="M150 122h132l18 16l-18 16H150z" /><path className="b" d="M310 162H190l-18 16l18 16h120z" /><path className="line" d="M170 138h84M206 178h84" /></g>
      <Cap x={126} y={66} r={-16} at={2} /><Cap x={232} y={42} r={6} at={3} /><Cap x={336} y={74} r={18} at={4} />
      <Star x={180} y={24} k={0.6} at={6} /><Star x={290} y={18} k={0.5} at={7} /><Star x={396} y={44} k={0.6} at={8} />
    </>;

    case "admission": return <>
      <rect className="a" x="118" y="20" width="184" height="220" rx="10" transform="rotate(-4 210 240)" /><rect className="paper" x="118" y="16" width="184" height="224" rx="10" />
      <rect className="d" x="236" y="34" width="48" height="56" rx="5" /><circle className="head" cx="260" cy="56" r="10" /><path className="b" d="M242 90q2-20 18-20t18 20z" /><Lines x={138} y={46} widths={[74, 56, 66]} gap={18} />
      {[122, 154, 186].map((y, i) => <g key={y}><rect className="paper" x="138" y={y - 9} width="18" height="18" rx="4" /><path className="line" d={`M170 ${y}h${[104, 84, 96][i]}`} /><Tick x={141} y={y} k={0.8} late={i > 0} /></g>)}
      <g className="drop" style={turn(5)}><circle className="c" cx="318" cy="206" r="30" /><circle className="line" cx="318" cy="206" r="23" /><Tick x={307} y={207} k={1.1} late /></g><Pencil x={92} y={236} r={-14} />
    </>;

    case "track": return <>
      <path className="draw dash" d="M84 168Q150 60 230 116T390 60" />
      {[[84, 168, "c"], [230, 116, "c"], [382, 62, "e"]].map(([x, y, tone], i) => <g key={x}><path className="ink thin" d={`M${x} ${y}V240`} /><g className="pop" style={turn(i * 2)}><circle className="paper heavy" cx={x} cy={y} r="30" /><circle className={`${tone}`} cx={x} cy={y} r="22" /></g>{i < 2 ? <Tick x={Number(x) - 11} y={Number(y) + 1} k={1.1} late={i > 0} /> : <path className="ink thin" d={`M${x} ${Number(y) - 12}v12l9 6`} />}</g>)}
      <g className="drop" style={turn(4)}><path className="ink heavy" d="M322 190l28 30" /><circle className="lens" cx="300" cy="166" r="32" /></g>
    </>;

    case "trial": return <>
      <rect className="wood" x="66" y="14" width="328" height="88" rx="8" /><rect className="c" x="75" y="23" width="310" height="70" rx="4" /><text className="write big" x="230" y="67">y = mx + c</text>
      {[[108, "a"], [230, "e"], [352, "d"]].map(([x, tone], i) => <g key={x} transform={`translate(${x} 240)`}>{i !== 1 && <><path className={`${tone}`} d="M-28-62q0-34 28-34t28 34z" /><circle className="head" cy="-110" r="17" /></>}
        <rect className={i === 1 ? "e deep" : "wood"} x="-48" y="-64" width="96" height="11" rx="4" /><path className="ink thin" d="M-38-53V0M38-53V0" /><path className="paper" d="M-20-66q10-7 20 0q10-7 20 0v-10q-10-7-20 0q-10-7-20 0z" /></g>)}
      <g className="hop"><path className="b deep" d="M230 160q-20-24-20-38a20 20 0 0 1 40 0q0 14-20 38z" /><circle className="paper" cx="230" cy="122" r="8" /></g>
    </>;

    case "lecture-sheets": return <>
      {[-13, -6].map((r, i) => <rect key={r} className={i ? "d" : "a"} x="96" y="38" width="150" height="202" rx="8" transform={`rotate(${r} 170 240)`} />)}
      <path className="paper" d="M104 38h110l34 34v168H104z" /><path className="d" d="M214 38l34 34h-34z" /><Lines x={124} y={66} widths={[66, 96, 80]} /><text className="write big" x="176" y="142">E = mc²</text><Lines x={124} y={170} widths={[100, 84, 96, 54]} />
      <g transform="rotate(11 340 150)"><g className="drop" style={turn(4)}><path className="paper" d="M282 72h84l28 28v112H282z" /><path className="b" d="M366 72l28 28h-28z" /><Lines x={298} y={98} widths={[48, 78, 66]} /><path className="line" d="M300 190v-40M300 190h76" /><path className="draw late" pathLength={1} d="M302 186q26-6 36-22t34-14" /></g></g>
    </>;

    case "practice-tests": return <>
      <g transform="rotate(-3 170 240)"><rect className="paper" x="76" y="16" width="190" height="224" rx="10" /><Lines x={98} y={40} widths={[88]} />
        {[72, 106, 140, 174, 208].map((y, row) => <g key={y}><text className="tiny" x="102" y={y + 5}>{digits(row + 1)}</text>{[0, 1, 2, 3].map((c) => <circle key={c} className="line" cx={134 + c * 34} cy={y} r="10.5" />)}
          <circle className="a deep pop" style={turn(row)} cx={134 + [1, 3, 0, 2, 1][row] * 34} cy={y} r="10.5" /></g>)}</g>
      <path className="ink" d="M356 78V62M342 60h28M392 94l9-9" /><circle className="b" cx="356" cy="136" r="56" /><circle className="paper" cx="356" cy="136" r="43" /><path className="draw" pathLength={1} d="M356 105a31 31 0 1 1-31 31" /><path className="ink thin" d="M356 136V114" />
      <Pencil x={322} y={238} r={64} />
    </>;

    case "study-buddy": return <>
      <path className="ink thin" d="M160 74V54" /><circle className="b deep" cx="160" cy="48" r="8" /><rect className="a" x="112" y="152" width="96" height="70" rx="18" /><path className="ink" d="M112 180q-26 4-30-20M208 180q22 6 28-12M140 222v18M180 222v18" /><rect className="paper heavy" x="94" y="72" width="132" height="86" rx="26" />
      <rect className="d" x="110" y="90" width="100" height="50" rx="18" /><circle className="fill" cx="138" cy="112" r="7" /><circle className="fill" cx="182" cy="112" r="7" /><path className="ink thin" d="M150 126q10 8 20 0" /><Star x={160} y={186} k={0.9} at={2} />
      <g className="pop" style={turn(2)}><path className="c" d="M268 24h132q16 0 16 16v36q0 16-16 16H286l-24 20l4-24q-12-3-12-14V40q0-16 14-16z" /><text className="big" x="334" y="67">2x + 3 = 7</text></g>
      <g className="pop" style={turn(6)}><path className="e" d="M302 122h84q15 0 15 15v26q0 15-15 15h-66l-20 16l2-20q-14-2-14-13v-24q0-15 14-15z" /><text className="big" x="346" y="158">x = 2</text></g>
    </>;

    case "privacy": return <>
      <rect className="paper" x="84" y="20" width="176" height="220" rx="10" /><Lines x={106} y={50} widths={[84, 130, 116, 130, 98, 122, 130, 76, 120, 60]} gap={18} />
      <g className="drop" style={turn(2)}><path className="c" d="M306 74q34-4 58-26q24 22 58 26v58q0 60-58 92q-58-32-58-92z" /><path className="ink" d="M346 134v-16a18 18 0 0 1 36 0v16" /><rect className="paper heavy" x="334" y="132" width="60" height="48" rx="9" /><Tick x={353} y={156} late /></g>
    </>;
    case "terms": return <>
      <rect className="a" x="120" y="20" width="200" height="220" rx="10" transform="rotate(4 220 240)" /><rect className="paper" x="112" y="16" width="200" height="224" rx="10" />
      {[50, 90, 130].map((y, i) => <g key={y}><Tick x={134} y={y + 1} late={i > 0} /><path className="line" d={`M172 ${y - 7}h${[112, 98, 114][i]}M172 ${y + 9}h${[72, 90, 60][i]}`} /></g>)}
      <path className="draw late" pathLength={1} d="M138 204q14-30 22-6t18-10t16 12t36-10" /><g className="drop" style={turn(4)}><path className="b" d="M276 206l-10 34l16-7l12 9l6-36z" /><circle className="b deep" cx="288" cy="190" r="24" /><circle className="paper" cx="288" cy="190" r="13" /></g><Pencil x={348} y={238} r={16} />
    </>;

    case "receipt": return <>
      <path className="paper" d="M146 14h168v214l-14 12l-14-12l-14 12l-14-12l-14 12l-14-12l-14 12l-14-12l-14 12l-14-12l-14 12l-14-12l-14 12z" /><Lines x={168} y={44} widths={[92, 124, 124, 124]} gap={22} /><path className="line" d="M168 140h124" />
      <g className="drop" style={turn(3)}><circle className="c" cx="318" cy="168" r="38" /><circle className="line" cx="318" cy="168" r="30" /><Tick x={302} y={170} k={1.5} late /></g>
    </>;
    case "login": return <>
      <path className="b" d="M150 240V62a62 62 0 0 1 124 0v178z" /><path className="d" d="M164 240V66a48 48 0 0 1 96 0v174z" /><path className="line" d="M212 20v220" /><circle className="e deep" cx="246" cy="150" r="7" /><path className="e glow" d="M164 240V66a48 48 0 0 1 96 0v174z" /><rect className="wood" x="136" y="232" width="152" height="8" rx="3" /><Key x={318} y={146} r={8} />
    </>;
    case "password": return <><Lock x={190} y={240} /><Key x={276} y={182} r={-14} /></>;
    case "lost": return <>
      <path className="ink heavy" d="M150 240V70" /><g className="sway"><path className="d" d="M80 62h136l18 17l-18 17H80z" /></g><path className="b" d="M224 108H98l-18 17l18 17h126z" /><text className="big" x="150" y="87">?</text><text className="big" x="156" y="133">?</text>
      <path className="ink thin" d="M290 240v-46M386 240v-46" /><rect className="paper heavy" x="270" y="156" width="136" height="36" rx="6" /><path className="b deep" d="M284 156h20l-16 36h-18v-5zM328 156h22l-16 36h-22zM374 156h22l-16 36h-22z" /><circle className="e deep" cx="290" cy="146" r="8" /><circle className="e deep" cx="386" cy="146" r="8" />
    </>;
  }
}

export type SceneName = "about" | "courses" | "teachers" | "facilities" | "contact" | "demo-classes" | "blog" | "gallery" | "notices" | "results" | "alumni" | "admission" | "track" | "trial"
  | "lecture-sheets" | "practice-tests" | "study-buddy" | "privacy" | "terms" | "receipt" | "login" | "password" | "lost";

/** The road along the foot of a section (`.page-hero` or `.page-ground`), the place this page is, and the bus that stops there. */
export function PageScene({ name, mark }: { name: SceneName; mark?: string }) {
  const number = new Intl.NumberFormat(useLocale() === "bn" ? "bn-BD" : "en");
  return (
    <div className="page-scene" data-scene={name} aria-hidden="true">
      <svg className="page-hill" viewBox="0 0 1440 120" preserveAspectRatio="none"><path d="M0 92C260 40 470 96 760 70S1220 8 1440 34V120H0z" /></svg>
      <svg className="page-place" viewBox="0 0 460 240"><Tree x={16} y={240} k={0.9} /><Tree x={446} y={240} k={1.15} />{place(name, (value) => number.format(value), mark)}</svg>
      <svg className="page-bus" viewBox="-62 -62 126 64"><Bus /></svg>
    </div>
  );
}
