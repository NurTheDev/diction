import type { Metadata } from "next";
import { InstallAppButton } from "@/components/admin/install-app-button";

/* Installed from any page here, the home-screen app opens on the teacher home, and iPhones can then receive push (roadmap #18). */
export const metadata: Metadata = { robots: { index: false, follow: false }, manifest: "/teacher.webmanifest" };

export default function TeacherPortalLayout({ children }: { children: React.ReactNode }) {
  return <><div className="portal-install"><InstallAppButton namespace="portalInstall" /></div>{children}</>;
}
