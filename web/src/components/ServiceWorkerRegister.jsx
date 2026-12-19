"use client";

import { useEffect } from "react";
import {
  attemptChunkReload,
  isChunkLoadError,
} from "@/lib/chunkErrorRecovery.mjs";

export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const handleChunkFailure = (candidate) => {
      if (!isChunkLoadError(candidate)) return;
      attemptChunkReload({
        storage: window.sessionStorage,
        reload: () => window.location.reload(),
      });
    };

    const onError = (event) => {
      handleChunkFailure(event?.error || event?.message);
    };

    const onUnhandledRejection = (event) => {
      handleChunkFailure(event?.reason);
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);

    let cleanupLoadListener = null;

    if ("serviceWorker" in navigator) {
      // Never cache local development assets/pages via Service Worker, and purge any stale dev SW/caches.
      if (process.env.NODE_ENV !== "production") {
        navigator.serviceWorker
          .getRegistrations()
          .then((registrations) =>
            Promise.all(registrations.map((registration) => registration.unregister()))
          )
          .catch(() => {});
        if ("caches" in window) {
          caches
            .keys()
            .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
            .catch(() => {});
        }
      } else {
        const registerSw = () => {
          navigator.serviceWorker
            .register("/sw.js", { updateViaCache: "none" })
            .catch((err) => {
              console.error("ServiceWorker registration failed:", err);
            });
        };

        if (document.readyState === "complete") {
          registerSw();
        } else {
          window.addEventListener("load", registerSw, { once: true });
          cleanupLoadListener = () => window.removeEventListener("load", registerSw);
        }
      }
    }

    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
      if (cleanupLoadListener) cleanupLoadListener();
    };
  }, []);

  return null;
}
