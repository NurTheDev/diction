import {CenterSettings} from '@/models/CenterRecords';

/** The roles switched off in Role Management. One reader for every guard, portal page and night job. */
export async function disabledRoles():Promise<string[]>{
  const settings=await CenterSettings.findOne({}).select('disabledRoles').lean<{disabledRoles?:string[]}|null>();
  return settings?.disabledRoles||[];
}
/** A failed read throws on purpose: a page that cannot check the switch shows an error, never the data. */
export const roleDisabled=async(role:string)=>(await disabledRoles()).includes(role);
