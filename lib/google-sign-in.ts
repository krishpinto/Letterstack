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

