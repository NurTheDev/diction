import {getTranslations} from 'next-intl/server';
import {ArrowDown,ArrowUp,HeartHandshake,Minus,Sprout,TrendingUp} from 'lucide-react';
import {formatMonth,formatNumber,type Digits} from '@/lib/admin/format';
import {LIVE_PARTS,liveChange,type LiveMonth,type LivePart} from '@/lib/progress/live-rules';

const FACE={better:TrendingUp,same:Minus,care:HeartHandshake,first:Sprout,none:Sprout};

/** Up, down or the same, with its number: the arrow and the sign say it, the colour only repeats it. */
export function ChangeMark({points,digits,label}:{points:number|null|undefined;digits:Digits;label?:string}){
  if(points==null)return null;
  const Icon=points>0?ArrowUp:points<0?ArrowDown:Minus;
  return <span className="pl-change" data-way={points>0?'up':points<0?'down':'same'}><Icon size={14} aria-hidden="true"/>
    {points>0?'+':points<0?'−':''}{formatNumber(Math.abs(points),digits)}{label&&<small> {label}</small>}</span>;
}

/** How a student is doing, in one sentence, from what the center already wrote down. `months` is newest first. */
export async function ProgressLive({months,locale,digits,staff=false}:{months:LiveMonth[];locale:string;digits:Digits;staff?:boolean}){
  const [t,p]=await Promise.all([getTranslations('progress.live'),getTranslations('progress')]);
  const language=locale==='en'?'en':'bn',number=(value:number)=>formatNumber(value,digits),monthName=(month:string)=>formatMonth(month,digits,language);
  // Six English names do not fit a phone in full; the pattern leaves the Bangla ones alone.
  const shortMonth=(month:string)=>monthName(month).replace(/^([A-Za-z]{3})[a-z]+/,'$1');
  const {now,before,change,parts,verdict}=liveChange(months),name=(part:LivePart)=>part==='classwork'?t('classwork'):p(part);
  const Face=FACE[verdict];
  if(!now)return <section className="pl pl-empty" data-progress-live data-verdict="none"><Sprout size={30} aria-hidden="true"/>
    <h2>{t('noneTitle')}</h2><p>{t(staff?'noneStaff':'noneFamily')}</p></section>;
  const moved=LIVE_PARTS.filter(part=>parts[part]).sort((a,b)=>Math.abs(parts[b]!)-Math.abs(parts[a]!)).slice(0,3)
    .map(part=>t(parts[part]!>0?'partUp':'partDown',{part:name(part),points:number(Math.abs(parts[part]!))}));
  const detail:Record<LivePart,string>={
    attendance:t('days',{attended:number(now.counts.attended),held:number(now.counts.held)}),
    exams:t('exams',{count:number(now.counts.exams)})+(now.counts.missed?` · ${t('missed',{count:number(now.counts.missed)})}`:''),
    homework:[...(now.rated?[t('rated')]:[]),...(now.counts.given?[t('tasks',{done:number(now.counts.done),given:number(now.counts.given)})]:[])].join(' · '),classwork:t('rated')};
  const strip=months.slice().reverse(),shownMonths=strip.filter(row=>row.value!==null);
  return <section className="pl" data-progress-live data-verdict={verdict}>
    <header className="pl-top">
      <span className="pl-face" aria-hidden="true"><Face size={26}/></span>
      <div className="pl-say"><h2>{t(verdict,{month:before?monthName(before.month):''})}</h2>
        <p>{moved.length?`${moved.join(', ')}${t('stop')}`:t(before?'noMoves':'firstHelp')}</p></div>
      <p className="pl-score"><small>{monthName(now.month)}</small><strong data-live-value={now.value}>{number(now.value!)}%</strong><ChangeMark points={change} digits={digits}/></p>
    </header>
    <ul className="pl-parts">{LIVE_PARTS.map(part=>{const value=now.parts[part];
      return <li key={part} data-live-part={part} data-blank={value===undefined||undefined}>
        <span className="pl-name">{name(part)}</span>
        <span className="pl-value">{value===undefined?'—':`${number(Math.round(value))}%`} <ChangeMark points={parts[part]} digits={digits}/></span>
        <span className="pl-meter" aria-hidden="true"><i style={{width:`${value??0}%`}}/></span>
        <small>{value===undefined?t(`missing.${part}`):detail[part]}</small></li>})}</ul>
    {shownMonths.length>1&&<>
      <figure className="pl-chart"><figcaption>{t('chart')}</figcaption>
        <ol>{strip.map(row=><li key={row.month} data-now={row===now||undefined}><b>{row.value===null?'—':number(row.value)}</b>
          <span title={`${monthName(row.month)}: ${row.value===null?'—':`${number(row.value)}%`}`}><i style={{height:`${row.value??0}%`}}/></span><small>{shortMonth(row.month)}</small></li>)}</ol></figure>
      <details className="pl-table"><summary>{t('table')}</summary><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{p('month')}</th>
        {LIVE_PARTS.map(part=><th key={part}>{name(part)}</th>)}<th>{t('overall')}</th></tr></thead>
        <tbody>{months.filter(row=>row.value!==null).map(row=><tr key={row.month}><th scope="row">{monthName(row.month)}</th>
          {LIVE_PARTS.map(part=><td key={part}>{row.parts[part]===undefined?'—':`${number(Math.round(row.parts[part]!))}%`}</td>)}<td>{number(row.value!)}%</td></tr>)}</tbody></table></div></details>
    </>}
    <p className="pl-note">{t(staff?'howStaff':'how')}</p>
  </section>;
}
