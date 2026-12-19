"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AlertCircle, CheckCircle2, HelpCircle, MessageSquareText, X } from "lucide-react";

const DialogContext = createContext(null);

function normalizeArgs(messageOrOptions, maybeTitle) {
  if (messageOrOptions && typeof messageOrOptions === "object" && !Array.isArray(messageOrOptions)) {
    return messageOrOptions;
  }
  return {
    message: String(messageOrOptions ?? ""),
    ...(maybeTitle ? { title: String(maybeTitle) } : {}),
  };
}

export function DialogProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const [inputValue, setInputValue] = useState("");
  const [inputError, setInputError] = useState("");
  const resolverRef = useRef(null);
  const inputRef = useRef(null);
  const confirmBtnRef = useRef(null);

  const closeWith = useCallback((value) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    setInputValue("");
    setInputError("");
    if (resolve) resolve(value);
  }, []);

  const openDialog = useCallback((config) => {
    if (resolverRef.current) {
      resolverRef.current(config.kind === "confirm" ? false : config.kind === "prompt" ? null : undefined);
      resolverRef.current = null;
    }
    setInputValue(config.defaultValue ?? "");
    setInputError("");
    setDialog(config);
    return new Promise((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const alert = useCallback(
    (messageOrOptions, title) => {
      const opts = normalizeArgs(messageOrOptions, title);
      return openDialog({
        kind: "alert",
        title: opts.title || "Notice",
        message: opts.message || "",
        confirmLabel: opts.confirmLabel || "OK",
        tone: opts.tone || "info",
      });
    },
    [openDialog]
  );

  const confirm = useCallback(
    (messageOrOptions, title) => {
      const opts = normalizeArgs(messageOrOptions, title);
      return openDialog({
        kind: "confirm",
        title: opts.title || "Confirm Action",
        message: opts.message || "",
        confirmLabel: opts.confirmLabel || "Confirm",
        cancelLabel: opts.cancelLabel || "Cancel",
        tone: opts.tone || "brand",
      });
    },
    [openDialog]
  );

  const prompt = useCallback(
    (messageOrOptions, defaultValue = "") => {
      const opts =
        messageOrOptions && typeof messageOrOptions === "object"
          ? messageOrOptions
          : { message: String(messageOrOptions ?? ""), defaultValue };
      return openDialog({
        kind: "prompt",
        title: opts.title || "Additional Details",
        message: opts.message || "",
        placeholder: opts.placeholder || "Type here...",
        defaultValue: opts.defaultValue ?? "",
        minLength: Number.isFinite(opts.minLength) ? opts.minLength : 0,
        maxLength: Number.isFinite(opts.maxLength) ? opts.maxLength : 1000,
        required: opts.required ?? true,
        confirmLabel: opts.confirmLabel || "Continue",
        cancelLabel: opts.cancelLabel || "Cancel",
        tone: opts.tone || "brand",
      });
    },
    [openDialog]
  );

  const handleCancel = useCallback(() => {
    if (!dialog) return;
    if (dialog.kind === "confirm") closeWith(false);
    else if (dialog.kind === "prompt") closeWith(null);
    else closeWith(undefined);
  }, [closeWith, dialog]);

  const handleSubmit = useCallback(
    (e) => {
      e?.preventDefault?.();
      if (!dialog) return;

      if (dialog.kind === "prompt") {
        const trimmed = inputValue.trim();
        if (dialog.required && !trimmed) {
          setInputError("Please enter a value before continuing.");
          return;
        }
        if (dialog.minLength > 0 && trimmed.length < dialog.minLength) {
          setInputError(`Please enter at least ${dialog.minLength} characters.`);
          return;
        }
        closeWith(trimmed);
        return;
      }

      if (dialog.kind === "confirm") {
        closeWith(true);
        return;
      }

      closeWith(undefined);
    },
    [closeWith, dialog, inputValue]
  );

  useEffect(() => {
    if (!dialog) return;
    const focusTimer = setTimeout(() => {
      if (dialog.kind === "prompt") inputRef.current?.focus();
      else confirmBtnRef.current?.focus();
    }, 10);

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handleCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [dialog, handleCancel]);

  const isDanger = dialog?.tone === "danger";
  const isSuccess = dialog?.tone === "success";

  return (
    <DialogContext.Provider value={{ alert, confirm, prompt }}>
      {children}
      {dialog && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-xs animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sms-dialog-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCancel();
          }}
        >
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md bg-white rounded-3xl border border-[#E2E8F0] shadow-2xl p-6 sm:p-7 space-y-5 text-left"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                    isDanger
                      ? "bg-rose-50 text-rose-600 border border-rose-200"
                      : isSuccess
                      ? "bg-emerald-50 text-emerald-600 border border-emerald-200"
                      : "bg-[#E6F7F3] text-[#4B9C93] border border-[#4B9C93]/20"
                  }`}
                >
                  {dialog.kind === "prompt" ? (
                    <MessageSquareText className="w-5 h-5" />
                  ) : dialog.kind === "confirm" ? (
                    <HelpCircle className="w-5 h-5" />
                  ) : isSuccess ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : (
                    <AlertCircle className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#4B9C93]">
                    ShowMySkills
                  </span>
                  <h2 id="sms-dialog-title" className="text-lg font-bold text-slate-900 leading-snug">
                    {dialog.title}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancel}
                aria-label="Close popup"
                className="w-8 h-8 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {dialog.message && (
              <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                {dialog.message}
              </p>
            )}

            {dialog.kind === "prompt" && (
              <div className="space-y-1.5">
                <textarea
                  ref={inputRef}
                  rows={3}
                  maxLength={dialog.maxLength}
                  value={inputValue}
                  onChange={(e) => {
                    setInputValue(e.target.value);
                    if (inputError) setInputError("");
                  }}
                  placeholder={dialog.placeholder}
                  className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4B9C93] focus:bg-white transition-all resize-none"
                />
                {inputError && (
                  <p className="text-xs font-medium text-rose-600">{inputError}</p>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              {dialog.kind !== "alert" && (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                >
                  {dialog.cancelLabel}
                </button>
              )}
              <button
                ref={confirmBtnRef}
                type="submit"
                className={`px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-semibold transition-all shadow-xs cursor-pointer active:scale-95 ${
                  isDanger
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-[#4B9C93] hover:bg-[#3d867e]"
                }`}
              >
                {dialog.confirmLabel}
              </button>
            </div>
          </form>
        </div>
      )}
    </DialogContext.Provider>
  );
}

export function useDialog() {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error("useDialog must be used within a DialogProvider");
  }
  return ctx;
}
