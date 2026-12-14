import type { NextRequest } from 'next/server';
import type { Identity } from './oidc';

export const localToken = 'milqa-local-development-only';
export const localCompany = '00000000-0000-4000-8000-000000000001';
export function localDevelopment(env: NodeJS.ProcessEnv = process.env) {
  if (env.NODE_ENV !== 'development' || env.MILQA_LOCAL_DEVELOPMENT !== '1' || env.K_SERVICE || env.VERCEL) return false;
  try {
    const db = new URL(env.MILQA_LOCAL_DATABASE_URL || '');
    return db.protocol === 'postgresql:' && db.hostname === '127.0.0.1' && db.port === '55432' && db.pathname === '/milqa_development';
  } catch { return false; }
}
export function localRequest(req: NextRequest, write = false) {
  return localDevelopment() && req.nextUrl.protocol === 'http:' && ['127.0.0.1','localhost'].includes(req.nextUrl.hostname) &&
    req.headers.get('host') === '127.0.0.1:3030' && (!write || req.headers.get('origin') === 'http://127.0.0.1:3030') &&
    (!req.headers.has('x-forwarded-host') || req.headers.get('x-forwarded-host') === '127.0.0.1:3030');
}
export function localIdentity(): Identity {
  return { subject: 'milqa-local-developer', name: '開発用ユーザー', email: '', authTime: Math.floor(Date.now()/1000), mfaVerified: true,
    companies: [{ id: localCompany, name: 'ローカル開発用', role: 'owner' }] };
}
export function localClaims() {
  const stamp = Math.floor(Date.now()/1000);
  return { iss: 'https://www.kagimo.app', sub: 'milqa-local-developer', aud: 'milqa', role: 'authenticated', auth_time: stamp, exp: stamp+600,
    milqa: { version: 1, client_id: 'milqa', organizations: [{id: localCompany, name: 'ローカル開発用', role: 'owner'}],
      assurance: {auth_time: stamp, acr: 'urn:kagimo:acr:webauthn-uv', amr: ['webauthn','user_verification']} } };
}
