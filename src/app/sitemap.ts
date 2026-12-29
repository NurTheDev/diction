import type {MetadataRoute} from 'next';
import {practiceList} from '@/lib/content/practice-tests';
import {getPublicSheets} from '@/lib/content/public-sheets';
import {publicEditorial} from '@/lib/content/editorial';
import {publishedCourseGrades} from '@/lib/content/course';
import {gradeParam} from '@/lib/content/class-pages';
import {getPublicFaculty} from '@/lib/content/faculty';
import {listPublishedAchievements} from '@/lib/content/achievements';
import {siteOrigin} from '@/lib/seo/site-url';

export const dynamic='force-dynamic';
const pages=['','about','courses','teachers','facilities','contact','study-buddy','admission','trial-class',
  'demo-classes','blog','practice-tests','lecture-sheets','gallery','notices','results','privacy','terms',
  'alumni','achievements'];

/** Sitemaps contain only public routes and published content, never student/guardian records. */
export default async function sitemap():Promise<MetadataRoute.Sitemap>{
  const origin=siteOrigin();
  // Even if a content collection is temporarily unavailable, keep the static public pages discoverable.
  const [posts,sheets,practice,grades,achievements,teachers]=await Promise.allSettled([
    publicEditorial('blog','en'),getPublicSheets(),practiceList(),publishedCourseGrades(),listPublishedAchievements(),getPublicFaculty('bn'),
  ]);
  const value=<T,>(result:PromiseSettledResult<T[]>):T[]=>result.status==='fulfilled'?result.value:[];
  const paths=[
    ...pages.map(path=>({path,priority:path?0.7:1,lastModified:undefined as Date|undefined})),
    ...value(grades).map(grade=>({path:`courses/${gradeParam(grade)}`,priority:0.7,lastModified:undefined})),
    ...value(practice).map(test=>({path:`practice-tests/${test.slug}`,priority:0.6,lastModified:undefined})),
    ...value(sheets).map(sheet=>({path:`lecture-sheets/${sheet.slug}`,priority:0.6,lastModified:sheet.updatedAt})),
    ...value(posts).map(post=>({path:`blog/${post.slug}`,priority:0.6,lastModified:undefined})),
    ...value(teachers).map(teacher=>({path:`teachers/${teacher.id}`,priority:0.6,lastModified:undefined})),
    ...value(achievements).map(item=>({path:`achievements/${item.slug}`,priority:0.6,lastModified:undefined})),
  ];
  return paths.flatMap(({path,priority,lastModified})=>{
    const suffix=path?`/${path}`:'';
    const languages={'bn-BD':`${origin}/bn${suffix}`,en:`${origin}/en${suffix}`};
    return (['bn','en'] as const).map(locale=>({url:`${origin}/${locale}${suffix}`,
      alternates:{languages},...(lastModified?{lastModified}:{}),changeFrequency:'weekly' as const,priority}));
  });
}
