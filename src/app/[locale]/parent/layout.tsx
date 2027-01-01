import '@/app/globals.css';
import type { Metadata } from "next";
import { PortalShell } from "@/components/portal/portal-shell";

/* Installed from any page here, the home-screen app opens on the parent home, and iPhones can then receive push (roadmap #18). */
export const metadata: Metadata = { robots: { index: false, follow: false }, manifest: "/parent.webmanifest" };

export default function ParentPortalLayout({ children }: { children: React.ReactNode }) {
  return <PortalShell role="parent">{children}</PortalShell>;
}
