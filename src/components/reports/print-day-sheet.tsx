'use client';
/** The existing Print button still prints the detailed report. This button selects the compact receipt sheet. */
export function PrintDaySheet({label}:{label:string}){
  const print=()=>{
    const clear=()=>document.body.classList.remove('print-day-sheet');
    document.body.classList.add('print-day-sheet');
    window.addEventListener('afterprint',clear,{once:true});
    // Some embedded/browser print dialogs never fire afterprint; do not leave another report in this mode.
    setTimeout(clear,15000);
    requestAnimationFrame(()=>window.print());
  };
  return <button type="button" className="admin-mini-button" data-print-day-sheet onClick={print}>{label}</button>;
}
