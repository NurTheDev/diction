/** One teacher, from the two lists that hold them: the website profile and the login. Pure, so it is testable. */
export type TeacherProfile={id:string;user:string;nameBn:string;nameEn:string};
export type TeacherLogin={id:string;name:string};

const key=(name:string)=>name.normalize('NFKC').toLowerCase().replace(/[.,]/g,' ').replace(/\s+/g,' ').trim();

/**
 * A saved link always wins. Without one, a profile and a login with the same name (Bangla or English) are
 * the same person, but only when that name is on one profile and one login: two people of one name stay apart
 * until staff join them.
 */
export function joinTeachers<P extends TeacherProfile,L extends TeacherLogin>(profiles:readonly P[],logins:readonly L[]):{profile?:P;login?:L}[]{
  const byId=new Map(logins.map(login=>[login.id,login])),taken=new Set<string>(),joined=new Map<string,L>();
  for(const profile of profiles){
    const login=byId.get(profile.user);
    if(login&&!taken.has(login.id)){taken.add(login.id);joined.set(profile.id,login)}
  }
  const free=profiles.filter(profile=>!joined.has(profile.id)),names=(profile:P)=>new Set([key(profile.nameBn),key(profile.nameEn)]);
  for(const login of logins){
    if(taken.has(login.id)||logins.filter(other=>key(other.name)===key(login.name)).length>1)continue;
    const same=free.filter(profile=>names(profile).has(key(login.name)));
    if(same.length!==1||joined.has(same[0].id))continue;
    taken.add(login.id);joined.set(same[0].id,login);
  }
  return [...profiles.map(profile=>({profile,login:joined.get(profile.id)})),...logins.filter(login=>!taken.has(login.id)).map(login=>({login}))];
}
