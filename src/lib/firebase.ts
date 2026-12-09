import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import { firebaseConfig, isFirebaseConfigured } from '../firebaseConfig';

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
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let secondaryAppInstance: FirebaseApp | null = null;

function initFirebaseServices(): void {
  if (!isFirebaseConfigured()) {
    return;
  }

  if (!appInstance) {
    appInstance = getApps().some((a) => a.name === '[DEFAULT]')
      ? getApp()
      : initializeApp(firebaseConfig);
  }

  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';

  if (!dbInstance) {
    try {
      dbInstance = initializeFirestore(
        appInstance,
        {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        },
        databaseId,
      );
    } catch {
      dbInstance = getFirestore(appInstance, databaseId);
    }
  }

  if (!authInstance) {
    authInstance = getAuth(appInstance);
  }
}

initFirebaseServices();

export const app = appInstance;
export const db = dbInstance;
export const auth = authInstance;
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function createSecondaryAuthUser(email: string, password: string): Promise<string> {
  if (!isFirebaseConfigured()) {
    throw new Error('Konfigurasi Firebase belum diisi.');
  }
  if (!secondaryAppInstance) {
    const existing = getApps().find((a) => a.name === 'SecondaryUserCreator');
    secondaryAppInstance = existing ?? initializeApp(firebaseConfig, 'SecondaryUserCreator');
  }
  const secondaryAuth = getAuth(secondaryAppInstance);
  const credential = await createUserWithEmailAndPassword(secondaryAuth, email, password);
  const newUid = credential.user.uid;
  await signOut(secondaryAuth);
  return newUid;
}

export async function testFirestoreConnection(): Promise<void> {
  if (!dbInstance || !isFirebaseConfigured()) return;
  try {
    await getDocFromServer(doc(dbInstance, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: authInstance?.currentUser?.uid ?? null,
      email: authInstance?.currentUser?.email ?? null,
      emailVerified: authInstance?.currentUser?.emailVerified ?? null,
      isAnonymous: authInstance?.currentUser?.isAnonymous ?? null,
      tenantId: authInstance?.currentUser?.tenantId ?? null,
      providerInfo:
        authInstance?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
