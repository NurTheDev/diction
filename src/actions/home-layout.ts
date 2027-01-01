'use server';
import {revalidatePath} from 'next/cache';
import {z} from 'zod';
import {requireAdmin} from '@/lib/admin/guard';
import {HOME_CARDS} from '@/lib/admin/home-layout';
import {User} from '@/models/User';

const choice=z.array(z.enum(HOME_CARDS)).max(HOME_CARDS.length).nullable();

/** An admin's own home page: the cards to show, in order. `null` goes back to the usual ones. */
export async function saveHomeLayout(cards:unknown):Promise<{ok:boolean}>{
  const admin=await requireAdmin(),parsed=choice.safeParse(cards);
  if(!parsed.success)return {ok:false};
  await User.updateOne({_id:admin.id},parsed.data?{$set:{homeLayout:[...new Set(parsed.data)]}}:{$unset:{homeLayout:1}});
  revalidatePath('/[locale]/admin','page');
  return {ok:true};
}
