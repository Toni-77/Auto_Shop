// Browser side of the admin sign-in (Firebase Authentication, email + password).
// Uses only the public web settings of the Firebase project; nothing secret is here.
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || 'auto-shop-v2.firebaseapp.com',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'auto-shop-v2',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '1:344660926490:web:c8afbf0ddb7e745f4271a3',
};

export const authConfigured = Boolean(firebaseConfig.apiKey);

function auth() {
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  return getAuth(app);
}

export type AdminUser = { email: string };

export function watchAdminUser(callback: (user: AdminUser | null) => void) {
  return onAuthStateChanged(auth(), (user: User | null) =>
    callback(user?.email ? { email: user.email } : null),
  );
}

export async function adminSignIn(email: string, password: string) {
  await signInWithEmailAndPassword(auth(), email.trim(), password);
}

export async function adminSignOut() {
  await signOut(auth());
}

export async function adminResetPassword(email: string) {
  await sendPasswordResetEmail(auth(), email.trim());
}

/** A short-lived proof of sign-in that every admin server action checks. */
export async function adminToken(): Promise<string> {
  const user = auth().currentUser;
  if (!user) throw new Error('You are signed out. Sign in again.');
  return user.getIdToken();
}
