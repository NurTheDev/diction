'use client';
/**
 * The visitors list's filter block.
 *
 * Starts collapsed on desktop and phone alike so the list stays uncluttered until the operator clicks
 * Filter; the active filter count stays visible right on the button. The two date filters use our
 * calendar popover rather than native `type="date"`.
 */
import {type ReactNode} from 'react';
import {DayField} from '@/components/admin/popover';
import {ListFilters} from '@/components/admin/list-pattern';
import type {Digits} from '@/lib/admin/format';

/** The filter panel: collapsed by default, opens when clicked, and displays any active filter count. */
export function LeadFilters({label,active,children}:{label:string;active:string;children:ReactNode}){
  return <ListFilters kind="lead" label={label} active={active} defaultOpen={false}>{children}</ListFilters>;
}

/**
 * One date filter — the pattern's own day field, named for this page. The value travels in a hidden
 * input under the name the query already reads, and what the operator sees is the day in their own
 * format, so there is nothing native left to misread.
 */
export function FilterDayField(props:{name:string;value:string;placeholder:string;buttonLabel?:string;clearLabel:string;digits:Digits;language:'bn'|'en'}){
  return <DayField {...props}/>;
}
