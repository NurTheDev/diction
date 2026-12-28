import {getFeaturePermission} from '@/lib/admin/guard';
import {storedFile} from '@/lib/cloud/files';
import {PublicSheet} from '@/models/PublicSheet';
import {NextResponse} from 'next/server';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(_:Request,{params}:{params:Promise<{id:string}>}){try{const admin=await getFeaturePermission('sheets','read');if(!admin)return new Response(null,{status:401,headers:{'Cache-Control':'no-store'}});const {id}=await params;if(!/^[a-f0-9]{24}$/i.test(id))return new Response(null,{status:404});const doc=await PublicSheet.findById(id).select('+data').lean();const bytes=doc&&await storedFile('publicsheets',id,doc.data);if(!bytes)return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});return new NextResponse(new Uint8Array(bytes),{headers:{'Content-Type':'application/pdf','Content-Disposition':'inline; filename="lecture-sheet.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}})}catch{return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}})}}
