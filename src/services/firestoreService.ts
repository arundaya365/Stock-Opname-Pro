import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  runTransaction,
  increment,
  query,
  where,
  getDocs,
  limit,
} from 'firebase/firestore';
import { sendPasswordResetEmail } from 'firebase/auth';
import {
  auth,
  db,
  createSecondaryAuthUser,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  AppUser,
  CountRecord,
  CountStatus,
  MasterLokasiItem,
  MasterSkuItem,
  StockSession,
  UserRole,
} from '../types/stockOpname';
import { toSafeId } from '../lib/utils';

function requireDb() {
  if (!db) {
    throw new Error('Firebase belum dikonfigurasi di src/firebaseConfig.ts');
  }
  return db;
}

function makeLogId(): string {
  return `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function writeAuditLog(params: {
  aksi: string;
  target: string;
  nilaiLama: string;
  nilaiBaru: string;
  userId: string;
  userName: string;
}): Promise<void> {
  const firestore = requireDb();
  const logId = makeLogId();
  const path = `auditLog/${logId}`;
  try {
    await setDoc(doc(firestore, 'auditLog', logId), {
      aksi: params.aksi.slice(0, 80),
      target: params.target.slice(0, 160),
      nilaiLama: params.nilaiLama.slice(0, 500),
      nilaiBaru: params.nilaiBaru.slice(0, 500),
      userId: params.userId,
      userName: params.userName.slice(0, 120),
      waktu: Date.now(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function checkBootstrapInitialized(): Promise<boolean> {
  if (!db) return true;
  try {
    const snap = await getDoc(doc(db, 'system', 'bootstrap'));
    return snap.exists();
  } catch {
    return true;
  }
}

export async function registerFirstAdmin(params: {
  nama: string;
  email: string;
  password: string;
}): Promise<void> {
  const firestore = requireDb();
  if (!auth) throw new Error('Firebase Auth belum siap.');

  const { createUserWithEmailAndPassword } = await import('firebase/auth');
  const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
  const uid = cred.user.uid;
  const now = Date.now();

  const batch = writeBatch(firestore);
  batch.set(doc(firestore, 'system', 'bootstrap'), {
    initialized: true,
    adminUid: uid,
    createdAt: now,
  });
  batch.set(doc(firestore, 'users', uid), {
    uid,
    nama: params.nama.trim(),
    email: params.email.trim().toLowerCase(),
    role: 'ADMIN' as UserRole,
    aktif: true,
    lastActive: now,
    lastLokasi: '',
    createdAt: now,
  });
  await batch.commit();
}

export async function createManagedUser(params: {
  nama: string;
  email: string;
  password: string;
  role: UserRole;
  adminUser: AppUser;
  currentActiveCount: number;
}): Promise<void> {
  const firestore = requireDb();
  if (params.currentActiveCount >= 10) {
    throw new Error('Batas maksimal 10 user aktif telah tercapai.');
  }

  const newUid = await createSecondaryAuthUser(params.email.trim(), params.password);
  const now = Date.now();
  const path = `users/${newUid}`;
  try {
    await setDoc(doc(firestore, 'users', newUid), {
      uid: newUid,
      nama: params.nama.trim(),
      email: params.email.trim().toLowerCase(),
      role: params.role,
      aktif: true,
      lastActive: now,
      lastLokasi: '',
      createdAt: now,
    });
    await writeAuditLog({
      aksi: 'TAMBAH_USER',
      target: `${params.nama.trim()} (${params.email.trim()})`,
      nilaiLama: '-',
      nilaiBaru: `Role: ${params.role}, Aktif: Ya`,
      userId: params.adminUser.uid,
      userName: params.adminUser.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateManagedUser(params: {
  targetUser: AppUser;
  updates: { nama: string; role: UserRole; aktif: boolean };
  adminUser: AppUser;
  currentActiveCount: number;
}): Promise<void> {
  const firestore = requireDb();
  if (!params.targetUser.aktif && params.updates.aktif && params.currentActiveCount >= 10) {
    throw new Error('Tidak dapat mengaktifkan user: batas maksimal 10 user aktif sudah terpenuhi.');
  }
  const path = `users/${params.targetUser.uid}`;
  try {
    await updateDoc(doc(firestore, 'users', params.targetUser.uid), {
      nama: params.updates.nama.trim(),
      role: params.updates.role,
      aktif: params.updates.aktif,
    });
    await writeAuditLog({
      aksi: 'EDIT_USER',
      target: params.targetUser.email,
      nilaiLama: `${params.targetUser.nama} | ${params.targetUser.role} | ${params.targetUser.aktif ? 'Aktif' : 'Nonaktif'}`,
      nilaiBaru: `${params.updates.nama.trim()} | ${params.updates.role} | ${params.updates.aktif ? 'Aktif' : 'Nonaktif'}`,
      userId: params.adminUser.uid,
      userName: params.adminUser.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sendResetPassword(targetUser: AppUser, adminUser: AppUser): Promise<void> {
  if (!auth) throw new Error('Firebase Auth belum siap.');
  await sendPasswordResetEmail(auth, targetUser.email);
  await writeAuditLog({
    aksi: 'RESET_PASSWORD',
    target: targetUser.email,
    nilaiLama: '-',
    nilaiBaru: 'Email reset password dikirim',
    userId: adminUser.uid,
    userName: adminUser.nama,
  });
}

export async function ensureGoogleUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<{ ok: boolean; reason?: string }> {
  const firestore = requireDb();
  const emailLower = params.email.trim().toLowerCase();
  const userRef = doc(firestore, 'users', params.uid);
  const userSnap = await getDoc(userRef);
  if (userSnap.exists()) {
    return { ok: true };
  }

  const now = Date.now();
  const isOwner = emailLower === 'aysa.kimi@gmail.com';
  const bootstrapSnap = await getDoc(doc(firestore, 'system', 'bootstrap'));
  const bootstrapPending = !bootstrapSnap.exists();

  if (isOwner || bootstrapPending) {
    const batch = writeBatch(firestore);
    if (bootstrapPending) {
      batch.set(doc(firestore, 'system', 'bootstrap'), {
        initialized: true,
        adminUid: params.uid,
        createdAt: now,
      });
    }
    batch.set(userRef, {
      uid: params.uid,
      nama: params.displayName?.trim() || emailLower.split('@')[0],
      email: emailLower,
      role: 'ADMIN' as UserRole,
      aktif: true,
      lastActive: now,
      lastLokasi: '',
      createdAt: now,
    });
    await batch.commit();
    return { ok: true };
  }

  const inviteSnap = await getDoc(doc(firestore, 'userInvites', emailLower));
  if (inviteSnap.exists()) {
    const invite = inviteSnap.data() as {
      nama: string;
      role: UserRole;
      aktif: boolean;
    };
    if (!invite.aktif) {
      return { ok: false, reason: 'Undangan akun Anda sedang dinonaktifkan oleh Admin.' };
    }
    await setDoc(userRef, {
      uid: params.uid,
      nama: invite.nama || params.displayName?.trim() || emailLower.split('@')[0],
      email: emailLower,
      role: invite.role,
      aktif: true,
      lastActive: now,
      lastLokasi: '',
      createdAt: now,
    });
    return { ok: true };
  }

  return {
    ok: false,
    reason: `Email ${emailLower} belum didaftarkan oleh Admin. Minta Admin menambahkan email Anda di menu User.`,
  };
}

export async function createUserInvite(params: {
  nama: string;
  email: string;
  role: UserRole;
  adminUser: AppUser;
  currentActiveCount: number;
}): Promise<void> {
  const firestore = requireDb();
  if (params.currentActiveCount >= 10) {
    throw new Error('Batas maksimal 10 user aktif telah tercapai.');
  }
  const emailLower = params.email.trim().toLowerCase();
  const path = `userInvites/${emailLower}`;
  try {
    await setDoc(doc(firestore, 'userInvites', emailLower), {
      email: emailLower,
      nama: params.nama.trim(),
      role: params.role,
      aktif: true,
      createdBy: params.adminUser.nama,
      createdAt: Date.now(),
    });
    await writeAuditLog({
      aksi: 'UNDANG_USER_GOOGLE',
      target: `${params.nama.trim()} (${emailLower})`,
      nilaiLama: '-',
      nilaiBaru: `Role: ${params.role}`,
      userId: params.adminUser.uid,
      userName: params.adminUser.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteUserInvite(email: string, adminUser: AppUser): Promise<void> {
  const firestore = requireDb();
  const emailLower = email.trim().toLowerCase();
  const path = `userInvites/${emailLower}`;
  try {
    await deleteDoc(doc(firestore, 'userInvites', emailLower));
    await writeAuditLog({
      aksi: 'HAPUS_UNDANGAN_USER',
      target: emailLower,
      nilaiLama: 'Aktif',
      nilaiBaru: 'Dihapus',
      userId: adminUser.uid,
      userName: adminUser.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateOperatorPresence(uid: string, lastLokasi?: string): Promise<void> {
  if (!db) return;
  try {
    const payload: Record<string, unknown> = {
      lastActive: Date.now(),
    };
    if (typeof lastLokasi === 'string') {
      payload.lastLokasi = lastLokasi;
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch {
    // Non-blocking heartbeat
  }
}

// --- SESI STOCK OPNAME ---

export async function createSession(params: {
  nama: string;
  gudang: string;
  tanggal: string;
  catatan: string;
  adminUser: AppUser;
}): Promise<string> {
  const firestore = requireDb();
  const id = `ses_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `sessions/${id}`;
  try {
    await setDoc(doc(firestore, 'sessions', id), {
      id,
      nama: params.nama.trim(),
      gudang: params.gudang.trim(),
      tanggal: params.tanggal,
      catatan: params.catatan.trim(),
      status: 'AKTIF',
      createdBy: params.adminUser.nama,
      createdAt: Date.now(),
    });
    await writeAuditLog({
      aksi: 'BUAT_SESI',
      target: params.nama.trim(),
      nilaiLama: '-',
      nilaiBaru: `Gudang: ${params.gudang.trim()} (${params.tanggal})`,
      userId: params.adminUser.uid,
      userName: params.adminUser.nama,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSessionStatus(
  session: StockSession,
  newStatus: 'AKTIF' | 'SELESAI',
  adminUser: AppUser,
): Promise<void> {
  const firestore = requireDb();
  const path = `sessions/${session.id}`;
  try {
    await updateDoc(doc(firestore, 'sessions', session.id), {
      status: newStatus,
    });
    await writeAuditLog({
      aksi: newStatus === 'SELESAI' ? 'TUTUP_SESI' : 'AKTIFKAN_SESI',
      target: session.nama,
      nilaiLama: session.status,
      nilaiBaru: newStatus,
      userId: adminUser.uid,
      userName: adminUser.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSession(session: StockSession, adminUser: AppUser): Promise<void> {
  const firestore = requireDb();
  const path = `sessions/${session.id}`;
  try {
    await deleteDoc(doc(firestore, 'sessions', session.id));
    await writeAuditLog({
      aksi: 'HAPUS_SESI',
      target: session.nama,
      nilaiLama: `${session.gudang} (${session.tanggal})`,
      nilaiBaru: 'Dihapus',
      userId: adminUser.uid,
      userName: adminUser.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- MASTER SKU & BARCODE INDEX ---

export async function saveMasterSku(params: {
  sku: string;
  barcodes: string[];
  nama: string;
  satuan: string;
  stokSistem: number;
  previousBarcodes?: string[];
  adminUser: AppUser;
  isEdit: boolean;
}): Promise<void> {
  const firestore = requireDb();
  const skuCode = params.sku.trim();
  const skuDocId = toSafeId(skuCode);
  const now = Date.now();
  const cleanBarcodes = Array.from(
    new Set(params.barcodes.map((b) => b.trim()).filter(Boolean)),
  );

  const batch = writeBatch(firestore);
  batch.set(doc(firestore, 'masterSku', skuDocId), {
    sku: skuCode,
    barcodes: cleanBarcodes,
    nama: params.nama.trim(),
    satuan: params.satuan.trim() || 'PCS',
    stokSistem: Number(params.stokSistem) || 0,
    updatedAt: now,
  });

  const prevSet = new Set((params.previousBarcodes ?? []).map((b) => b.trim()).filter(Boolean));
  const nextSet = new Set(cleanBarcodes);

  for (const oldBc of prevSet) {
    if (!nextSet.has(oldBc)) {
      batch.delete(doc(firestore, 'barcodeIndex', toSafeId(oldBc)));
    }
  }
  for (const bc of nextSet) {
    batch.set(doc(firestore, 'barcodeIndex', toSafeId(bc)), {
      barcode: bc,
      sku: skuCode,
      skuDocId,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
    await writeAuditLog({
      aksi: params.isEdit ? 'EDIT_MASTER_SKU' : 'TAMBAH_MASTER_SKU',
      target: skuCode,
      nilaiLama: params.isEdit ? `Barcodes: ${(params.previousBarcodes ?? []).join(', ')}` : '-',
      nilaiBaru: `${params.nama.trim()} | Stok: ${params.stokSistem} | BC: ${cleanBarcodes.join(', ')}`,
      userId: params.adminUser.uid,
      userName: params.adminUser.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `masterSku/${skuDocId}`);
  }
}

export async function deleteMasterSku(item: MasterSkuItem, adminUser: AppUser): Promise<void> {
  const firestore = requireDb();
  const batch = writeBatch(firestore);
  batch.delete(doc(firestore, 'masterSku', item.id));
  for (const bc of item.barcodes) {
    if (bc.trim()) {
      batch.delete(doc(firestore, 'barcodeIndex', toSafeId(bc)));
    }
  }
  try {
    await batch.commit();
    await writeAuditLog({
      aksi: 'HAPUS_MASTER_SKU',
      target: item.sku,
      nilaiLama: `${item.nama} (BC: ${item.barcodes.join(', ')})`,
      nilaiBaru: 'Dihapus',
      userId: adminUser.uid,
      userName: adminUser.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `masterSku/${item.id}`);
  }
}

export async function bulkImportMasterSku(
  items: Omit<MasterSkuItem, 'id'>[],
  adminUser: AppUser,
): Promise<void> {
  const firestore = requireDb();
  const now = Date.now();
  type PendingOp =
    | { type: 'sku'; id: string; data: Record<string, unknown> }
    | { type: 'bc'; id: string; data: Record<string, unknown> };

  const ops: PendingOp[] = [];
  for (const item of items) {
    const skuCode = item.sku.trim();
    const skuDocId = toSafeId(skuCode);
    const cleanBarcodes = Array.from(new Set(item.barcodes.map((b) => b.trim()).filter(Boolean)));
    ops.push({
      type: 'sku',
      id: skuDocId,
      data: {
        sku: skuCode,
        barcodes: cleanBarcodes,
        nama: item.nama.trim(),
        satuan: item.satuan.trim() || 'PCS',
        stokSistem: Number(item.stokSistem) || 0,
        updatedAt: now,
      },
    });
    for (const bc of cleanBarcodes) {
      ops.push({
        type: 'bc',
        id: toSafeId(bc),
        data: {
          barcode: bc,
          sku: skuCode,
          skuDocId,
          updatedAt: now,
        },
      });
    }
  }

  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(firestore);
      const slice = ops.slice(i, i + CHUNK_SIZE);
      for (const op of slice) {
        if (op.type === 'sku') {
          batch.set(doc(firestore, 'masterSku', op.id), op.data);
        } else {
          batch.set(doc(firestore, 'barcodeIndex', op.id), op.data);
        }
      }
      await batch.commit();
    }
    await writeAuditLog({
      aksi: 'IMPORT_MASTER_SKU',
      target: `${items.length} SKU`,
      nilaiLama: '-',
      nilaiBaru: `Berhasil mengimpor ${items.length} SKU ke Master Data`,
      userId: adminUser.uid,
      userName: adminUser.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'masterSku');
  }
}

// --- MASTER LOKASI ---

export async function saveMasterLokasi(
  params: { kode: string; nama: string },
  adminUser: AppUser,
  isEdit: boolean,
): Promise<void> {
  const firestore = requireDb();
  const kode = params.kode.trim();
  const docId = toSafeId(kode);
  try {
    await setDoc(doc(firestore, 'masterLokasi', docId), {
      kode,
      nama: params.nama.trim(),
      updatedAt: Date.now(),
    });
    await writeAuditLog({
      aksi: isEdit ? 'EDIT_MASTER_LOKASI' : 'TAMBAH_MASTER_LOKASI',
      target: kode,
      nilaiLama: isEdit ? kode : '-',
      nilaiBaru: `${kode} - ${params.nama.trim()}`,
      userId: adminUser.uid,
      userName: adminUser.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `masterLokasi/${docId}`);
  }
}

export async function deleteMasterLokasi(item: MasterLokasiItem, adminUser: AppUser): Promise<void> {
  const firestore = requireDb();
  try {
    await deleteDoc(doc(firestore, 'masterLokasi', item.id));
    await writeAuditLog({
      aksi: 'HAPUS_MASTER_LOKASI',
      target: item.kode,
      nilaiLama: `${item.kode} - ${item.nama}`,
      nilaiBaru: 'Dihapus',
      userId: adminUser.uid,
      userName: adminUser.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `masterLokasi/${item.id}`);
  }
}

export async function bulkImportMasterLokasi(
  items: { kode: string; nama: string }[],
  adminUser: AppUser,
): Promise<void> {
  const firestore = requireDb();
  const now = Date.now();
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const batch = writeBatch(firestore);
      const slice = items.slice(i, i + CHUNK_SIZE);
      for (const item of slice) {
        const kode = item.kode.trim();
        batch.set(doc(firestore, 'masterLokasi', toSafeId(kode)), {
          kode,
          nama: item.nama.trim(),
          updatedAt: now,
        });
      }
      await batch.commit();
    }
    await writeAuditLog({
      aksi: 'IMPORT_MASTER_LOKASI',
      target: `${items.length} Lokasi`,
      nilaiLama: '-',
      nilaiBaru: `Berhasil mengimpor ${items.length} Lokasi`,
      userId: adminUser.uid,
      userName: adminUser.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'masterLokasi');
  }
}

// --- OPERATOR LOOKUP, LINKING & TRANSACTIONS ---

export async function lookupSkuByBarcodeOrCode(
  rawInput: string,
  masterSkus: MasterSkuItem[],
): Promise<MasterSkuItem | null> {
  const code = rawInput.trim();
  if (!code) return null;
  const normalized = code.toLowerCase();

  // 1. Cek di cache lokal masterSku kolom barcodes terlebih dahulu (instan & bekerja saat offline)
  const byBarcodeLocal = masterSkus.find((item) =>
    item.barcodes.some((bc) => bc.trim().toLowerCase() === normalized),
  );
  if (byBarcodeLocal) return byBarcodeLocal;

  // 2. Jika online, cek koleksi barcodeIndex secara langsung
  if (db) {
    try {
      const idxSnap = await getDoc(doc(db, 'barcodeIndex', toSafeId(code)));
      if (idxSnap.exists()) {
        const data = idxSnap.data() as { skuDocId: string; sku: string };
        const matched = masterSkus.find((m) => m.id === data.skuDocId || m.sku === data.sku);
        if (matched) return matched;
        const skuSnap = await getDoc(doc(db, 'masterSku', data.skuDocId));
        if (skuSnap.exists()) {
          return { id: skuSnap.id, ...(skuSnap.data() as Omit<MasterSkuItem, 'id'>) };
        }
      }
    } catch {
      // Lanjut fallback jika offline
    }
  }

  // 3. Fallback cocokkan ke kolom SKU di masterSku
  const bySkuLocal = masterSkus.find((item) => item.sku.trim().toLowerCase() === normalized);
  if (bySkuLocal) return bySkuLocal;

  return null;
}

export async function linkBarcodeToExistingSku(params: {
  barcode: string;
  skuItem: MasterSkuItem;
  user: AppUser;
}): Promise<MasterSkuItem> {
  const firestore = requireDb();
  const cleanBarcode = params.barcode.trim();
  const now = Date.now();
  const updatedBarcodes = Array.from(new Set([...params.skuItem.barcodes, cleanBarcode]));

  const batch = writeBatch(firestore);
  batch.update(doc(firestore, 'masterSku', params.skuItem.id), {
    barcodes: updatedBarcodes,
    updatedAt: now,
  });
  batch.set(doc(firestore, 'barcodeIndex', toSafeId(cleanBarcode)), {
    barcode: cleanBarcode,
    sku: params.skuItem.sku,
    skuDocId: params.skuItem.id,
    updatedAt: now,
  });

  try {
    await batch.commit();
    await writeAuditLog({
      aksi: 'HUBUNGKAN_BARCODE',
      target: `${params.skuItem.sku} (${params.skuItem.nama})`,
      nilaiLama: params.skuItem.barcodes.join(', ') || '-',
      nilaiBaru: updatedBarcodes.join(', '),
      userId: params.user.uid,
      userName: params.user.nama,
    });
    return {
      ...params.skuItem,
      barcodes: updatedBarcodes,
      updatedAt: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `masterSku/${params.skuItem.id}`);
  }
}

export function buildCountDocId(sessionId: string, lokasi: string, sku: string): string {
  return `${sessionId}__${toSafeId(lokasi)}__${toSafeId(sku)}`.slice(0, 128);
}

export async function submitCountWithTransaction(params: {
  sessionId: string;
  lokasi: string;
  sku: string;
  barcodeScanned: string;
  namaProduk: string;
  satuan: string;
  qty: number;
  status: CountStatus;
  mode: 'create' | 'add' | 'replace';
  user: AppUser;
}): Promise<void> {
  const firestore = requireDb();
  const countId = buildCountDocId(params.sessionId, params.lokasi, params.sku);
  const countRef = doc(firestore, 'counts', countId);
  const now = Date.now();
  const path = `counts/${countId}`;

  const tryDirectOfflineWrite = async () => {
    if (params.mode === 'add') {
      await updateDoc(countRef, {
        qty: increment(params.qty),
        barcodeScanned: params.barcodeScanned,
        userId: params.user.uid,
        userName: params.user.nama,
        updatedAt: now,
      });
    } else {
      await setDoc(countRef, {
        id: countId,
        sessionId: params.sessionId,
        lokasi: params.lokasi.trim(),
        sku: params.sku.trim(),
        barcodeScanned: params.barcodeScanned.trim(),
        namaProduk: params.namaProduk.trim(),
        satuan: params.satuan.trim() || 'PCS',
        qty: params.qty,
        status: params.status,
        userId: params.user.uid,
        userName: params.user.nama,
        createdAt: now,
        updatedAt: now,
      });
    }
  };

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    try {
      await tryDirectOfflineWrite();
      return;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  try {
    await runTransaction(firestore, async (transaction) => {
      const snap = await transaction.get(countRef);
      if (snap.exists()) {
        const existingData = snap.data() as CountRecord;
        const nextQty = params.mode === 'add' ? existingData.qty + params.qty : params.qty;
        transaction.update(countRef, {
          qty: nextQty,
          barcodeScanned: params.barcodeScanned.trim(),
          userId: params.user.uid,
          userName: params.user.nama,
          updatedAt: now,
        });
      } else {
        transaction.set(countRef, {
          id: countId,
          sessionId: params.sessionId,
          lokasi: params.lokasi.trim(),
          sku: params.sku.trim(),
          barcodeScanned: params.barcodeScanned.trim(),
          namaProduk: params.namaProduk.trim(),
          satuan: params.satuan.trim() || 'PCS',
          qty: params.qty,
          status: params.status,
          userId: params.user.uid,
          userName: params.user.nama,
          createdAt: now,
          updatedAt: now,
        });
      }
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('network')) {
      try {
        await tryDirectOfflineWrite();
        return;
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.WRITE, path);
      }
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCountQty(params: {
  record: CountRecord;
  newQty: number;
  actor: AppUser;
  isAdminAction?: boolean;
}): Promise<void> {
  const firestore = requireDb();
  const path = `counts/${params.record.id}`;
  try {
    await updateDoc(doc(firestore, 'counts', params.record.id), {
      qty: params.newQty,
      updatedAt: Date.now(),
    });
    await writeAuditLog({
      aksi: params.isAdminAction ? 'ADMIN_EDIT_HITUNG' : 'OPERATOR_EDIT_HITUNG',
      target: `${params.record.lokasi} · ${params.record.sku}`,
      nilaiLama: `Qty: ${params.record.qty}`,
      nilaiBaru: `Qty: ${params.newQty}`,
      userId: params.actor.uid,
      userName: params.actor.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCountRecord(params: {
  record: CountRecord;
  actor: AppUser;
  isAdminAction?: boolean;
}): Promise<void> {
  const firestore = requireDb();
  const path = `counts/${params.record.id}`;
  try {
    await deleteDoc(doc(firestore, 'counts', params.record.id));
    await writeAuditLog({
      aksi: params.isAdminAction ? 'ADMIN_HAPUS_HITUNG' : 'OPERATOR_HAPUS_HITUNG',
      target: `${params.record.lokasi} · ${params.record.sku}`,
      nilaiLama: `Qty: ${params.record.qty} (${params.record.userName})`,
      nilaiBaru: 'Dihapus',
      userId: params.actor.uid,
      userName: params.actor.nama,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function checkCountDocExists(
  sessionId: string,
  lokasi: string,
  sku: string,
): Promise<CountRecord | null> {
  if (!db) return null;
  const countId = buildCountDocId(sessionId, lokasi, sku);
  try {
    const snap = await getDoc(doc(db, 'counts', countId));
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as Omit<CountRecord, 'id'>) };
    }
    return null;
  } catch {
    return null;
  }
}

export async function findActiveSessionsOnce(): Promise<StockSession[]> {
  if (!db) return [];
  const q = query(collection(db, 'sessions'), where('status', '==', 'AKTIF'), limit(50));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StockSession, 'id'>) }));
}
