import { useEffect, useState } from 'react';
import { collection, onSnapshot, orderBy, query, limit } from 'firebase/firestore';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider, useToast } from './contexts/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { OperatorApp } from './components/operator/OperatorApp';
import { AdminDashboard } from './components/dashboard/AdminDashboard';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import {
  AppUser,
  AuditLogEntry,
  CountRecord,
  MasterLokasiItem,
  MasterSkuItem,
  StockSession,
  UserInvite,
} from './types/stockOpname';

function StockOpnameRouter() {
  const { configured, authReady, appUser, viewMode } = useAuth();
  const { showToast } = useToast();

  const [sessions, setSessions] = useState<StockSession[]>([]);
  const [masterSkus, setMasterSkus] = useState<MasterSkuItem[]>([]);
  const [masterLokasi, setMasterLokasi] = useState<MasterLokasiItem[]>([]);
  const [counts, setCounts] = useState<CountRecord[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [userInvites, setUserInvites] = useState<UserInvite[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  useEffect(() => {
    if (!configured || !authReady || !appUser || !db) {
      return;
    }

    const reportError = (err: unknown, path: string) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch {
        showToast(`Gagal sinkronisasi koleksi ${path}. Periksa Firestore Rules.`, 'error');
      }
    };

    const unsubSessions = onSnapshot(
      query(collection(db, 'sessions'), orderBy('createdAt', 'desc'), limit(100)),
      (snap) => {
        setSessions(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StockSession, 'id'>),
          })),
        );
      },
      (err) => reportError(err, 'sessions'),
    );

    const unsubSkus = onSnapshot(
      query(collection(db, 'masterSku'), limit(5000)),
      (snap) => {
        setMasterSkus(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MasterSkuItem, 'id'>),
          })),
        );
      },
      (err) => reportError(err, 'masterSku'),
    );

    const unsubLokasi = onSnapshot(
      query(collection(db, 'masterLokasi'), limit(3000)),
      (snap) => {
        setMasterLokasi(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MasterLokasiItem, 'id'>),
          })),
        );
      },
      (err) => reportError(err, 'masterLokasi'),
    );

    const unsubCounts = onSnapshot(
      query(collection(db, 'counts'), orderBy('updatedAt', 'desc'), limit(5000)),
      { includeMetadataChanges: true },
      (snap) => {
        setCounts(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CountRecord, 'id'>),
            hasPendingWrites: d.metadata.hasPendingWrites,
          })),
        );
      },
      (err) => reportError(err, 'counts'),
    );

    let unsubUsers: (() => void) | undefined;
    let unsubInvites: (() => void) | undefined;
    let unsubLogs: (() => void) | undefined;

    if (appUser.role === 'ADMIN') {
      unsubUsers = onSnapshot(
        query(collection(db, 'users'), limit(50)),
        (snap) => {
          setUsers(snap.docs.map((d) => d.data() as AppUser));
        },
        (err) => reportError(err, 'users'),
      );

      unsubInvites = onSnapshot(
        query(collection(db, 'userInvites'), limit(50)),
        (snap) => {
          setUserInvites(snap.docs.map((d) => d.data() as UserInvite));
        },
        (err) => reportError(err, 'userInvites'),
      );

      unsubLogs = onSnapshot(
        query(collection(db, 'auditLog'), orderBy('waktu', 'desc'), limit(500)),
        (snap) => {
          setAuditLogs(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<AuditLogEntry, 'id'>),
            })),
          );
        },
        (err) => reportError(err, 'auditLog'),
      );
    }

    return () => {
      unsubSessions();
      unsubSkus();
      unsubLokasi();
      unsubCounts();
      unsubUsers?.();
      unsubInvites?.();
      unsubLogs?.();
    };
  }, [configured, authReady, appUser?.uid, appUser?.role, showToast]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 p-6">
        <div className="w-9 h-9 border-3 border-sky-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-medium text-slate-600">
          Menyiapkan sistem Stock Opname...
        </p>
      </div>
    );
  }

  if (!appUser) {
    return <AuthScreen />;
  }

  if (appUser.role === 'PETUGAS' || viewMode === 'OPERATOR') {
    return (
      <OperatorApp
        sessions={sessions}
        masterSkus={masterSkus}
        masterLokasi={masterLokasi}
        counts={counts}
      />
    );
  }

  return (
    <AdminDashboard
      sessions={sessions}
      masterSkus={masterSkus}
      masterLokasi={masterLokasi}
      counts={counts}
      users={users}
      userInvites={userInvites}
      auditLogs={auditLogs}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <StockOpnameRouter />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
