import {NextResponse} from 'next/server';
import {getAdmin} from '@/lib/admin/guard';
import {importKinds,importTemplate,type ImportKind} from '@/lib/admin/csv-import-format';
import {noStore} from '@/lib/practice-security';

export const runtime='nodejs';
export async function GET(_request:Request,{params}:{params:Promise<{kind:string}>}){
  const admin=await getAdmin();
  if(!admin)return NextResponse.json({error:'unauthorized'},{status:403,headers:noStore});
  const {kind}=await params;
  if(!importKinds.includes(kind as ImportKind))return NextResponse.json({error:'not found'},{status:404,headers:noStore});
  return new Response(importTemplate(kind as ImportKind),{headers:{
    ...noStore,'Content-Type':'text/csv; charset=utf-8',
    'Content-Disposition':`attachment; filename="diction-import-${kind}.csv"`,
  }});
}
