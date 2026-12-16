import { resolveSession } from '../services/sessions.js';
import { Audit } from '../models/RoleApplication.js';
export { resolveJwtSecret } from '../services/sessions.js';

function authenticate(optional) {
  return async (req, res, next) => {
    try {
      const header = req.headers.authorization || '';
      if (!header.startsWith('Bearer ')) throw new Error('Missing bearer');
      req.user = await resolveSession(header.slice(7).trim());
    } catch (error) {
      req.user = null;
      if (!optional) return res.status(401).json({ success: false,
        code: error.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'SESSION_REVOKED',
        message: 'Please sign in again.' });
    }
    next();
  };
}
const required = authenticate(false);
export function authMiddleware(req,res,next) { return required(req,res,next); }
export const optionalAuthMiddleware = authenticate(true);
export const requireActiveRole = (...allowed) => (req,res,next) => {
  if (allowed.includes(req.user?.role)) return next();
  Audit.create({ actorId: req.user?.id, action: 'access.denied', targetRole: allowed[0], requestId: req.id })
    .catch(() => console.error('Unable to audit denied access'));
  res.status(403).json({ success:false, code:'INVALID_ACTIVE_ROLE', message:'Switch to an authorized portal.' });
};
export const requireRecent = (req,res,next) => {
  if (req.user.authenticatedAt > new Date(Date.now() - 15*60000)) return next();
  res.status(403).json({ success:false, code:'RECENT_AUTH_REQUIRED', message:'Log in again to confirm this action.' });
};
