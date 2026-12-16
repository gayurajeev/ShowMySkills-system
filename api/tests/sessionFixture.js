import jwt from 'jsonwebtoken';
import User from '../src/models/User.js';
import { generateTokenPair, resolveJwtSecret } from '../src/services/sessions.js';

export async function createSessions(users) {
  for (const u of users) {
    const doc = await User.create({...u, accountType:u.role === 'company' ? 'company':'individual',roles:[u.role]});
    u.accessToken = (await generateTokenPair(doc)).accessToken;
  }
}

// Only for HTTP unit tests whose profile or storage boundary is already stubbed.
export function stubSessions(t) {
  t.mock.method(User,'findOne',({roles:role}) => ({
    select:() => ({lean:async () => ({
      roles:role === 'admin' ? ['student','admin']:[role],
      accountType:role === 'company' ? 'company':'individual',accountStatus:'active',emailVerified:true,
      refreshTokens:[{_id:'fixture',mfa:true,authenticatedAt:new Date()}],
    })}),
  }));
  return (sub,activeRole) => jwt.sign({sub,activeRole,authVersion:0,sessionId:'fixture'},resolveJwtSecret(),
    {issuer:'showmyskills-api',audience:'showmyskills-web',expiresIn:'5m'});
}
