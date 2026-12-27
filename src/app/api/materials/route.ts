import {NextResponse} from 'next/server';
import {revalidatePath} from 'next/cache';
import {getCurrentUser} from '@/lib/current-user';
import {checkRateLimit} from '@/lib/rate-limit';
import {postTarget} from '@/lib/portal/class-posts';
import {requirePostWriter} from '@/lib/portal/post-writer';
import {LearningMaterial} from '@/models/LearningMaterial';
import {materialMetadataSchema,MAX_MATERIAL_BYTES,isPdf} from '@/schemas/materials';
import {audit} from '@/lib/admin/helpers';

export const runtime='nodejs';
const refuse=(error:string,status:number)=>NextResponse.json({error},{status});

/** Reads at most `limit` bytes, chunked requests included; null when there are more. */
async function boundedBody(request:Request,limit:number):Promise<Uint8Array<ArrayBuffer>|null>{
  const reader=request.body?.getReader(),chunks:Uint8Array[]=[];
  for(let total=0;reader;){
    const {value,done}=await reader.read();
    if(done)break;
    total+=value.byteLength;
    if(total>limit){await reader.cancel();return null}
    chunks.push(value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

/** A PDF for one class (or one shift of it), from the office or a teacher of that class. */
export async function POST(request:Request){
  try{
    const origin=request.headers.get('origin'),host=request.headers.get('host');
    if(!origin||!host||!process.env.NEXTAUTH_URL||new URL(origin).origin!==new URL(process.env.NEXTAUTH_URL).origin||new URL(origin).host!==host)return refuse('forbidden',403);
    if(!await getCurrentUser())return refuse('forbidden',401);
    const writer=await requirePostWriter().catch(()=>null);
    if(!writer)return refuse('forbidden',403);
    if(!await checkRateLimit(`material-upload:${writer.id}`,20))return refuse('rate',429);
    const type=request.headers.get('content-type')||'';
    if(!type.toLowerCase().startsWith('multipart/form-data;'))return refuse('invalid',400);
    const limit=MAX_MATERIAL_BYTES+128*1024,declared=Number(request.headers.get('content-length')||0);
    if(!Number.isFinite(declared)||declared>limit)return refuse('too_large',413);
    const buffer=await boundedBody(request,limit);
    if(!buffer)return refuse('too_large',413);
    const form=await new Response(buffer,{headers:{'content-type':type}}).formData().catch(()=>null);
    if(!form)return refuse('invalid',400);
    const meta=materialMetadataSchema.safeParse(Object.fromEntries(form.entries())),file=form.get('file');
    if(!meta.success||!(file instanceof File)||file.type!=='application/pdf'||file.size<5||file.size>MAX_MATERIAL_BYTES)return refuse('invalid',400);
    const bytes=Buffer.from(await file.arrayBuffer());
    if(!isPdf(bytes))return refuse('invalid',400);
    const target=await postTarget(writer,meta.data.classGroup,meta.data.shift);
    if(!target)return refuse('invalid',400);
    const item=await LearningMaterial.create({...target,title:{bn:meta.data.titleBn,en:meta.data.titleEn||meta.data.titleBn},
      description:{bn:meta.data.descriptionBn,en:meta.data.descriptionEn||meta.data.descriptionBn},
      data:bytes,bytes:bytes.length,createdBy:writer.id,published:form.get('send')==='1'});
    await audit(writer.id,'material.upload',String(item._id));
    for(const locale of ['bn','en'])for(const path of ['/admin/materials','/teacher/materials','/dashboard/materials','/parent/materials'])revalidatePath(`/${locale}${path}`);
    return NextResponse.json({ok:true},{status:201});
  }catch{console.error('Material upload failed.');return refuse('unavailable',400)}
}
