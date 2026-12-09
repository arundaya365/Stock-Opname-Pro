export type UserRole = 'ADMIN' | 'PETUGAS';

export type SessionStatus = 'AKTIF' | 'SELESAI';

export type CountStatus = 'Terdaftar' | 'Tidak Terdaftar';

export type AppViewMode = 'OPERATOR' | 'DASHBOARD';

export type DashboardTab =
  | 'dashboard'
  | 'data-hitung'
  | 'selisih'
  | 'sesi'
  | 'master-sku'
  | 'master-lokasi'
  | 'user'
  | 'audit-log';

export type OperatorTab = 'input' | 'riwayat' | 'profil';

export interface AppUser {
  uid: string;
  nama: string;
  email: string;
  role: UserRole;
  aktif: boolean;
  lastActive: number;
  lastLokasi: string;
  createdAt: number;
}

export interface UserInvite {
  email: string;
  nama: string;
  role: UserRole;
  aktif: boolean;
  createdBy: string;
  createdAt: number;
}

export interface StockSession {
  id: string;
  nama: string;
  gudang: string;
  tanggal: string; // YYYY-MM-DD
  catatan: string;
  status: SessionStatus;
  createdBy: string;
  createdAt: number;
}

export interface MasterSkuItem {
  id: string; // Safe Firestore Doc ID
  sku: string;
  barcodes: string[];
  nama: string;
  satuan: string;
  stokSistem: number;
  updatedAt?: number;
}

export interface BarcodeIndexItem {
  barcode: string;
  sku: string;
  skuDocId: string;
  updatedAt: number;
}

export interface MasterLokasiItem {
  id: string; // Safe Firestore Doc ID
  kode: string;
  nama: string;
  updatedAt?: number;
}

export interface CountRecord {
  id: string; // `${sessionId}__${safeLokasi}__${safeSku}`
  sessionId: string;
  lokasi: string;
  sku: string;
  barcodeScanned: string;
  namaProduk: string;
  satuan: string;
  qty: number;
  status: CountStatus;
  userId: string;
  userName: string;
  createdAt: number;
  updatedAt: number;
  hasPendingWrites?: boolean;
}

export interface AuditLogEntry {
  id: string;
  aksi: string;
  target: string;
  nilaiLama: string;
  nilaiBaru: string;
  userId: string;
  userName: string;
  waktu: number;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
}
