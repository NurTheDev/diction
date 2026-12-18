'use client';
import {useReportError} from '@/lib/report-error';

/**
 * The last-resort screen when the root layout itself fails. It replaces the whole document, so there is
 * no translation provider, stylesheet or font here: both languages are written inline and styled inline.
 */
// i18n-scan-allow-start — no message catalog can load when the root layout is what broke.
export default function GlobalError({error,retry}:{error:unknown;retry:()=>void}){
  useReportError(error);
  return <html lang="bn"><body style={{margin:0,minHeight:'100vh',display:'grid',placeItems:'center',background:'#f7f8fc',color:'#171a33',fontFamily:'system-ui,sans-serif',textAlign:'center',lineHeight:1.6}}>
    <title>সমস্যা হয়েছে · Something went wrong</title>
    <main style={{maxWidth:460,padding:32}}>
      <h1 style={{color:'#2e3192',fontSize:'1.4rem',margin:'0 0 8px'}}>দুঃখিত, পেজটি খোলা যায়নি</h1>
      <p style={{margin:'0 0 4px'}}>একটু পরে আবার চেষ্টা করুন।</p>
      <p style={{margin:'0 0 20px',color:'#5b6082'}}>Sorry, this page could not open. Please try again in a moment.</p>
      <button onClick={()=>retry()} style={{background:'#2e3192',color:'#fff',border:0,borderRadius:10,padding:'12px 22px',fontSize:'1rem',fontWeight:600,cursor:'pointer'}}>আবার চেষ্টা করুন · Try again</button>
    </main>
  </body></html>;
}
// i18n-scan-allow-end
