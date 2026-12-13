export const VERIFICATION_REMINDER_PATH = "/verification";
export const VERIFICATION_REMINDER_DESCRIPTION =
  "Verify your student status by uploading your college ID.";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

/**
 * Return focusable elements inside a dialog container in DOM order.
 */
export function getModalFocusableElements(container) {
  if (!container || typeof container.querySelectorAll !== "function") {
    return [];
  }
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR));
}

/**
 * Compute the next focus target when wrapping Tab / Shift+Tab inside a modal.
 */
export function getNextTrapTarget({ focusableElements = [], activeElement = null, shiftKey = false } = {}) {
  if (!Array.isArray(focusableElements) || focusableElements.length === 0) {
    return null;
  }

  const first = focusableElements[0];
  const last = focusableElements[focusableElements.length - 1];
  const currentIndex = focusableElements.indexOf(activeElement);

  if (shiftKey) {
    if (currentIndex <= 0) {
      return last;
    }
    return focusableElements[currentIndex - 1];
  }

  if (currentIndex === -1 || currentIndex >= focusableElements.length - 1) {
    return first;
  }
  return focusableElements[currentIndex + 1];
}

/**
 * Handle Escape dismissal and focus-trapped Tab navigation for the reminder dialog.
 */
export function processReminderKeyDown({
  key,
  shiftKey = false,
  activeElement = null,
  focusableElements = [],
  onDismiss,
} = {}) {
  if (key === "Escape") {
    if (typeof onDismiss === "function") {
      onDismiss("escape");
    }
    return { handled: true, action: "close", target: null };
  }

  if (key === "Tab") {
    const target = getNextTrapTarget({ focusableElements, activeElement, shiftKey });
    return { handled: Boolean(target), action: "trap", target };
  }

  return { handled: false, action: null, target: null };
}

/**
 * Lock document body scrolling while open and return an idempotent unlock helper.
 */
export function lockBodyScroll(doc = typeof document !== "undefined" ? document : null) {
  if (!doc || !doc.body || !doc.body.style) {
    return () => {};
  }

  const previousOverflow = doc.body.style.overflow || "";
  doc.body.style.overflow = "hidden";
  let released = false;

  return () => {
    if (released) return;
    released = true;
    if (doc.body && doc.body.style) {
      doc.body.style.overflow = previousOverflow;
    }
  };
}

/**
 * Safely restore keyboard focus after the reminder modal closes without navigating away.
 */
export function restoreReminderFocus(
  previousElement,
  doc = typeof document !== "undefined" ? document : null
) {
  if (!previousElement || typeof previousElement.focus !== "function") {
    return false;
  }
  if (doc?.body && previousElement === doc.body) {
    return false;
  }
  if (typeof doc?.contains === "function" && !doc.contains(previousElement)) {
    return false;
  }
  previousElement.focus();
  return true;
}
