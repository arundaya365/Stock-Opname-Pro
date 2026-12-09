import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, googleProvider, testFirestoreConnection } from '../lib/firebase';
import { isFirebaseConfigured } from '../firebaseConfig';
import { AppUser, AppViewMode } from '../types/stockOpname';
import {
  checkBootstrapInitialized,
  ensureGoogleUserProfile,
  updateOperatorPresence,
} from '../services/firestoreService';

interface AuthContextValue {
  configured: boolean;
  authReady: boolean;
  isBootstrapped: boolean;
  refreshBootstrap: () => Promise<void>;
  appUser: AppUser | null;
  authError: string | null;
  viewMode: AppViewMode;
  setViewMode: (mode: AppViewMode) => void;
  isOnline: boolean;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const configured = isFirebaseConfigured();
  const [authReady, setAuthReady] = useState(!configured);
  const [isBootstrapped, setIsBootstrapped] = useState(true);
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<AppViewMode>('OPERATOR');
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  const refreshBootstrap = async () => {
    if (!configured) return;
    const done = await checkBootstrapInitialized();
    setIsBootstrapped(done);
  };

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!configured || !auth) {
      setAuthReady(true);
      return;
    }

    void testFirestoreConnection();
    void refreshBootstrap();

    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        setFirebaseUid(fbUser.uid);
        setAuthError(null);
      } else {
        setFirebaseUid(null);
        setAppUser(null);
        setAuthReady(true);
      }
    });

    return () => unsubAuth();
  }, [configured]);

  useEffect(() => {
    if (!configured || !db || !firebaseUid) return;

    const unsubUser = onSnapshot(
      doc(db, 'users', firebaseUid),
      (snap) => {
        if (!snap.exists()) {
          // Jangan langsung tampilkan error jika Google login sedang menyiapkan dokumen profil
          setAppUser(null);
          setAuthReady(true);
          return;
        }
        const userData = snap.data() as AppUser;
        if (!userData.aktif) {
          setAppUser(null);
          setAuthError('Akun Anda sedang dinonaktifkan oleh Admin.');
          setAuthReady(true);
          if (auth) void signOut(auth);
          return;
        }

        setAppUser((prev) => {
          if (!prev) {
            setViewMode(userData.role === 'ADMIN' ? 'DASHBOARD' : 'OPERATOR');
          }
          return userData;
        });
        setAuthError(null);
        setAuthReady(true);
      },
      (err) => {
        console.error('Error membaca profil pengguna:', err);
        setAuthError('Gagal memuat profil pengguna. Periksa koneksi atau aturan Firestore.');
        setAuthReady(true);
      },
    );

    return () => unsubUser();
  }, [configured, firebaseUid]);

  useEffect(() => {
    if (!appUser) return;
    void updateOperatorPresence(appUser.uid);
    const timer = window.setInterval(() => {
      if (navigator.onLine) {
        void updateOperatorPresence(appUser.uid);
      }
    }, 60000);
    return () => window.clearInterval(timer);
  }, [appUser?.uid]);

  const login = async (email: string, password: string) => {
    if (!auth) throw new Error('Firebase belum dikonfigurasi.');
    setAuthError(null);
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const loginWithGoogle = async () => {
    if (!auth) throw new Error('Firebase belum dikonfigurasi.');
    setAuthError(null);
    const cred = await signInWithPopup(auth, googleProvider);
    const email = cred.user.email || '';
    const displayName = cred.user.displayName || '';
    const res = await ensureGoogleUserProfile({
      uid: cred.user.uid,
      email,
      displayName,
    });
    if (!res.ok) {
      await signOut(auth);
      throw new Error(res.reason || 'Akses ditolak.');
    }
    await refreshBootstrap();
  };

  const logout = async () => {
    if (!auth) return;
    await signOut(auth);
    setAppUser(null);
    setFirebaseUid(null);
  };

  return (
    <AuthContext.Provider
      value={{
        configured,
        authReady,
        isBootstrapped,
        refreshBootstrap,
        appUser,
        authError,
        viewMode,
        setViewMode,
        isOnline,
        login,
        loginWithGoogle,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AuthProvider');
  return ctx;
}
