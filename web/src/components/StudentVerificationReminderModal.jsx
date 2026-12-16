"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowRight, ShieldCheck, X } from "lucide-react";
import {
  VERIFICATION_REMINDER_DESCRIPTION,
  VERIFICATION_REMINDER_PATH,
  getModalFocusableElements,
  lockBodyScroll,
  processReminderKeyDown,
  restoreReminderFocus,
} from "@/features/verification/reminderModalUtils.mjs";

export default function StudentVerificationReminderModal({
  isOpen,
  onClose,
  onNavigate,
  title = "Student Verification Needed",
  description = VERIFICATION_REMINDER_DESCRIPTION,
  ctaLabel = "Verify Profile",
  href = VERIFICATION_REMINDER_PATH,
}) {
  const [mounted, setMounted] = useState(false);
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const verifyButtonRef = useRef(null);
  const previouslyFocusedRef = useRef(null);
  const shouldRestoreFocusRef = useRef(true);
  const onCloseRef = useRef(onClose);

  onCloseRef.current = onClose;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen || !mounted || typeof document === "undefined") {
      return undefined;
    }

    previouslyFocusedRef.current = document.activeElement;
    shouldRestoreFocusRef.current = true;

    const unlockScroll = lockBodyScroll(document);
    const focusTimer = window.setTimeout(() => {
      const initialTarget =
        verifyButtonRef.current || closeButtonRef.current || dialogRef.current;
      initialTarget?.focus?.();
    }, 0);

    const handleKeyDown = (event) => {
      const focusable = getModalFocusableElements(dialogRef.current);
      const outcome = processReminderKeyDown({
        key: event.key,
        shiftKey: event.shiftKey,
        activeElement: document.activeElement,
        focusableElements: focusable,
        onDismiss: (reason) => onCloseRef.current?.(reason),
      });

      if (!outcome.handled) return;

      event.preventDefault();
      if (outcome.action === "trap" && outcome.target) {
        outcome.target.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      unlockScroll();

      if (shouldRestoreFocusRef.current) {
        restoreReminderFocus(previouslyFocusedRef.current, document);
      }
      previouslyFocusedRef.current = null;
    };
  }, [isOpen, mounted]);

  if (!isOpen || !mounted || typeof document === "undefined") {
    return null;
  }

  const handleDismiss = (reason) => {
    shouldRestoreFocusRef.current = true;
    onClose?.(reason);
  };

  const handleNavigate = () => {
    shouldRestoreFocusRef.current = false;
    if (typeof onNavigate === "function") {
      onNavigate();
    } else {
      onClose?.("navigate");
    }
  };

  return createPortal(
    <div
      id="login-verification-reminder-backdrop"
      data-testid="login-verification-reminder-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleDismiss("backdrop");
        }
      }}
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/35 backdrop-blur-[2px]"
    >
      <div
        ref={dialogRef}
        id="login-verification-reminder"
        data-testid="login-verification-reminder"
        role="dialog"
        aria-modal="true"
        aria-labelledby="verification-reminder-title"
        aria-describedby="verification-reminder-description"
        tabIndex={-1}
        className="relative w-full max-w-[340px] sm:max-w-[360px] min-h-[296px] sm:min-h-[320px] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-[#4B9C93]/25 flex flex-col justify-between text-center focus:outline-none"
      >
        <button
          ref={closeButtonRef}
          id="verification-reminder-close-btn"
          type="button"
          aria-label="Close verification reminder"
          onClick={() => handleDismiss("close-button")}
          className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9C93] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="pt-3 flex flex-col items-center">
          <div className="w-14 h-14 rounded-2xl bg-[#E6F7F3] border border-[#4B9C93]/20 text-[#0F4C45] flex items-center justify-center mb-4">
            <ShieldCheck className="w-7 h-7" />
          </div>

          <h2
            id="verification-reminder-title"
            className="text-lg sm:text-xl font-bold text-gray-900 leading-snug"
          >
            {title}
          </h2>

          <p
            id="verification-reminder-description"
            className="mt-2.5 text-xs sm:text-sm text-gray-600 leading-relaxed"
          >
            {description}
          </p>
        </div>

        <Link
          ref={verifyButtonRef}
          id="verification-reminder-cta"
          href={href}
          onClick={handleNavigate}
          className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F4C45] hover:bg-[#135D54] px-5 py-3 text-sm font-bold text-white shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4B9C93] focus-visible:ring-offset-2"
        >
          <span>{ctaLabel}</span>
          <ArrowRight className="w-4 h-4 shrink-0" />
        </Link>
      </div>
    </div>,
    document.body
  );
}
