"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { LogIn, X } from "lucide-react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

export default function GuestLoginModal({
  modalContent,
  onClose,
  returnFocusToRef,
}) {
  const dialogRef = useRef(null);
  const loginLinkRef = useRef(null);
  const previousActiveRef = useRef(null);
  const isOpen = Boolean(modalContent);

  useEffect(() => {
    if (!isOpen) return undefined;

    previousActiveRef.current =
      returnFocusToRef?.current instanceof HTMLElement
        ? returnFocusToRef.current
        : document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const focusTimer = requestAnimationFrame(() => {
      if (loginLinkRef.current) {
        loginLinkRef.current.focus();
      } else {
        dialogRef.current?.focus();
      }
    });

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose?.();
        return;
      }

      if (event.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR)
        ).filter((el) => el instanceof HTMLElement && !el.hasAttribute("disabled"));

        if (focusable.length === 0) {
          event.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      const restoreTarget = previousActiveRef.current;
      if (restoreTarget && restoreTarget.isConnected) {
        restoreTarget.focus();
      }
    };
  }, [isOpen, onClose, returnFocusToRef]);

  if (!modalContent) return null;

  const loginHref = modalContent.loginPath || "/login";

  return (
    <div
      data-testid="people-guest-login-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.();
        }
      }}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        ref={dialogRef}
        id="people-guest-login-modal"
        data-testid="people-guest-login-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="people-guest-login-title"
        aria-describedby="people-guest-login-description"
        tabIndex={-1}
        className="relative w-full max-w-md rounded-2xl bg-white border border-gray-100 shadow-2xl p-6 sm:p-7 focus:outline-none"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close login modal"
          data-testid="people-guest-login-close"
          className="absolute top-4 right-4 rounded-full p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9C93]"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-full bg-[#E6F7F3] text-[#4B9C93] flex items-center justify-center mb-4">
            <LogIn className="w-6 h-6" />
          </div>

          <h3
            id="people-guest-login-title"
            className="text-lg sm:text-xl font-bold text-gray-900"
          >
            {modalContent.title}
          </h3>

          <p
            id="people-guest-login-description"
            className="mt-2 text-sm text-gray-600 leading-relaxed"
          >
            {modalContent.message}
          </p>

          <div className="mt-6 flex flex-col-reverse sm:flex-row items-center gap-2.5 w-full">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto sm:flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9C93]"
            >
              Cancel
            </button>
            <Link
              ref={loginLinkRef}
              href={loginHref}
              data-testid="people-guest-login-cta"
              className="w-full sm:w-auto sm:flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#4B9C93] hover:bg-[#3d867e] text-white text-sm font-bold shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#4B9C93]"
            >
              <LogIn className="w-4 h-4" />
              <span>{modalContent.loginLabel || "Log In"}</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
