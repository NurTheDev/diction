import '@/app/globals.css';
import type { Metadata } from "next";
import { PortalShell } from "@/components/portal/portal-shell";

/* Installed from any page here, the home-screen app opens on the student home, and iPhones can then receive push (roadmap #18). */
export const metadata: Metadata = { robots: { index: false, follow: false }, manifest: "/student.webmanifest" };

export default function StudentPortalLayout({ children }: { children: React.ReactNode }) {
  return <PortalShell role="student">{children}</PortalShell>;
}
