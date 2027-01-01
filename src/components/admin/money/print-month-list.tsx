'use client';
export function PrintMonthList({label}:{label:string}){return <button type="button" className="admin-mini-button mu-print" onClick={()=>window.print()}>{label}</button>}
