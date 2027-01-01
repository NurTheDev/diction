import {
  BookOpen, Bot, CalendarCheck, CalendarDays, CalendarRange, ChartColumn, CirclePlay, ClipboardList, ContactRound,
  FileText, Handshake, House, ListChecks, Bell, Mic, NotebookPen, Pencil, TimerReset, TrendingUp, UserCheck, Wallet, WalletCards,
  BookOpenCheck, Clock, MessageSquareHeart, PhoneCall, QrCode, Sun, type LucideIcon,
} from 'lucide-react';
import type { DoorKey } from '@/lib/portal/doors';

export const DOOR_ICONS: Record<DoorKey, LucideIcon> = {
  home: House, examRoutine: CalendarDays, results: ChartColumn, homework: NotebookPen, fees: Wallet, progress: TrendingUp,
  weekly: CalendarRange, history: CalendarCheck, notices: Bell, materials: FileText, study: BookOpen, modelTests: ClipboardList,
  practice: TimerReset, ai: Bot, meetings: Handshake, videos: CirclePlay, voice: Mic, rollCall: UserCheck, marks: Pencil,
  classResults: ChartColumn, routine: Clock, tasks: ListChecks, records: ContactRound, unpaid: WalletCards, visitors: PhoneCall, lessons: BookOpenCheck, today: Sun, classTime: QrCode, suggest: MessageSquareHeart,
};
