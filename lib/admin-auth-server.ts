// Server side of the admin sign-in: every admin action calls requireAdmin first.
import 'server-only';
import { getAuth } from 'firebase-admin/auth';
import { db } from '@/lib/firebase-admin';

export class AdminAuthError extends Error {}

/** Who may use the admin page. Set ADMIN_EMAILS (comma-separated) to change it. */
function adminEmails(): string[] {
  const fromEnv = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return fromEnv.length ? fromEnv : ['eltondede@yahoo.com', 'dedeelton@gmail.com'];
}

/** Checks the sign-in token and that the account is on the admin list. Returns its email. */
export async function requireAdmin(idToken: unknown): Promise<string> {
  if (typeof idToken !== 'string' || !idToken) {
    throw new AdminAuthError('You are signed out. Sign in again.');
  }
  db(); // starts the Firebase Admin app if it isn't running yet
  let decoded;
  try {
    decoded = await getAuth().verifyIdToken(idToken);
  } catch {
    throw new AdminAuthError('Your session expired. Sign in again.');
  }
  const email = decoded.email?.toLowerCase();
  if (!email || !adminEmails().includes(email)) {
    throw new AdminAuthError('This account does not have admin access.');
  }
  return email;
}
