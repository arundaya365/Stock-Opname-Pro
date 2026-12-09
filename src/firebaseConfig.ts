import firebaseAppletConfig from '../firebase-applet-config.json';

/**
 * KONFIGURASI FIREBASE APLIKASI STOCK OPNAME
 * -----------------------------------------
 * Otomatis membaca konfigurasi dari firebase-applet-config.json.
 * Jika ingin memindahkan ke project Firebase lain, cukup ganti nilai di bawah
 * atau perbarui firebase-applet-config.json.
 */
export const firebaseConfig = {
  apiKey: firebaseAppletConfig.apiKey,
  authDomain: firebaseAppletConfig.authDomain,
  projectId: firebaseAppletConfig.projectId,
  storageBucket: firebaseAppletConfig.storageBucket,
  messagingSenderId: firebaseAppletConfig.messagingSenderId,
  appId: firebaseAppletConfig.appId,
  firestoreDatabaseId: firebaseAppletConfig.firestoreDatabaseId,
};

export function isFirebaseConfigured(): boolean {
  return (
    Boolean(firebaseConfig.apiKey) &&
    !firebaseConfig.apiKey.startsWith('GANTI_DENGAN_') &&
    Boolean(firebaseConfig.projectId) &&
    !firebaseConfig.projectId.startsWith('GANTI_DENGAN_') &&
    Boolean(firebaseConfig.appId) &&
    !firebaseConfig.appId.startsWith('GANTI_DENGAN_')
  );
}
