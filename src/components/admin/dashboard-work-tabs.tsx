"use client";
import {useState,type ReactNode} from 'react';

/** Keep the existing lead controls and task read; tabs only change presentation, not their workflow. */
export function DashboardWorkTabs({leads,tasks,leadLabel,taskLabel,title}:{leads:ReactNode;tasks:ReactNode;leadLabel:string;taskLabel:string;title:string}){
  const [selected,setSelected]=useState<'leads'|'tasks'>('leads');
  const tabs=[{id:'leads' as const,label:leadLabel},{id:'tasks' as const,label:taskLabel}];
  return <section className="db-work" aria-labelledby="db-work-title">
    <h2 id="db-work-title">{title}</h2>
    <div role="tablist" aria-label={title} className="db-tabs" onKeyDown={event=>{
      const index=tabs.findIndex(tab=>tab.id===selected);
      let next=index;
      if(event.key==='ArrowRight')next=(index+1)%tabs.length;
      else if(event.key==='ArrowLeft')next=(index+tabs.length-1)%tabs.length;
      else if(event.key==='Home')next=0;
      else if(event.key==='End')next=tabs.length-1;
      else return;
      event.preventDefault();setSelected(tabs[next].id);
      document.getElementById(`db-tab-${tabs[next].id}`)?.focus();
    }}>
      {tabs.map(tab=><button key={tab.id} type="button" role="tab" id={`db-tab-${tab.id}`} aria-controls={`db-panel-${tab.id}`} aria-selected={selected===tab.id} tabIndex={selected===tab.id?0:-1} onClick={()=>setSelected(tab.id)}>{tab.label}</button>)}
    </div>
    <div id="db-panel-leads" role="tabpanel" aria-labelledby="db-tab-leads" hidden={selected!=='leads'} tabIndex={0}>{leads}</div>
    <div id="db-panel-tasks" role="tabpanel" aria-labelledby="db-tab-tasks" hidden={selected!=='tasks'} tabIndex={0}>{tasks}</div>
  </section>;
}
