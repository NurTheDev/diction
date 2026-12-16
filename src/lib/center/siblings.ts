import 'server-only';
import { CenterStudent } from '@/models/CenterRecords';

/** #10 · Other current students on the same guardian number: the sibling rule's evidence. */
export async function siblingCount(studentId: string, guardianPhone: string): Promise<number> {
  if (!/^01[3-9]\d{8}$/.test(guardianPhone || '')) return 0;
  return CenterStudent.countDocuments({ _id: { $ne: studentId }, guardianPhone, status: { $in: ['active', 'on_hold'] } });
}
