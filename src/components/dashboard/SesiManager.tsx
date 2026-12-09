import React, { useState } from 'react';
import { Calendar, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import { AppUser, StockSession } from '../../types/stockOpname';
import {
  createSession,
  deleteSession,
  updateSessionStatus,
} from '../../services/firestoreService';
import { useToast } from '../../contexts/ToastContext';
import { formatDateISO } from '../../lib/utils';

interface SesiManagerProps {
  sessions: StockSession[];
  adminUser: AppUser;
}

export function SesiManager({ sessions, adminUser }: SesiManagerProps) {
  const { showToast } = useToast();
  const [nama, setNama] = useState('');
  const [gudang, setGudang] = useState('');
  const [tanggal, setTanggal] = useState(() => formatDateISO(Date.now()));
  const [catatan, setCatatan] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nama.trim() || !gudang.trim()) return;
    setSubmitting(true);
    try {
      await createSession({ nama, gudang, tanggal, catatan, adminUser });
      showToast(`Sesi "${nama.trim()}" berhasil dibuat.`, 'success');
      setNama('');
      setGudang('');
      setCatatan('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat sesi.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (session: StockSession) => {
    const next = session.status === 'AKTIF' ? 'SELESAI' : 'AKTIF';
    try {
      await updateSessionStatus(session, next, adminUser);
      showToast(
        next === 'SELESAI'
          ? `Sesi "${session.nama}" ditutup (Read-Only).`
          : `Sesi "${session.nama}" diaktifkan kembali.`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status sesi.', 'error');
    }
  };

  const handleDelete = async (session: StockSession) => {
    try {
      await deleteSession(session, adminUser);
      showToast(`Sesi "${session.nama}" dihapus.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus sesi.', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Form Buat Sesi Baru */}
      <form
        onSubmit={handleCreate}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 self-start"
      >
        <div>
          <h3 className="text-base font-bold text-slate-900">Buat Sesi Stock Opname</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Sesi baru otomatis berstatus AKTIF dan langsung muncul di aplikasi operator.
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Sesi</label>
          <input
            type="text"
            required
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            placeholder="Contoh: Opname Bulanan Desember"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Gudang / Area</label>
          <input
            type="text"
            required
            value={gudang}
            onChange={(e) => setGudang(e.target.value)}
            placeholder="Contoh: Gudang Utama Jakarta"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal</label>
          <div className="relative">
            <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="date"
              required
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Catatan (Opsional)
          </label>
          <textarea
            rows={3}
            value={catatan}
            onChange={(e) => setCatatan(e.target.value)}
            placeholder="Instruksi khusus untuk tim hitung..."
            className="w-full p-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-11 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          {submitting ? 'Membuat Sesi...' : 'Buat Sesi Aktif'}
        </button>
      </form>

      {/* Daftar Sesi */}
      <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            Daftar Sesi Stock Opname ({sessions.length})
          </h3>
        </div>

        <div className="divide-y divide-slate-100">
          {sessions.length === 0 ? (
            <p className="p-8 text-sm text-slate-500 text-center">
              Belum ada sesi Stock Opname. Buat sesi baru di panel sebelah kiri.
            </p>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <h4 className="text-sm font-bold text-slate-900">{s.nama}</h4>
                    <span
                      className={`text-xs font-bold ${
                        s.status === 'AKTIF' ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      · {s.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {s.gudang} · <span className="font-mono">{s.tanggal}</span> · Dibuat oleh{' '}
                    {s.createdBy}
                  </p>
                  {s.catatan && <p className="text-xs text-slate-500">{s.catatan}</p>}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(s)}
                    className={`h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border ${
                      s.status === 'AKTIF'
                        ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    {s.status === 'AKTIF' ? (
                      <>
                        <Lock className="w-3.5 h-3.5" /> Tutup Sesi
                      </>
                    ) : (
                      <>
                        <Unlock className="w-3.5 h-3.5" /> Aktifkan
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(s)}
                    className="h-9 px-2.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                    title="Hapus Sesi"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
