import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInAnonymously,
  signOut as firebaseSignOut,
  type Auth,
  type User,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { HOST_EMAIL } from '../types/room';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'oarevalo-play.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'oarevalo-play',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'oarevalo-play.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '113131587107',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:113131587107:web:611ea8a8de5a47e6c1d396',
};

const databaseId = import.meta.env.VITE_FIREBASE_DATABASE_ID || undefined;

export const isFirebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (isFirebaseConfigured) {
  app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  authInstance = getAuth(app);
  dbInstance = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
}

export const auth = authInstance;
export const db = dbInstance;

const PENDING_HOST_REDIRECT_KEY = 'play_pending_host_redirect_v1';

export function ensureLocalhostOrigin(): void {
  if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
    const url = new URL(window.location.href);
    url.hostname = 'localhost';
    window.location.replace(url.toString());
  }
}

export function isEmbeddedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function isAuthorizedHostUser(user: User | null | undefined): boolean {
  if (!user || user.isAnonymous || !user.email || !user.emailVerified) {
    return false;
  }
  return user.email.toLowerCase() === HOST_EMAIL.toLowerCase();
}

export function hasPendingHostRedirect(): boolean {
  try {
    return sessionStorage.getItem(PENDING_HOST_REDIRECT_KEY) === '1';
  } catch {
    return false;
  }
}

export function clearPendingHostRedirect(): void {
  try {
    sessionStorage.removeItem(PENDING_HOST_REDIRECT_KEY);
  } catch {
    // ignore
  }
}

export interface HostSignInResult {
  user: User | null;
  redirecting?: boolean;
  needsExternalBrowser?: boolean;
  errorMessage?: string;
}

export async function signInHostWithGoogle(): Promise<HostSignInResult> {
  if (!auth) {
    return {
      user: null,
      errorMessage: 'Falta configurar VITE_FIREBASE_API_KEY para conectar con Firebase.',
    };
  }
  ensureLocalhostOrigin();

  if (isAuthorizedHostUser(auth.currentUser)) {
    return { user: auth.currentUser };
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    const result = await signInWithPopup(auth, provider);
    if (!isAuthorizedHostUser(result.user)) {
      await firebaseSignOut(auth);
      return {
        user: null,
        errorMessage: `Solo la cuenta anfitriona autorizada (${HOST_EMAIL}) puede crear salas. Los demás jugadores pueden unirse gratis con código.`,
      };
    }
    return { user: result.user };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      if (isEmbeddedIframe()) {
        return {
          user: null,
          needsExternalBrowser: true,
          errorMessage: 'Abre la página en una pestaña nueva del navegador para iniciar sesión con Google.',
        };
      }
      try {
        sessionStorage.setItem(PENDING_HOST_REDIRECT_KEY, '1');
      } catch {
        // ignore
      }
      await signInWithRedirect(auth, provider);
      return { user: null, redirecting: true };
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { user: null, errorMessage: 'Inicio de sesión cancelado.' };
    }
    if (code === 'auth/unauthorized-domain') {
      return {
        user: null,
        errorMessage: 'Este dominio no está autorizado para Google Sign-In en Firebase.',
      };
    }
    const msg = err instanceof Error ? err.message : 'Error al iniciar sesión con Google.';
    return { user: null, errorMessage: msg };
  }
}

export async function resolveHostRedirectResult(): Promise<HostSignInResult> {
  if (!auth) return { user: null };
  try {
    const result = await getRedirectResult(auth);
    clearPendingHostRedirect();
    if (!result?.user) {
      if (isAuthorizedHostUser(auth.currentUser)) {
        return { user: auth.currentUser };
      }
      return { user: null };
    }
    if (!isAuthorizedHostUser(result.user)) {
      await firebaseSignOut(auth);
      return {
        user: null,
        errorMessage: `Solo ${HOST_EMAIL} puede crear salas.`,
      };
    }
    return { user: result.user };
  } catch (err) {
    clearPendingHostRedirect();
    const msg = err instanceof Error ? err.message : 'Error al completar el acceso con Google.';
    return { user: null, errorMessage: msg };
  }
}

export async function ensureGuestSignIn(): Promise<User> {
  if (!auth) {
    throw new Error('Firebase no está configurado. Verifica VITE_FIREBASE_API_KEY.');
  }
  if (auth.currentUser) {
    return auth.currentUser;
  }
  try {
    const cred = await signInAnonymously(auth);
    return cred.user;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? '';
    if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
      throw new Error(
        'El acceso anónimo no está habilitado en Firebase Auth. Actívalo para permitir invitados.',
      );
    }
    throw err instanceof Error ? err : new Error('No se pudo iniciar sesión como invitado.');
  }
}

export async function signOutUser(): Promise<void> {
  if (!auth) return;
  await firebaseSignOut(auth);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw error instanceof Error ? error : new Error(JSON.stringify(errInfo));
}
