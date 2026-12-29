import { PageScene } from "@/components/public/page-scene";
import type { Metadata } from "next";
import { AvailabilityNotice } from "@/components/forms/availability-notice";
import { Link } from "@/i18n/navigation";
import { signIn } from "@/lib/auth";
import { authServicesConfigured } from "@/lib/service-status";
import {
  AlertTriangle,
  ArrowRight,
  KeyRound,
  Lock,
  LogIn,
  ShieldCheck,
  User,
} from "lucide-react";
import { AuthError, CredentialsSignin } from "next-auth";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { DEVICE_COOKIE, isDeviceId } from "@/lib/login-agent";

export const metadata:Metadata={robots:{index:false,follow:false}};

export default async function Login({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  const t = await getTranslations("common");
  const recovery = await getTranslations("recovery");

  async function login(formData: FormData) {
    "use server";
    const destination = formData.get("callbackUrl");
    const safe =
      typeof destination === "string" &&
      destination.startsWith(`/${locale}/`) &&
      !destination.startsWith("//")
        ? destination
        : `/${locale}/portal`;
    /* Roadmap #40: a random id per browser, so a sign-in from a new device can be told apart (only its hash is stored). */
    const jar = await cookies();
    let device = jar.get(DEVICE_COOKIE)?.value;
    if (!isDeviceId(device)) {
      device = randomUUID();
      jar.set(DEVICE_COOKIE, device, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 400 * 86400, path: "/" });
    }
    try {
      await signIn("credentials", {
        identifier: formData.get("identifier"),
        password: formData.get("password"),
        code: formData.get("code") || "",
        device,
        redirectTo: safe,
      });
    } catch (error) {
      if (error instanceof AuthError) {
        /* Roadmap #39: a right password with two-step sign-in on comes back asking for the code. */
        const code = error instanceof CredentialsSignin ? error.code : "";
        const reason = code === "rate_limited" ? "busy" : code === "totp" ? "code" : code === "totp_wrong" ? "codewrong" : "credentials";
        const back = typeof destination === "string" && reason.startsWith("code") ? `&callbackUrl=${encodeURIComponent(safe)}` : "";
        redirect(`/${locale}/login?error=${reason}${back}`);
      }
      throw error;
    }
  }

  return (
    <section className="lgn page-ground">
      <div className="lgn-card">
        <div className="lgn-head">
          <span className="lgn-badge" aria-hidden="true">
            <KeyRound size={28} />
          </span>
          <h1>{t("loginTitle")}</h1>
          <p>{t("loginDesc")}</p>
        </div>

        {query.error && (
          <div className="lgn-alert" role="alert">
            <AlertTriangle size={18} aria-hidden="true" />
            <span>
              {t(query.error === "busy" ? "loginBusy" : query.error === "code" ? "loginCodeNeeded" : query.error === "codewrong" ? "loginCodeWrong" : "loginError")}
            </span>
          </div>
        )}

        {authServicesConfigured() ? (
          <form className="lgn-form" action={login}>
            <input
              type="hidden"
              name="callbackUrl"
              value={query.callbackUrl || ""}
            />

            <div className="lgn-field">
              <label className="lgn-label" htmlFor="identifier">
                {t("identifier")}
              </label>
              <span className="lgn-input-wrap">
                <User size={19} aria-hidden="true" />
                <input
                  className="lgn-input"
                  id="identifier"
                  name="identifier"
                  required
                  autoComplete="username"
                />
              </span>
            </div>

            <div className="lgn-field">
              <label className="lgn-label" htmlFor="password">
                {t("password")}
              </label>
              <span className="lgn-input-wrap">
                <Lock size={19} aria-hidden="true" />
                <input
                  className="lgn-input"
                  id="password"
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="current-password"
                />
              </span>
            </div>

            {(query.error === "code" || query.error === "codewrong") && (
              <div className="lgn-field" data-login-code>
                <label className="lgn-label" htmlFor="code">
                  {t("loginCode")}
                </label>
                <span className="lgn-input-wrap">
                  <ShieldCheck size={19} aria-hidden="true" />
                  <input className="lgn-input" id="code" name="code" required inputMode="numeric"
                    autoComplete="one-time-code" maxLength={20} aria-describedby="code-help" />
                </span>
                <small id="code-help" className="lgn-help">{t("loginCodeHelp")}</small>
              </div>
            )}

            <button className="lgn-btn">
              <LogIn size={19} aria-hidden="true" />
              {t("login")}
              <ArrowRight size={18} aria-hidden="true" />
            </button>

            <div className="lgn-foot">
              <Link className="lgn-link" href="/forgot-password">
                {recovery("forgotTitle")}
              </Link>
            </div>
          </form>
        ) : (
          <div className="lgn-notice">
            <AvailabilityNotice login />
          </div>
        )}
      </div>
      <PageScene name="login" />
    </section>
  );
}
