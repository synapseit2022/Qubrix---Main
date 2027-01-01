import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { registerFirebaseTokenProvider } from './SiteAccessContext.tsx';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  redirectError: unknown;
  signIn: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  getToken: (forceRefresh?: boolean) => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  redirectError: null,
  signIn: async () => {},
  signInWithGoogle: async () => {},
  signInWithEmail: async () => {},
  signUpWithEmail: async () => {},
  resetPassword: async () => {},
  logout: async () => {},
  getToken: async () => null,
});

function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [redirectError, setRedirectError] = useState<unknown>(null);
  const userRef = useRef<User | null>(null);

  const getToken = useCallback(async (forceRefresh = false) => {
    const targetUser = auth.currentUser ?? userRef.current;
    if (!targetUser) return null;
    try {
      return await targetUser.getIdToken(forceRefresh);
    } catch {
      if (!forceRefresh) {
        return await targetUser.getIdToken(true).catch(() => null);
      }
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    let unsub: (() => void) | undefined;
    registerFirebaseTokenProvider(() => getToken(false));

    const initAuth = async () => {
      try {
        if (typeof auth.authStateReady === 'function') {
          await auth.authStateReady();
        }
        await getRedirectResult(auth).catch((err) => {
          if (active) setRedirectError(err);
          return null;
        });
      } finally {
        if (active) {
          unsub = onAuthStateChanged(auth, (u) => {
            userRef.current = u;
            setUser(u);
            setLoading(false);
          });
        }
      }
    };

    void initAuth();

    return () => {
      active = false;
      registerFirebaseTokenProvider(null);
      unsub?.();
    };
  }, [getToken]);

  const signInWithGoogle = useCallback(async () => {
    setRedirectError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code || '';
      const message = err instanceof Error ? err.message : String(err);
      const isPopupBlockedOrUnsupported =
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        message.includes('auth/popup-blocked') ||
        message.includes('auth/operation-not-supported-in-this-environment');

      if (isPopupBlockedOrUnsupported && !isEmbeddedIframe()) {
        await signInWithRedirect(auth, googleAuthProvider);
        return;
      }
      throw err;
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setRedirectError(null);
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const signUpWithEmail = useCallback(
    async (email: string, password: string, displayName?: string) => {
      setRedirectError(null);
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (displayName && displayName.trim()) {
        await updateProfile(cred.user, { displayName: displayName.trim() });
      }
    },
    []
  );

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const logout = useCallback(async () => {
    setRedirectError(null);
    userRef.current = null;
    await signOut(auth);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        redirectError,
        signIn: signInWithGoogle,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        logout,
        getToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
