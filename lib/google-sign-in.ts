"use client";

import { useRef, useState } from "react";
import { signIn } from "next-auth/react";

/**
 * Starts Google sign-in once per page visit.
 *
 * Every signIn("google") call sets a fresh PKCE cookie. A double click starts
 * two flows, the second cookie replaces the first, and Google's reply to the
 * first then fails with "Invalid code verifier". So the button stays locked
 * from the first click until the browser has left for Google.
 */
export function useGoogleSignIn() {
  const started = useRef(false);
  const [pending, setPending] = useState(false);

  function start(callbackUrl: string) {
    if (started.current) return;
    started.current = true;
    setPending(true);
    signIn("google", { callbackUrl }).catch(() => {
      started.current = false;
      setPending(false);
    });
  }

  return { pending, start };
}

/**
 * Text for the `?error=` code Auth.js puts on /login (pages.error in
 * lib/auth.ts). Null when there is no code.
 */
export function authErrorMessage(code: string | null): string | null {
  if (!code) return null;
  if (code === "AccessDenied") {
    return "Google didn't confirm that email address, so we couldn't sign you in with it.";
  }
  return "Sign-in didn't finish. Please try again.";
}
