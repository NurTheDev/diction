import '@/app/globals.css';
import type { Metadata } from "next";
import { PortalShell } from "@/components/portal/portal-shell";
import { featureAccess } from "@/lib/admin/individual-permissions";
import { getPortalUser } from "@/lib/portal-guard";

/* Installed from any page here, the home-screen app opens on the teacher home, and iPhones can then receive push (roadmap #18). */
export const metadata: Metadata = { robots: { index: false, follow: false }, manifest: "/teacher.webmanifest" };

export default async function TeacherPortalLayout({ children }: { children: React.ReactNode }) {
  const user = await getPortalUser("teacher");
  const canExams = !!user && featureAccess(user.role, user.featurePermissions, "exams", "read");
  return <PortalShell role="teacher" hidden={canExams ? [] : ["marks"]}>{children}</PortalShell>;
}
