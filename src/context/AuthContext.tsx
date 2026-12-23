import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { ensureUserProfile } from '../services/inventoryService';
import type { UserProfile } from '../types/inventory';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logOut: () => Promise<void>;
  refreshProfile: (updated: Partial<UserProfile>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let resolved = false;
    const safetyTimer = window.setTimeout(() => {
      if (!resolved) {
        setAuthReady(true);
      }
    }, 5000);

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      resolved = true;
      window.clearTimeout(safetyTimer);
      setUser(firebaseUser);
      setAuthError(null);
      if (firebaseUser) {
        try {
          const loaded = await ensureUserProfile(
            firebaseUser.uid,
            firebaseUser.displayName || 'Store Owner',
            firebaseUser.email,
            firebaseUser.photoURL,
          );
          setProfile(loaded);
        } catch (err) {
          console.error('Failed to load user profile:', err);
          setAuthError('Could not initialize your workspace profile.');
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return () => {
      window.clearTimeout(safetyTimer);
      unsub();
    };
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') return;
      if (code === 'auth/popup-blocked') {
        setAuthError('Popup was blocked by your browser. Please allow popups and try again.');
        return;
      }
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
    }
  };

  const logOut = async () => {
    await signOut(auth);
  };

  const refreshProfile = (updated: Partial<UserProfile>) => {
    setProfile((prev) => (prev ? { ...prev, ...updated } : prev));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        authError,
        signInWithGoogle,
        logOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
