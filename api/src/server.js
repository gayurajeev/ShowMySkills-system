import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const envCandidates = [
  path.resolve(__dirname, '../.env'),
  path.resolve(process.cwd(), 'api/.env'),
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../.env'),
];
for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
    break;
  }
}

const { default: app } = await import('./app.js');
const { connectDB } = await import('./config/db.js');
const { resolveJwtSecret } = await import('./middleware/authMiddleware.js');
const { startDailyBackupScheduler } = await import('./services/backupService.js');
const { default: User } = await import('./models/User.js');
const {
  syncStudentCompletionScores,
  syncCompanyCompletionScores,
} = await import('./utils/profileCompletion.js');

if (process.env.NODE_ENV === 'production') {
  resolveJwtSecret();
  const refreshSecret = process.env.JWT_REFRESH_SECRET;
  if (!refreshSecret || refreshSecret.length < 32 || refreshSecret === process.env.JWT_SECRET) {
    throw new Error('Set a separate JWT_REFRESH_SECRET of at least 32 characters.');
  }
}

const PORT = process.env.PORT || 5000;

// Catch synchronous exceptions before crash
process.on('uncaughtException', (err) => {
  console.error('CRITICAL: Uncaught Exception:', err.message, err.stack);
  process.exit(1);
});

const startServer = async () => {
  try {
    await connectDB();
    syncStudentCompletionScores(User)
      .then((count) => {
        if (count > 0) console.log(`✅ Synced completionPercentage for ${count} student(s)`);
      })
      .catch((err) => {
        console.warn('Student completionPercentage sync skipped:', err.message);
      });
    syncCompanyCompletionScores(User)
      .then((count) => {
        if (count > 0) console.log(`✅ Synced completionPercentage for ${count} company account(s)`);
      })
      .catch((err) => {
        console.warn('Company completionPercentage sync skipped:', err.message);
      });
  } catch (err) {
    console.error('Initial MongoDB connection error (server running in degraded mode):', err.message);
  }

  const server = app.listen(PORT, () => {
    console.log(`🚀 Express API server running on port ${PORT}`);
    console.log(`🩺 Healthcheck endpoints: http://localhost:${PORT}/api/health & http://localhost:${PORT}/health`);
    console.log(`🛡️  Security layers initialized: Helmet, RateLimiting, CORS, NoSQL/XSS Sanitizer`);
  });

  const backupScheduler = startDailyBackupScheduler({ hour: 4, minute: 0 });
  if (backupScheduler.active) {
    console.log('🗄️  Daily database backup scheduler armed for 04:00 AM IST');
  }

  // Handle unhandled Promise rejections
  process.on('unhandledRejection', (reason, promise) => {
    console.error('CRITICAL: Unhandled Rejection at:', promise, 'reason:', reason);
    backupScheduler.stop();
    server.close(() => {
      process.exit(1);
    });
  });

  // Graceful shutdown on SIGTERM / SIGINT
  const handleShutdown = (signal) => {
    console.log(`Received ${signal}. Gracefully closing HTTP server...`);
    backupScheduler.stop();
    server.close(() => {
      console.log('HTTP server closed.');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  process.on('SIGINT', () => handleShutdown('SIGINT'));
};

startServer();
