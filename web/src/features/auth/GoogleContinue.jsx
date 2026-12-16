"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { authService } from "@/services/apiClient";

const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
  "151749810186-rh96r1afb7q99c4be02uje6hbl7ck79m.apps.googleusercontent.com";

export default function GoogleContinue({ role, disabled, onAuthenticated }) {
  const container = useRef(null);
  const busy = useRef(false);
  const active = useRef(true);
  const callback = useRef(null);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState("");

  async function continueWithGoogle(idToken, challengeId) {
    if (!idToken || disabled || busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const { data } = await authService.googleAuth({ idToken, role, challengeId, code });
      if (!active.current) return;
      if (data.requiresTwoFactor) setChallenge({ idToken, id: data.challengeId });
      else onAuthenticated(data);
    } catch (err) {
      if (active.current) setError(err.message || "Google sign-in could not be completed.");
    } finally {
      busy.current = false;
      if (active.current) setPending(false);
    }
  }

  useEffect(() => {
    callback.current = continueWithGoogle;
  });

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    const google = window.google?.accounts?.id;
    const target = container.current;
    if (!ready || !google || !target) return;
    google.initialize({ client_id: clientId, callback: ({ credential }) => {
      if (active.current) callback.current?.(credential);
    } });
    const render = () => {
      const width = Math.min(400, Math.floor(target.clientWidth));
      if (!width) return;
      target.replaceChildren();
      google.renderButton(target, { text: "continue_with", width, size: "large", shape: "rectangular", theme: "outline" });
    };
    render();
    const observer = new ResizeObserver(render);
    observer.observe(target);
    return () => observer.disconnect();
  }, [ready]);

  return (
    <div className="space-y-2 text-center" aria-busy={pending}>
      <Script src="https://accounts.google.com/gsi/client" onReady={() => setReady(true)}
        onError={() => setError("Google sign-in is unavailable. Please try again later.")} />
      <div ref={container} hidden={Boolean(challenge)} inert={disabled || pending}
        className="mx-auto min-h-10 max-w-[400px]" />
      {!ready && !error && <p role="status" className="text-xs text-gray-500">Loading Google sign-in…</p>}
      {challenge && (
        <form className="space-y-2" onSubmit={(event) => {
          event.preventDefault();
          continueWithGoogle(challenge.idToken, challenge.id);
        }}>
          <label className="block text-xs font-semibold">
            Enter the six-digit code sent to your email
            <input className="mt-1 w-full rounded-lg border px-3 py-2" inputMode="numeric" autoComplete="one-time-code"
              value={code} onChange={(event) => setCode(event.target.value)}
              pattern="[0-9]{6}" maxLength={6} required />
          </label>
          <button type="submit" disabled={pending} className="rounded-lg bg-[#4B9C93] px-4 py-2 text-sm text-white">Verify and continue</button>
          <button type="button" disabled={pending} className="ml-3 text-xs underline"
            onClick={() => { setChallenge(null); setCode(""); setError(""); }}>Cancel</button>
        </form>
      )}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
