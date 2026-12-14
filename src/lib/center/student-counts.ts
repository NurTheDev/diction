import 'server-only';
import {CenterStudent} from '@/models/CenterRecords';

export type StudentCounts = {
  total: number;
  active: number;
  held: number;
  removed: number;
  error: boolean;
};

// Undoing an imported workbook can leave a technical removed row. It is not a
// student the operator removed, and the Removed students page excludes it too.
export const visibleRemovedFilter = {
  status: 'removed',
  'removal.reason': {$not: /^(?:Workbook import undo:|Import undo:)/},
} as const;

// The directory's "show removed" view uses the same definition as the strip
// and the separate Removed page, including when a name search is active.
export function studentDirectoryStatusFilter(status: string, includeRemoved: boolean): Record<string, unknown> {
  if (status === 'removed') return {...visibleRemovedFilter};
  if (status === 'active' || status === 'on_hold') return {status};
  if (includeRemoved) return {
    $or: [{status: {$in: ['active', 'on_hold']}}, visibleRemovedFilter],
  };
  return {status: {$ne: 'removed'}};
}

export async function readStudentCounts(): Promise<StudentCounts> {
  try {
    const [active, held, removed] = await Promise.all([
      CenterStudent.countDocuments({status: 'active'}),
      CenterStudent.countDocuments({status: 'on_hold'}),
      CenterStudent.countDocuments(visibleRemovedFilter),
    ]);
    return {total: active + held + removed, active, held, removed, error: false};
  } catch {
    // Never render an unavailable count as a real zero.
    return {total: 0, active: 0, held: 0, removed: 0, error: true};
  }
}
