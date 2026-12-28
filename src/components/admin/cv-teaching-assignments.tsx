'use client';

import {useEffect,useMemo,useState} from 'react';
import {useTranslations} from 'next-intl';
import {Check,ChevronDown,Minus,Pencil,Plus,Trash2,X} from 'lucide-react';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {
  formatTeachingClassesLabel,formatTeachingSubjectsLabel,subjectLabel,
} from '@/lib/teachers/cv-ui';
import {
  ALL_SUBJECTS,CLASS_STAGES,SUBJECT_GROUPS,groupAssignments,
  type TeachingAssignment,type TeachingAssignmentGroup,
} from '@/lib/teachers/teaching-assignments';
import {CLASS_GRADES,TAUGHT_GRADES,offeredGrades} from '@/lib/classes/class-catalog';
import {TEACHER_SUBJECTS} from '@/lib/teachers/vocab';

const pairKey=(classLevel:string,subject:string)=>`${classLevel}:${subject}`;
const sortLevels=(levels:readonly string[])=>[...new Set(levels)].sort((a,b)=>Number(a)-Number(b));
const sortSubjects=(subjects:readonly string[])=>
  TEACHER_SUBJECTS.filter(subject=>subjects.includes(subject));

/**
 * Class–subject capability builder:
 *  - Select any mix of classes (via stage shortcuts or individual class pills 4–12).
 *  - Select any mix of subjects (via academic group toggles or individual chips).
 *  - Add cleanly into auto-grouped rules, edit any rule, or tweak one subject for one class.
 *  - Always stores exact `{classLevel, subject}` pairs with zero cross-product guessing.
 */
