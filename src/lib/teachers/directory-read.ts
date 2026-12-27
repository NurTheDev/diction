import 'server-only';
import {TeacherContent} from '@/models/PublicContent';
import {TeacherCandidate} from '@/models/TeacherCandidate';
import {User} from '@/models/User';
import {classChoices, type ClassChoice} from '@/lib/classes/class-choices';
import {joinTeachers} from './directory';

export const TEACHER_VIEWS=['all','site','hidden','nologin'] as const;
export type TeacherView=(typeof TEACHER_VIEWS)[number];
type Pair={bn:string;en:string};
type Profile={id:string;user:string;nameBn:string;nameEn:string;qualification:Pair;photoUrl:string;published:boolean};
type Login={id:string;name:string;email:string;phone:string;active:boolean;classes:Pair[]};
export type TeacherRow={key:string;name:Pair;profile?:Profile;login?:Login;cv:string};

/**
 * Every teacher once. The name match needs both whole lists, so they are read whole and cut into pages after.
 * `logins` is false for somebody who only edits the website: they get the profiles and nothing about sign-in.
 * shortcut: reads up to 1,000 of each, save every pair as a link and page in the database beyond that.
 */
export async function teacherDirectory({logins,cvs}:{logins:boolean;cvs:boolean}):Promise<TeacherRow[]>{
  const [profiles,users,groups,hired]=await Promise.all([
    TeacherContent.find().select('name qualification photoUrl published user').sort({order:1,_id:1}).limit(1000).lean(),
    logins?User.find({role:'teacher'}).select('name email phone active').sort({name:1}).limit(1000).lean():[],
    logins?classChoices<ClassChoice&{teachers?:unknown[]}>('teachers'):[],
    cvs?TeacherCandidate.find({hiredAsTeacherId:{$ne:null}}).select('candidateId hiredAsTeacherId').limit(1000).lean<{candidateId:string;hiredAsTeacherId:unknown}[]>():[],
  ]);
  const classes=new Map<string,Pair[]>();
  for(const group of groups)for(const teacher of group.teachers||[])classes.set(String(teacher),[...(classes.get(String(teacher))||[]),{bn:group.name.bn,en:group.name.en||group.name.bn}]);
  const cv=new Map(hired.map(row=>[String(row.hiredAsTeacherId),row.candidateId]));
  return joinTeachers(
    profiles.map((row):Profile=>({id:String(row._id),user:row.user?String(row.user):'',nameBn:row.name.bn,nameEn:row.name.en,
      qualification:{bn:row.qualification.bn,en:row.qualification.en},photoUrl:row.photoUrl||'',published:row.published})),
    users.map((row):Login=>({id:String(row._id),name:row.name,email:row.email||'',phone:row.phone||'',active:row.active,classes:classes.get(String(row._id))||[]})),
  ).map(({profile,login})=>({key:profile?.id||login!.id,name:profile?{bn:profile.nameBn,en:profile.nameEn}:{bn:login!.name,en:login!.name},profile,login,
    cv:profile&&cv.get(profile.id)||''}));
}

export function findTeachers(rows:readonly TeacherRow[],query:string,view:TeacherView):TeacherRow[]{
  const wanted=query.normalize('NFKC').toLowerCase();
  return rows.filter(({name,profile,login})=>(view==='all'||(view==='nologin'?!login:!!profile&&profile.published===(view==='site')))
    &&(!wanted||[name.bn,name.en,login?.name,login?.email,login?.phone,profile?.qualification.bn,profile?.qualification.en]
      .some(text=>text?.normalize('NFKC').toLowerCase().includes(wanted))));
}
