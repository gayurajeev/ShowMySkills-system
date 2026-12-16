
import jwt from 'jsonwebtoken';

const PLACEHOLDER_SECRETS = new Set([
  'dev_secret_key_showmyskills_2026',
  'replace-this-with-a-long-random-secret-before-deployment',
]);

export function resolveJwtSecret() {
  const configured = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    if (!configured || configured.length < 32 || PLACEHOLDER_SECRETS.has(configured)) {
      throw new Error('CRITICAL: JWT_SECRET must be set to a strong (>=32 chars) secret in production.');
    }
    return configured;
  }
  return configured || 'dev_secret_key_showmyskills_2026';
}

export const authMiddleware = (req, res, next) => {
  const authorization = req.headers.authorization;

  if (!authorization || !authorization.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized: Bearer token required',
    });
  }

  const token = authorization.slice(7).trim();

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized: Token is missing',
    });
  }

  let jwtSecret;
  try {
    jwtSecret = resolveJwtSecret();
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: 'Server authentication configuration error',
    });
  }

  try {
    const decoded = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });

    if (!decoded.sub) {
      return res.status(401).json({
        success: false,
        code: 'INVALID_TOKEN',
        message: 'Unauthorized: Invalid token payload',
      });
    }
    if (process.env.SINGLE_ADMIN_MODE === 'true' && decoded.role === 'admin' &&
        decoded.email !== process.env.OFFICIAL_ADMIN_EMAIL) {
      return res.status(403).json({ success: false, message: 'This administrator is disabled.' });
    }

    req.user = {
      id: decoded.sub,
      email: decoded.email,
      role: decoded.role,
      roleTag: decoded.roleTag,
    };

    next();
  } catch (error) {
    const isExpired = error.name === 'TokenExpiredError';
    return res.status(401).json({
      success: false,
      code: isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
      message: isExpired
        ? 'Unauthorized: Access token has expired'
        : 'Unauthorized: Invalid or expired token',
    });
  }
};

export const optionalAuthMiddleware = (req, res, next) => {
  const authorization = req.headers.authorization;
  if (!authorization || !authorization.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }

  const token = authorization.slice(7).trim();
  if (!token) {
    req.user = null;
    return next();
  }

  const jwtSecret = process.env.JWT_SECRET || 'dev_secret_key_showmyskills_2026';
  try {
    const decoded = jwt.verify(token, jwtSecret);
    if (!decoded?.sub) {
      req.user = null;
      return next();
    }
    req.user = {
      id: decoded.sub,
      email: decoded.email,
      role: decoded.role,
      roleTag: decoded.roleTag,
    };
  } catch {
    req.user = null;
  }
  return next();
};
