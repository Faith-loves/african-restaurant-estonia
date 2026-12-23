"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useGuestSession } from "@/context/GuestSessionContext";

function isExcludedPath(pathname: string) {
  return pathname.startsWith("/admin") || pathname === "/login" || pathname === "/signup" || pathname === "/forgot-password" || pathname === "/account";
}

export default function CustomerEntryGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, loading: authLoading } = useAuth();
  const { guestActive, ready: guestReady, startGuestSession } = useGuestSession();

  const [guestStarting, setGuestStarting] = useState(false);
  const [guestError, setGuestError] = useState("");

  async function continueAsGuest() {
    setGuestStarting(true);
    setGuestError("");

    try {
      const started = await startGuestSession();

      if (!started) {
        setGuestError("Guest access could not be started. Please try again.");
        return;
      }
    } catch {
      setGuestError("Guest access could not be started. Please try again.");
    } finally {
      setGuestStarting(false);
    }
  }

  // Never hide the public page or download a splash image while authentication
  // or a returning guest session is resolving. Keep the entry choices once ready.
  if (isExcludedPath(pathname) || authLoading || !guestReady || user || guestActive) {
    return <>{children}</>;
  }

  return (
    <>
      {children}
      <div className="entry-gate-shell fixed inset-0 z-[100] overflow-y-auto bg-[#151313] text-[#FFF8EC]">
        <Image
          src="/images/hero/splash-buffet.jpg"
          alt=""
          fill
          loading="lazy"
          sizes="100vw"
          className="object-cover object-center"
        />

        <div className="absolute inset-0 bg-[#151313]/75" />

        <div className="relative flex min-h-screen items-center justify-center px-5 py-12 text-center sm:px-8">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="entry-choice-title"
              className="w-full max-w-md rounded-[28px] border border-white/15 bg-[#321B29]/90 p-7 shadow-2xl backdrop-blur sm:p-9"
            >
              <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#D89A27]">
                Welcome
              </p>

              <h2
                id="entry-choice-title"
                className="mt-3 font-[var(--font-cormorant)] text-5xl font-bold leading-none"
              >
                How would you like to continue?
              </h2>

              <p className="mt-4 text-sm font-semibold leading-6 text-[#FFF8EC]/70">
                Sign in or create an account for a smoother experience, or continue as a guest to browse and order.
              </p>

              <div className="mt-7 grid gap-3">
                <Link
                  href="/login"
                  className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#D89A27] px-5 py-3 text-sm font-extrabold text-[#321B29] transition hover:bg-[#FFF8EC]"
                >
                  Sign In
                </Link>

                <Link
                  href="/signup"
                  className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#D89A27]/60 px-5 py-3 text-sm font-extrabold text-[#FFF8EC] transition hover:bg-[#D89A27] hover:text-[#321B29]"
                >
                  Create Account
                </Link>

                <button
                  type="button"
                  onClick={() => void continueAsGuest()}
                  disabled={guestStarting}
                  className="min-h-12 rounded-xl border border-white/20 px-5 py-3 text-sm font-extrabold text-[#FFF8EC]/80 transition hover:border-white hover:text-white disabled:cursor-wait disabled:opacity-60"
                >
                  {guestStarting ? "Starting Guest Session..." : "Continue as Guest"}
                </button>

                {guestError && (
                  <p role="alert" className="text-sm font-bold text-[#ffcfbf]">
                    {guestError}
                  </p>
                )}
              </div>
            </div>
        </div>
      </div>
    </>
  );
}


