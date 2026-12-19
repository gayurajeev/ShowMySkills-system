import zlib from 'node:zlib';
import mongoose from 'mongoose';
import { getEmailConfig, getResendClient } from '../emails/email.service.js';

const IST_OFFSET_MS = 330 * 60 * 1000; // Asia/Kolkata is fixed UTC+05:30
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_BACKUP_RECIPIENT = 'info@xyphx.com';

/**
 * Compute milliseconds from `now` until the next occurrence of `targetHour:targetMinute` in IST.
 */
export function msUntilNextIstTime(targetHour = 4, targetMinute = 0, now = new Date()) {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  let targetUtcMs =
    Date.UTC(
      istNow.getUTCFullYear(),
      istNow.getUTCMonth(),
      istNow.getUTCDate(),
      targetHour,
      targetMinute,
      0,
      0
    ) - IST_OFFSET_MS;

  if (targetUtcMs <= now.getTime()) {
    targetUtcMs += DAY_MS;
  }

  return targetUtcMs - now.getTime();
}

function serializeBackupPayload(payload) {
  const ejson = mongoose.mongo?.BSON?.EJSON;
  if (ejson && typeof ejson.stringify === 'function') {
    return ejson.stringify(payload, { relaxed: false });
  }
  return JSON.stringify(payload);
}

/**
 * Export all MongoDB collections into a gzip-compressed JSON archive.
 */
export async function createCompressedDatabaseBackup(db = mongoose.connection?.db) {
  if (mongoose.connection.readyState !== 1 && db === mongoose.connection?.db) {
    const error = new Error('Database service is temporarily unavailable');
    error.statusCode = 503;
    throw error;
  }
  if (!db) {
    const error = new Error('Database handle is not initialized');
    error.statusCode = 503;
    throw error;
  }

  const createdAt = new Date();
  const collectionInfos = await db.listCollections().toArray();
  const collections = {};
  let documentsCount = 0;

  for (const info of collectionInfos) {
    const name = info?.name;
    if (!name || name.startsWith('system.')) continue;
    const docs = await db.collection(name).find({}).toArray();
    collections[name] = docs;
    documentsCount += docs.length;
  }

  const payload = {
    exportedAt: createdAt.toISOString(),
    database: db.databaseName || 'showmyskills',
    collectionsCount: Object.keys(collections).length,
    documentsCount,
    collections,
  };

  const json = serializeBackupPayload(payload);
  const buffer = zlib.gzipSync(Buffer.from(json, 'utf8'));
  const dateStamp = createdAt.toISOString().slice(0, 10);

  return {
    filename: `showmyskills-backup-${dateStamp}.json.gz`,
    buffer,
    collectionsCount: payload.collectionsCount,
    documentsCount,
    createdAt: payload.exportedAt,
  };
}

/**
 * Email a compressed database backup archive via Resend.
 */
export async function sendDatabaseBackupEmail(
  { to, filename, buffer, collectionsCount, documentsCount, createdAt },
  deps = {}
) {
  const recipient = String(to || process.env.BACKUP_EMAIL_TO || DEFAULT_BACKUP_RECIPIENT).trim();
  const resend = deps.resendClient || getResendClient();
  const { from } = deps.emailConfig || getEmailConfig();

  if (!resend) {
    const error = new Error('RESEND_API_KEY is required to email database backups.');
    error.statusCode = 503;
    throw error;
  }

  const dateLabel = String(createdAt || new Date().toISOString()).slice(0, 10);
  const sizeKb = (buffer.length / 1024).toFixed(1);

  const result = await resend.emails.send({
    from,
    to: [recipient],
    subject: `ShowMySkills Daily DB Backup (${dateLabel})`,
    html: `
      <p>Automated MongoDB backup completed at <strong>${createdAt}</strong>.</p>
      <ul>
        <li><strong>File:</strong> ${filename}</li>
        <li><strong>Compressed size:</strong> ${sizeKb} KB</li>
        <li><strong>Collections:</strong> ${collectionsCount}</li>
        <li><strong>Documents:</strong> ${documentsCount}</li>
      </ul>
    `,
    attachments: [
      {
        filename,
        content: buffer,
      },
    ],
  });

  if (result?.error) {
    const error = new Error(result.error.message || 'Failed to send backup email.');
    error.statusCode = 502;
    throw error;
  }

  return {
    to: recipient,
    messageId: result?.data?.id || null,
  };
}

/**
 * Run a full database export and email delivery.
 */
export async function runDatabaseBackup(options = {}, deps = {}) {
  const backup = await (deps.createBackup || createCompressedDatabaseBackup)(deps.db);
  const delivery = await (deps.sendBackupEmail || sendDatabaseBackupEmail)(
    { ...backup, to: options.to },
    deps
  );

  return {
    ok: true,
    to: delivery.to,
    messageId: delivery.messageId,
    filename: backup.filename,
    sizeBytes: backup.buffer.length,
    collectionsCount: backup.collectionsCount,
    documentsCount: backup.documentsCount,
    createdAt: backup.createdAt,
  };
}

/**
 * Start an in-process daily backup scheduler targeting 04:00 AM IST.
 */
export function startDailyBackupScheduler({
  hour = 4,
  minute = 0,
  enabled = process.env.BACKUP_CRON_ENABLED === 'true' ||
    (process.env.NODE_ENV === 'production' && process.env.BACKUP_CRON_ENABLED !== 'false'),
  onRun = runDatabaseBackup,
} = {}) {
  if (!enabled) {
    return { active: false, stop: () => {} };
  }

  let timer = null;
  let stopped = false;

  const scheduleNext = () => {
    if (stopped) return;
    const delayMs = msUntilNextIstTime(hour, minute);
    timer = setTimeout(async () => {
      try {
        const result = await onRun();
        console.log(
          `[Backup] Sent ${result.filename} (${result.documentsCount} docs) to ${result.to}`
        );
      } catch (err) {
        console.error('[Backup] Daily scheduled backup failed:', err?.message || err);
      } finally {
        scheduleNext();
      }
    }, delayMs);
    timer.unref?.();
  };

  scheduleNext();

  return {
    active: true,
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}
