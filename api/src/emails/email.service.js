import mongoose from 'mongoose';
import { Resend } from 'resend';
import { EMAIL_BRAND } from './email.constants.js';
import { renderEmailTemplate } from './email.template.js';
import { EmailLog } from '../models/EmailLog.js';

let customResendClient = null;
let cachedResendClient = null;
let cachedApiKey = null;

const inMemoryIdempotencyKeys = new Set();

export function setResendClient(client) {
  customResendClient = client;
}

export function clearEmailIdempotencyCache() {
  inMemoryIdempotencyKeys.clear();
}

export function getResendClient() {
  if (customResendClient) return customResendClient;
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  if (!cachedResendClient || cachedApiKey !== apiKey) {
    cachedResendClient = new Resend(apiKey);
    cachedApiKey = apiKey;
  }
  return cachedResendClient;
}

export function getEmailConfig() {
  const from = process.env.EMAIL_FROM || EMAIL_BRAND.DEFAULT_FROM;
  const appUrl = (process.env.APP_URL || EMAIL_BRAND.WEBSITE_URL).replace(/\/$/, '');
  const apiKey = process.env.RESEND_API_KEY || '';
  return { from, appUrl, hasApiKey: Boolean(apiKey) };
}

export function validateEmailConfig() {
  const { from, appUrl, hasApiKey } = getEmailConfig();
  const missing = [];
  if (!hasApiKey) missing.push('RESEND_API_KEY');
  if (!from) missing.push('EMAIL_FROM');
  if (!appUrl) missing.push('APP_URL');
  return {
    valid: missing.length === 0,
    missing,
  };
}

function maskEmail(email) {
  const str = String(email || '').trim();
  const atIndex = str.indexOf('@');
  if (atIndex <= 1) return '***';
  return `${str[0]}***${str.slice(atIndex)}`;
}

async function checkAndReserveIdempotency(idempotencyKey, meta) {
  if (!idempotencyKey) return { duplicate: false, logDoc: null };

  if (mongoose.connection.readyState === 1) {
    const existing = await EmailLog.findOne({ idempotencyKey }).lean();
    if (existing && (existing.status === 'sent' || existing.status === 'simulated')) {
      return { duplicate: true, logDoc: existing };
    }
    if (!existing) {
      try {
        const doc = await EmailLog.create({
          idempotencyKey,
          to: meta.to,
          subject: meta.subject,
          template: meta.template,
          status: 'pending',
          attempts: 0,
        });
        return { duplicate: false, logDoc: doc };
      } catch (err) {
        if (err?.code === 11000) {
          return { duplicate: true, logDoc: null };
        }
        throw err;
      }
    }
    return { duplicate: false, logDoc: existing };
  }

  if (inMemoryIdempotencyKeys.has(idempotencyKey)) {
    return { duplicate: true, logDoc: null };
  }
  inMemoryIdempotencyKeys.add(idempotencyKey);
  return { duplicate: false, logDoc: null };
}

async function recordEmailOutcome(logDoc, idempotencyKey, update) {
  if (mongoose.connection.readyState !== 1) return;
  try {
    if (logDoc?._id) {
      await EmailLog.updateOne({ _id: logDoc._id }, { $set: update });
    } else if (idempotencyKey) {
      await EmailLog.updateOne({ idempotencyKey }, { $set: update });
    }
  } catch (err) {
    console.warn(`[EmailService] Failed to persist email log: ${err.message}`);
  }
}

function isTransientError(err) {
  const status = err?.statusCode || err?.status;
  if (status && [429, 500, 502, 503, 504].includes(Number(status))) return true;
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('timeout') || msg.includes('network') || msg.includes('rate');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Centralized email sender backed by Resend + Handlebars templates.
 * Non-blocking by default (throwOnError: false) so DB operations succeed even on transient failures.
 */
export async function sendEmail({
  to,
  subject,
  template,
  data = {},
  replyTo = null,
  idempotencyKey = null,
  maxRetries = process.env.NODE_ENV === 'test' ? 1 : 3,
  throwOnError = false,
}) {
  const recipient = String(to || '').trim().toLowerCase();
  if (!recipient || !recipient.includes('@')) {
    const err = new Error('A valid recipient email address is required');
    if (throwOnError) throw err;
    console.warn(`[EmailService] Skipped ${template}: invalid recipient`);
    return { success: false, skipped: true, error: err.message };
  }

  const { duplicate, logDoc } = await checkAndReserveIdempotency(idempotencyKey, {
    to: recipient,
    subject,
    template,
  });

  if (duplicate) {
    return { success: true, deduplicated: true, idempotencyKey };
  }

  const { html, text } = renderEmailTemplate(template, data, { subject });
  const { from } = getEmailConfig();
  const client = getResendClient();

  if (!client) {
    const validation = validateEmailConfig();
    console.warn(
      `[EmailService] Simulated email (${template}) to ${maskEmail(recipient)} — missing env: ${validation.missing.join(', ')}`
    );
    await recordEmailOutcome(logDoc, idempotencyKey, {
      status: 'simulated',
      attempts: 1,
      sentAt: new Date(),
    });
    return { success: true, simulated: true, html, text };
  }

  let lastError = null;
  for (let attempt = 1; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await client.emails.send({
        from,
        to: [recipient],
        ...(replyTo ? { replyTo } : {}),
        subject,
        html,
        text,
      });

      if (response?.error) {
        const apiError = new Error(response.error.message || 'Resend API error');
        apiError.statusCode = response.error.statusCode;
        throw apiError;
      }

      const messageId = response?.data?.id || response?.id || null;
      await recordEmailOutcome(logDoc, idempotencyKey, {
        status: 'sent',
        providerMessageId: messageId,
        attempts: attempt,
        lastError: null,
        sentAt: new Date(),
      });

      return { success: true, id: messageId, attempts: attempt };
    } catch (err) {
      lastError = err;
      const shouldRetry = attempt < maxRetries && isTransientError(err);
      if (shouldRetry) {
        await sleep(process.env.NODE_ENV === 'test' ? 5 : 250 * attempt);
        continue;
      }
      break;
    }
  }

  if (idempotencyKey && mongoose.connection.readyState !== 1) {
    inMemoryIdempotencyKeys.delete(idempotencyKey);
  }

  await recordEmailOutcome(logDoc, idempotencyKey, {
    status: 'failed',
    attempts: maxRetries,
    lastError: lastError?.message || 'Email delivery failed',
  });

  console.error(
    `[EmailService] Delivery failed for template "${template}" to ${maskEmail(recipient)}: ${lastError?.message || 'Unknown error'}`
  );

  if (throwOnError) {
    throw lastError;
  }

  return {
    success: false,
    error: lastError?.message || 'Email delivery failed',
  };
}
