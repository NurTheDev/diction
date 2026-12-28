import {NextResponse} from 'next/server';
import {getCurrentUser} from '@/lib/current-user';
import {storedFile} from '@/lib/cloud/files';
import {readablePosts} from '@/lib/portal/class-posts';
import {LearningMaterial} from '@/models/LearningMaterial';
import {idSchema} from '@/schemas/admin';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const refuse=(error:string,status:number)=>NextResponse.json({error},{status,headers:{'Cache-Control':'private, no-store'}});

/** The file itself, only for somebody whose class it is for. Students and parents never get a draft. */
export async function GET(_:Request,{params}:{params:Promise<{id:string}>}){
  try{
    const user=await getCurrentUser();
    if(!user||user.mustChangePassword)return refuse('unauthorized',401);
    const {id}=await params;
    if(!idSchema.safeParse(id).success)return refuse('not found',404);
    const file=await LearningMaterial.findOne({$and:[{_id:id,...(['student','parent'].includes(user.role)?{published:true}:{})},await readablePosts(user)]}).select('+data');
    const bytes=file&&await storedFile('learningmaterials',id,file.data);
    if(!bytes)return refuse('not found',404);
    return new Response(new Uint8Array(bytes),{headers:{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="diction-material-${id}.pdf"`,
      'Content-Length':String(bytes.length),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
  }catch{return refuse('unavailable',503)}
}
