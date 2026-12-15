import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { PublicEnhancements } from "@/components/layout/public-enhancements";
import { PwaRegister } from "@/components/layout/pwa-register";
import { SessionSplash } from "@/components/public/session-splash";
import { NumericDigitInputs } from "@/components/forms/numeric-digit-inputs";
import { PUBLIC_NAMESPACES, pickedMessages } from "@/i18n/client-namespaces";
import { routing } from "@/i18n/routing";
import { getPublicSettings } from "@/lib/content/settings";
import type { Metadata } from "next";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import {
  getMessages,
  getTranslations,
  setRequestLocale,
} from "next-intl/server";
import localFont from "next/font/local";
import { notFound } from "next/navigation";
import "../globals.css";
/* Bangla: Anek Bangla (EkType, OFL), one variable file for text, headings and figures — a modern face
   whose numerals read clearly at every size. Self-hosted in src/fonts. */
const bengali = localFont({
  src: "../../fonts/anek-bangla-bengali-wght.woff2",
  weight: "100 800",
  variable: "--font-bengali",
  display: "swap",
});
const bengaliDisplay = localFont({
  src: "../../fonts/anek-bangla-bengali-wght.woff2",
  weight: "100 800",
  variable: "--font-bengali-display",
  display: "swap",
});
const inter = localFont({
  src: "../../fonts/inter-latin-wght-normal.woff2",
  variable: "--font-inter",
  display: "swap",
});
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "seo" });
  const site = await getPublicSettings(locale);
  const nav = await getTranslations({ locale, namespace: "nav" });
  const title = `${site.name} | ${nav("since")}`;
  return {
    metadataBase: new URL(process.env.NEXTAUTH_URL || "http://localhost:3000"),
    title: { default: title, template: `%s | ${site.name}` },
    description: t("description"),
    icons: { icon: "/brand/icon-192.png" },
    openGraph: {
      title,
      description: t("description"),
      locale: locale === "bn" ? "bn_BD" : "en_US",
      images: [{ url: "/brand/og.png", width: 1200, height: 630 }],
    },
  };
}
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}
export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const allMessages = await getMessages();
  const clientMessages = pickedMessages(allMessages, PUBLIC_NAMESPACES);
  const nav = await getTranslations("nav");
  const site = await getPublicSettings(locale);
  return (
    <html
      lang={locale}
      data-scroll-behavior="smooth"
      className={`${bengali.variable} ${bengaliDisplay.variable} ${inter.variable}`}
      style={
        {
          "--brand-primary": site.themePrimary,
          "--brand-action": site.themeAction,
        } as React.CSSProperties
      }>
      <body>
        <NextIntlClientProvider messages={clientMessages}>
          <a className="skip-link" href="#main-content">
            {nav("skip")}
          </a>
          <noscript>
            <div className="noscript-note" role="status">
              {nav("noJavascript")}
            </div>
          </noscript>
          <PwaRegister />
          <NumericDigitInputs />
          <SessionSplash logo={site.logoUrl} />
          <Header site={site} />
          <main id="main-content" tabIndex={-1}>
            <PublicEnhancements>{children}</PublicEnhancements>
          </main>
          <Footer site={site} />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
