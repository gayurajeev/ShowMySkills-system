import { OAuth2Client } from 'google-auth-library';

export const defaultGoogleClientId = '151749810186-rh96r1afb7q99c4be02uje6hbl7ck79m.apps.googleusercontent.com';
const client = new OAuth2Client();

export async function verifyGoogleIdentity(idToken) {
  if (typeof idToken !== 'string' || !idToken || idToken.length > 8192) {
    throw Object.assign(new Error('A Google ID token is required.'), { statusCode: 400 });
  }
  try {
    const ticket = await client.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID || defaultGoogleClientId,
    });
    return ticket.getPayload();
  } catch {
    throw Object.assign(new Error('Google could not verify this sign-in. Try again.'), { statusCode: 401 });
  }
}
