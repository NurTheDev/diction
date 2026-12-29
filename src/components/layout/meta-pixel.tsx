"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { META_PIXEL_ID, pixelAllowed } from "@/lib/meta-pixel";

type Fbq = { (...args: unknown[]): void; callMethod?: (...args: unknown[]) => void; queue: unknown[][]; push: unknown; loaded: boolean; version: string; disablePushState?: boolean };
type FbWindow = Window & { fbq?: Fbq; _fbq?: Fbq };

/** Facebook's own snippet, started by hand: it may count a page view and nothing else, no clicks and no form fields. */
function start(w: FbWindow): Fbq {
  if (w.fbq) return w.fbq;
  const fbq = ((...args: unknown[]) => { if (fbq.callMethod) fbq.callMethod(...args); else fbq.queue.push(args); }) as Fbq;
  Object.assign(fbq, { queue: [], push: fbq, loaded: true, version: "2.0", disablePushState: true });
  w.fbq = w._fbq = fbq;
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.append(script);
  fbq("set", "autoConfig", false, META_PIXEL_ID);
  fbq("init", META_PIXEL_ID);
  return fbq;
}

export function MetaPixel() {
  const path = usePathname(), allowed = pixelAllowed(path || "");
  useEffect(() => {
    // The owner's own computer and the test site are not visitors.
    if (!allowed || process.env.NODE_ENV !== "production" || /^(localhost|127\.|192\.168\.)/.test(location.hostname)) return;
    start(window as FbWindow)("track", "PageView");
  }, [path, allowed]);
  return allowed ? (
    <noscript>
      <img height="1" width="1" alt="" style={{ display: "none" }} src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`} />
    </noscript>
  ) : null;
}