export function CvTeachingAssignments({initial=[],digits='bn',resetKey}:{
  initial?:TeachingAssignment[];digits?:Digits;resetKey?:unknown;
}){
  const t=useTranslations('teacherCvs');
  const [pairs,setPairs]=useState<TeachingAssignment[]>(initial);
  const [touched,setTouched]=useState(false);
  const [selectedClasses,setSelectedClasses]=useState<string[]>([]);
  const [selectedSubjects,setSelectedSubjects]=useState<string[]>([]);
  const [editingLevels,setEditingLevels]=useState<string[]|null>(null);
  const [view,setView]=useState<'grouped'|'byClass'>('grouped');
  const [expandedSubjects,setExpandedSubjects]=useState<Record<string,boolean>>({});
  const [expandedClasses,setExpandedClasses]=useState<Record<string,boolean>>({});

  useEffect(()=>{
    setPairs(initial);
    setTouched(false);
    setSelectedClasses([]);
    setSelectedSubjects([]);
    setEditingLevels(null);
    setExpandedSubjects({});
    setExpandedClasses({});
  },[resetKey]);

  const classCounts=useMemo(()=>{
    const counts=new Map<string,number>();
    for(const pair of pairs)counts.set(pair.classLevel,(counts.get(pair.classLevel)||0)+1);
    return counts;
  },[pairs]);

  const groups=useMemo(()=>groupAssignments(pairs),[pairs]);
  const perClass=useMemo(()=>{
    const map=new Map<string,string[]>();
    for(const pair of pairs){
      const list=map.get(pair.classLevel)||[];
      list.push(pair.subject);
      map.set(pair.classLevel,list);
    }
    return CLASS_GRADES
      .filter(level=>map.has(level))
      .map(level=>({level,subjects:sortSubjects(map.get(level)||[])}));
  },[pairs]);

  const commitPairs=(nextKeys:Set<string>)=>{
    setTouched(true);
    const next=[...nextKeys].map(key=>{
      const [classLevel,subject]=key.split(':');
      return {classLevel,subject};
    }).sort((a,b)=>Number(a.classLevel)-Number(b.classLevel)||
      TEACHER_SUBJECTS.indexOf(a.subject as typeof TEACHER_SUBJECTS[number])-TEACHER_SUBJECTS.indexOf(b.subject as typeof TEACHER_SUBJECTS[number]));
    setPairs(next);
  };

  const toggleClass=(level:string)=>{
    setSelectedClasses(current=>current.includes(level)
      ?current.filter(value=>value!==level)
      :sortLevels([...current,level]));
  };

  const toggleManyClasses=(levels:readonly string[])=>{
    setSelectedClasses(current=>{
      const allSelected=levels.every(level=>current.includes(level));
      if(allSelected)return current.filter(level=>!levels.includes(level));
      return sortLevels([...current,...levels]);
    });
  };

  const toggleSubject=(subject:string)=>{
    setSelectedSubjects(current=>current.includes(subject)
      ?current.filter(value=>value!==subject)
      :sortSubjects([...current,subject]));
  };

  const toggleManySubjects=(subjects:readonly string[])=>{
    setSelectedSubjects(current=>{
      const allSelected=subjects.every(subject=>current.includes(subject));
      if(allSelected)return current.filter(subject=>!subjects.includes(subject));
      return sortSubjects([...current,...subjects]);
    });
  };

  const applySelection=()=>{
    if(!selectedClasses.length||!selectedSubjects.length)return;
    const keys=new Set(pairs.map(pair=>pairKey(pair.classLevel,pair.subject)));
    if(editingLevels){
      for(const level of editingLevels){
        for(const subject of TEACHER_SUBJECTS)keys.delete(pairKey(level,subject));
      }
    }
    for(const level of selectedClasses){
      for(const subject of selectedSubjects)keys.add(pairKey(level,subject));
    }
    commitPairs(keys);
    setSelectedClasses([]);
    setSelectedSubjects([]);
    setEditingLevels(null);
  };

  const removePairs=(levels:readonly string[],subjects:readonly string[])=>{
    const keys=new Set(pairs.map(pair=>pairKey(pair.classLevel,pair.subject)));
    for(const level of levels){
      for(const subject of subjects)keys.delete(pairKey(level,subject));
    }
    commitPairs(keys);
    if(editingLevels&&levels.every(level=>editingLevels.includes(level))&&subjects.length===TEACHER_SUBJECTS.length){
      setEditingLevels(null);
    }
  };

  const startEditGroup=(group:TeachingAssignmentGroup)=>{
    setEditingLevels([...group.levels]);
    setSelectedClasses([...group.levels]);
    setSelectedSubjects([...group.subjects]);
  };

  const startEditClass=(level:string,subjects:readonly string[])=>{
    setEditingLevels([level]);
    setSelectedClasses([level]);
    setSelectedSubjects([...subjects]);
  };

  const cancelEdit=()=>{
    setEditingLevels(null);
    setSelectedClasses([]);
    setSelectedSubjects([]);
  };

  const clearAll=()=>{
    setEditingLevels(null);
    setSelectedClasses([]);
    setSelectedSubjects([]);
    commitPairs(new Set());
  };

  const allClassesSelected=TAUGHT_GRADES.every(level=>selectedClasses.includes(level));
  const allSubjectsSelected=ALL_SUBJECTS.every(subject=>selectedSubjects.includes(subject));
  const canApply=selectedClasses.length>0&&selectedSubjects.length>0;

  return <fieldset className="cv-teaching" data-cv-teaching="">
    <legend>{t('teaching.title')}</legend>
    <p className="admin-help cv-teaching-lead">{t('teaching.hint')}</p>
    {(!initial.length&&!pairs.length)&&<p className="admin-help cv-teaching-legacy" data-cv-legacy="">{t('teaching.unverified')}</p>}

    {/* Interactive rule builder: pick classes + pick subjects -> Add to list */}
    <div className={`cv-teaching-builder${editingLevels?' is-editing':''}`} data-cv-teaching-builder="">
      {editingLevels&&<div className="cv-teaching-editing-bar">
        <span>{t('teaching.editingBadge',{classes:formatTeachingClassesLabel(t,editingLevels,digits)})}</span>
        <button type="button" className="cv-teaching-link-btn" onClick={cancelEdit}>{t('teaching.cancelEdit')}</button>
      </div>}

      {/* Step 1: Classes */}
      <div className="cv-teaching-step">
        <div className="cv-teaching-step-head">
          <span className="cv-teaching-step-label">{t('teaching.stepClasses')}</span>
          <div className="cv-teaching-quick-links">
            <button type="button" className={`cv-teaching-text-btn${allClassesSelected?' is-active':''}`}
              onClick={()=>toggleManyClasses(TAUGHT_GRADES)}>{t('teaching.allClasses')}</button>
            {selectedClasses.length>0&&<button type="button" className="cv-teaching-text-btn"
              onClick={()=>setSelectedClasses([])}>{t('teaching.clearSelection')}</button>}
          </div>
        </div>
        <div className="cv-teaching-stages" role="group" aria-label={t('teaching.stepClasses')}>
          {CLASS_STAGES.map(stage=>{
            const hitCount=stage.levels.filter(level=>selectedClasses.includes(level)).length;
            const full=hitCount===stage.levels.length;
            const partial=hitCount>0&&!full;
            return <button type="button" key={stage.key}
              aria-pressed={full}
              data-stage={stage.key}
              className={`cv-teaching-stage${full?' is-active':partial?' is-partial':''}`}
              onClick={()=>toggleManyClasses(stage.levels)}>
              {t(`teaching.stages.${stage.key}`)}
            </button>;
          })}
        </div>
        <div className="cv-teaching-class-grid">
          {offeredGrades(...classCounts.keys(),...selectedClasses).map(level=>{
            const active=selectedClasses.includes(level);
            const assignedCount=classCounts.get(level)||0;
            const num=formatNumber(Number(level),digits);
            return <button type="button" key={level}
              aria-pressed={active}
              aria-label={assignedCount>0?t('teaching.assignedDot',{level:num,count:formatNumber(assignedCount,digits)}):t('teaching.classToggleAria',{level:num})}
              data-class-pill={level}
              className={`cv-teaching-class-pill${active?' is-active':''}${assignedCount>0?' has-assigned':''}`}
              onClick={()=>toggleClass(level)}>
              <span>{num}</span>
              {assignedCount>0&&<i className="cv-teaching-dot" aria-hidden="true"/>}
            </button>;
          })}
        </div>
      </div>

      {/* Step 2: Subjects */}
      <div className="cv-teaching-step">
        <div className="cv-teaching-step-head">
          <span className="cv-teaching-step-label">{t('teaching.stepSubjects')}</span>
          <div className="cv-teaching-quick-links">
            <button type="button" className={`cv-teaching-text-btn${allSubjectsSelected?' is-active':''}`}
              aria-pressed={allSubjectsSelected}
              data-bundle="all"
              onClick={()=>toggleManySubjects(ALL_SUBJECTS)}>{t('teaching.bundles.all')}</button>
            {selectedSubjects.length>0&&<button type="button" className="cv-teaching-text-btn"
              onClick={()=>setSelectedSubjects([])}>{t('teaching.clearSelection')}</button>}
          </div>
        </div>
        <div className="cv-teaching-subject-groups" role="group" aria-label={t('teaching.stepSubjects')}>
          {SUBJECT_GROUPS.map(group=>{
            const hitCount=group.subjects.filter(subject=>selectedSubjects.includes(subject)).length;
            const full=hitCount===group.subjects.length;
            const partial=hitCount>0&&!full;
            const isSingleOther=group.key==='other';
            return <div key={group.key} className="cv-teaching-group-row">
              {!isSingleOther&&<button type="button"
                aria-pressed={full}
                data-bundle={group.key}
                className={`cv-teaching-group-toggle${full?' is-active':partial?' is-partial':''}`}
                onClick={()=>toggleManySubjects(group.subjects)}>
                {full?<Check size={13} aria-hidden="true"/>:partial?<Minus size={13} aria-hidden="true"/>:null}
                <span>{t(`teaching.bundles.${group.key}`)}</span>
              </button>}
              <div className="cv-teaching-subject-chips">
                {group.subjects.map(subject=>{
                  const active=selectedSubjects.includes(subject);
                  return <button type="button" key={subject}
                    aria-pressed={active}
                    data-subject-pill={subject}
                    className={`cv-teaching-chip${active?' is-active':''}`}
                    onClick={()=>toggleSubject(subject)}>
                    {active&&<Check size={13} aria-hidden="true"/>}
                    <span>{subjectLabel(t,subject)}</span>
                  </button>;
                })}
              </div>
            </div>;
          })}
        </div>
      </div>

      {/* Live preview + Add / Save action */}
      <div className="cv-teaching-apply-bar">
        <div className="cv-teaching-preview">
          {canApply
            ?<>
              <strong>{formatTeachingClassesLabel(t,selectedClasses,digits)}</strong>
              <span aria-hidden="true"> · </span>
              <span>{formatTeachingSubjectsLabel(t,selectedSubjects,digits)}</span>
            </>
            :<span className="admin-help">{t('teaching.pickHint')}</span>}
        </div>
        <div className="cv-teaching-apply-actions">
          {editingLevels&&<button type="button" className="admin-mini-button" onClick={cancelEdit}>{t('teaching.cancelEdit')}</button>}
          <button type="button" className="button button-navy cv-teaching-add-btn"
            disabled={!canApply}
            data-cv-teaching-apply=""
            onClick={applySelection}>
            {editingLevels?<Check size={15} aria-hidden="true"/>:<Plus size={15} aria-hidden="true"/>}
            <span>{editingLevels?t('teaching.saveGroup'):t('teaching.addGroup')}</span>
          </button>
        </div>
      </div>
    </div>

    {/* Confirmed assignments summary */}
    <div className="cv-teaching-summary-panel" data-cv-teaching-list="">
      <div className="cv-teaching-summary-head">
        <span className="cv-teaching-summary-title">
          {pairs.length>0
            ?t('teaching.assignedTitle',{count:formatNumber(pairs.length,digits)})
            :t('teaching.assignedEmpty')}
        </span>
        {pairs.length>0&&<div className="cv-teaching-summary-controls">
          <div className="cv-teaching-view-toggle" role="group">
            <button type="button" aria-pressed={view==='grouped'}
              className={view==='grouped'?'is-active':''}
              data-cv-view="grouped"
              onClick={()=>setView('grouped')}>{t('teaching.viewGrouped')}</button>
            <button type="button" aria-pressed={view==='byClass'}
              className={view==='byClass'?'is-active':''}
              data-cv-view="byClass"
              onClick={()=>setView('byClass')}>{t('teaching.viewByClass')}</button>
          </div>
          <button type="button" className="cv-teaching-text-btn is-danger" onClick={clearAll}>
            {t('teaching.clearAll')}
          </button>
        </div>}
      </div>

      {pairs.length>0&&view==='grouped'&&<div className="cv-teaching-cards">
        {groups.map(group=>{
          const groupKey=`${group.levels.join(',')}:${group.subjects.join(',')}`;
          const classesText=formatTeachingClassesLabel(t,group.levels,digits);
          const showChipsByDefault=group.subjects.length<=6;
          const chipsOpen=showChipsByDefault||Boolean(expandedSubjects[groupKey]);
          const classesOpen=Boolean(expandedClasses[groupKey]);
          const bundleLabel=group.bundleKey?t(`teaching.bundles.${group.bundleKey}`):null;
          return <article key={groupKey} className="cv-teaching-card" data-cv-teaching-group={group.levels.join(',')}>
            <div className="cv-teaching-card-head">
              <div className="cv-teaching-card-title">
                <strong>{classesText}</strong>
                {bundleLabel
                  ?<span className="cv-teaching-badge is-bundle">{bundleLabel} · {formatNumber(group.subjects.length,digits)}</span>
                  :<span className="cv-teaching-badge">{t('teaching.selected',{count:formatNumber(group.subjects.length,digits)})}</span>}
              </div>
              <div className="cv-teaching-card-actions">
                <button type="button" className="cv-teaching-icon-btn"
                  aria-label={`${t('teaching.edit')} ${classesText}`}
                  title={t('teaching.edit')}
                  onClick={()=>startEditGroup(group)}>
                  <Pencil size={14} aria-hidden="true"/>
                </button>
                <button type="button" className="cv-teaching-icon-btn is-danger"
                  aria-label={`${t('teaching.removeGroup')} ${classesText}`}
                  title={t('teaching.removeGroup')}
                  onClick={()=>removePairs(group.levels,TEACHER_SUBJECTS)}>
                  <Trash2 size={14} aria-hidden="true"/>
                </button>
              </div>
            </div>

            {chipsOpen&&<div className="cv-teaching-assigned-chips">
              {group.subjects.map(subject=>{
                const sLabel=subjectLabel(t,subject);
                return <span key={subject} className="cv-teaching-pill-tag">
                  <span>{sLabel}</span>
                  <button type="button"
                    aria-label={t('teaching.removeSubjectFromGroup',{subject:sLabel,classes:classesText})}
                    onClick={()=>removePairs(group.levels,[subject])}>
                    <X size={12} aria-hidden="true"/>
                  </button>
                </span>;
              })}
            </div>}

            {(!showChipsByDefault||group.levels.length>1)&&<div className="cv-teaching-card-foot">
              {!showChipsByDefault&&<button type="button" className="cv-teaching-expand-btn"
                aria-expanded={chipsOpen}
                onClick={()=>setExpandedSubjects(current=>({...current,[groupKey]:!current[groupKey]}))}>
                <span>{chipsOpen?t('teaching.hideSubjects'):t('teaching.showSubjects',{count:formatNumber(group.subjects.length,digits)})}</span>
                <ChevronDown size={14} aria-hidden="true"/>
              </button>}
              {group.levels.length>1&&<button type="button" className="cv-teaching-expand-btn"
                aria-expanded={classesOpen}
                onClick={()=>setExpandedClasses(current=>({...current,[groupKey]:!current[groupKey]}))}>
                <span>{classesOpen?t('teaching.hidePerClass'):t('teaching.adjustPerClass')}</span>
                <ChevronDown size={14} aria-hidden="true"/>
              </button>}
            </div>}

            {group.levels.length>1&&classesOpen&&<div className="cv-teaching-split-list">
              {group.levels.map(level=>{
                const num=formatNumber(Number(level),digits);
                return <div key={level} className="cv-teaching-split-row" data-cv-teaching-class-row={level}>
                  <span className="cv-teaching-split-label">{t('teaching.classNumber',{level:num})}</span>
                  <div className="cv-teaching-assigned-chips">
                    {group.subjects.map(subject=>{
                      const sLabel=subjectLabel(t,subject);
                      return <span key={subject} className="cv-teaching-pill-tag is-compact">
                        <span>{sLabel}</span>
                        <button type="button"
                          aria-label={t('teaching.removeSubjectFromClass',{subject:sLabel,level:num})}
                          onClick={()=>removePairs([level],[subject])}>
                          <X size={12} aria-hidden="true"/>
                        </button>
                      </span>;
                    })}
                  </div>
                </div>;
              })}
            </div>}
          </article>;
        })}
      </div>}

      {pairs.length>0&&view==='byClass'&&<div className="cv-teaching-cards">
        {perClass.map(({level,subjects})=>{
          const num=formatNumber(Number(level),digits);
          const label=t('teaching.classNumber',{level:num});
          return <article key={level} className="cv-teaching-card is-class-row" data-cv-teaching-class-row={level}>
            <div className="cv-teaching-card-head">
              <div className="cv-teaching-card-title">
                <strong>{label}</strong>
                <span className="cv-teaching-badge">{formatTeachingSubjectsLabel(t,subjects,digits)}</span>
              </div>
              <div className="cv-teaching-card-actions">
                <button type="button" className="cv-teaching-icon-btn"
                  aria-label={`${t('teaching.edit')} ${label}`}
                  title={t('teaching.edit')}
                  onClick={()=>startEditClass(level,subjects)}>
                  <Pencil size={14} aria-hidden="true"/>
                </button>
                <button type="button" className="cv-teaching-icon-btn is-danger"
                  aria-label={`${t('teaching.removeGroup')} ${label}`}
                  title={t('teaching.removeGroup')}
                  onClick={()=>removePairs([level],TEACHER_SUBJECTS)}>
                  <Trash2 size={14} aria-hidden="true"/>
                </button>
              </div>
            </div>
            <div className="cv-teaching-assigned-chips">
              {subjects.map(subject=>{
                const sLabel=subjectLabel(t,subject);
                return <span key={subject} className="cv-teaching-pill-tag">
                  <span>{sLabel}</span>
                  <button type="button"
                    aria-label={t('teaching.removeSubjectFromClass',{subject:sLabel,level:num})}
                    onClick={()=>removePairs([level],[subject])}>
                    <X size={12} aria-hidden="true"/>
                  </button>
                </span>;
              })}
            </div>
          </article>;
        })}
      </div>}
    </div>

    {(touched||initial.length>0)&&<input type="hidden" name="teachingAssignments" value={JSON.stringify(pairs)}/>}
  </fieldset>;
}
