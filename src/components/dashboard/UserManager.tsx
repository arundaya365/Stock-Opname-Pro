import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  KeyRound,
  Mail,
  Plus,
  Shield,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { AppUser, UserInvite, UserRole } from '../../types/stockOpname';
import {
  createManagedUser,
  createUserInvite,
  deleteUserInvite,
  sendResetPassword,
  updateManagedUser,
} from '../../services/firestoreService';
import { useToast } from '../../contexts/ToastContext';

interface UserManagerProps {
  users: AppUser[];
  userInvites: UserInvite[];
  adminUser: AppUser;
}

const MAX_ACTIVE_USERS = 10;

export function UserManager({ users, userInvites, adminUser }: UserManagerProps) {
  const { showToast } = useToast();

  const existingEmails = useMemo(
    () => new Set(users.map((u) => u.email.toLowerCase())),
    [users],
  );

  // Undangan yang belum pernah login
  const pendingInvites = useMemo(
    () => userInvites.filter((inv) => !existingEmails.has(inv.email.toLowerCase())),
    [userInvites, existingEmails],
  );

  const activeUsersCount = useMemo(
    () => users.filter((u) => u.aktif).length + pendingInvites.filter((i) => i.aktif).length,
    [users, pendingInvites],
  );
  const limitReached = activeUsersCount >= MAX_ACTIVE_USERS;

  const [addOpen, setAddOpen] = useState(false);
  const [authMethod, setAuthMethod] = useState<'google' | 'password'>('google');
  const [nama, setNama] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('PETUGAS');
  const [submitting, setSubmitting] = useState(false);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (limitReached) return;
    setSubmitting(true);
    try {
      if (authMethod === 'google') {
        await createUserInvite({
          nama,
          email,
          role,
          adminUser,
          currentActiveCount: activeUsersCount,
        });
        showToast(
          `Undangan Google untuk ${email.trim()} dibuat. Petugas dapat langsung klik "Masuk dengan Google".`,
          'success',
        );
      } else {
        if (password.length < 6) {
          showToast('Password minimal 6 karakter.', 'warning');
          setSubmitting(false);
          return;
        }
        await createManagedUser({
          nama,
          email,
          password,
          role,
          adminUser,
          currentActiveCount: activeUsersCount,
        });
        showToast(`Akun ${nama.trim()} berhasil ditambahkan.`, 'success');
      }
      setAddOpen(false);
      setNama('');
      setEmail('');
      setPassword('');
      setRole('PETUGAS');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('auth/operation-not-allowed')) {
        showToast(
          'Login Email/Password belum diaktifkan di Firebase Console. Pilih metode "Login Google (Praktis)" atau aktifkan Email/Password di Firebase Console.',
          'error',
        );
      } else if (msg.includes('auth/email-already-in-use')) {
        showToast('Email tersebut sudah terdaftar di Firebase Auth.', 'error');
      } else {
        showToast(msg, 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAktif = async (target: AppUser) => {
    if (target.uid === adminUser.uid && target.aktif) {
      showToast('Anda tidak dapat menonaktifkan akun Anda sendiri.', 'warning');
      return;
    }
    try {
      await updateManagedUser({
        targetUser: target,
        updates: {
          nama: target.nama,
          role: target.role,
          aktif: !target.aktif,
        },
        adminUser,
        currentActiveCount: activeUsersCount,
      });
      showToast(
        !target.aktif
          ? `${target.nama} diaktifkan kembali.`
          : `${target.nama} dinonaktifkan.`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status user.', 'error');
    }
  };

  const handleChangeRole = async (target: AppUser, nextRole: UserRole) => {
    if (target.uid === adminUser.uid && nextRole !== 'ADMIN') {
      showToast('Anda tidak dapat menurunkan peran akun Anda sendiri.', 'warning');
      return;
    }
    try {
      await updateManagedUser({
        targetUser: target,
        updates: {
          nama: target.nama,
          role: nextRole,
          aktif: target.aktif,
        },
        adminUser,
        currentActiveCount: activeUsersCount,
      });
      showToast(`Peran ${target.nama} diubah ke ${nextRole}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah peran.', 'error');
    }
  };

  const handleResetPassword = async (target: AppUser) => {
    try {
      await sendResetPassword(target, adminUser);
      showToast(`Link reset password dikirim ke ${target.email}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengirim email reset.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Kuota & Tombol Tambah User */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Manajemen User Multi-Akun
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Kuota user aktif saat ini:{' '}
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {activeUsersCount} / {MAX_ACTIVE_USERS}
            </span>{' '}
            user aktif
          </p>
        </div>

        <button
          type="button"
          disabled={limitReached}
          onClick={() => setAddOpen(true)}
          className="h-10 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Plus className="w-4 h-4" />
          Tambah User
        </button>
      </div>

      {limitReached && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 flex items-center gap-3 text-sm text-amber-950">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
          <span>
            Batas maksimal <strong>10 user aktif</strong> telah tercapai. Nonaktifkan salah
            satu user yang tidak digunakan untuk menambah akun baru.
          </span>
        </div>
      )}

      {/* Tabel User */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Nama</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Peran (Role)</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Lokasi Terakhir</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-50/80">
                  <td className="py-3 px-4 font-semibold text-slate-900">
                    {u.nama}
                    {u.uid === adminUser.uid && (
                      <span className="ml-2 text-xs font-normal text-sky-700">(Anda)</span>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600">{u.email}</td>
                  <td className="py-3 px-4">
                    <select
                      value={u.role}
                      disabled={u.uid === adminUser.uid}
                      onChange={(e) => handleChangeRole(u, e.target.value as UserRole)}
                      className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 disabled:bg-slate-100"
                    >
                      <option value="PETUGAS">PETUGAS</option>
                      <option value="ADMIN">ADMIN</option>
                    </select>
                  </td>
                  <td className="py-3 px-4 text-xs font-bold">
                    <span className={u.aktif ? 'text-emerald-700' : 'text-red-600'}>
                      {u.aktif ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600">
                    {u.lastLokasi || '-'}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleResetPassword(u)}
                        className="h-8 px-3 rounded-lg border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1"
                        title="Kirim Email Reset Password"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Reset Password
                      </button>

                      <button
                        type="button"
                        disabled={u.uid === adminUser.uid}
                        onClick={() => handleToggleAktif(u)}
                        className={`h-8 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 ${
                          u.aktif
                            ? 'border-red-200 text-red-700 hover:bg-red-50'
                            : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {u.aktif ? (
                          <>
                            <UserX className="w-3.5 h-3.5" /> Nonaktifkan
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3.5 h-3.5" /> Aktifkan
                          </>
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Belum ada data pengguna.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Daftar Undangan Google Menunggu Login */}
      {pendingInvites.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h4 className="text-sm font-bold text-slate-900">
              Undangan Login Google (Menunggu Login Pertama)
            </h4>
          </div>
          <div className="divide-y divide-slate-100">
            {pendingInvites.map((inv) => (
              <div
                key={inv.email}
                className="px-5 py-3 flex items-center justify-between gap-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{inv.nama}</p>
                  <p className="text-xs font-mono text-slate-500">
                    {inv.email} · {inv.role}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteUserInvite(inv.email, adminUser);
                    showToast(`Undangan ${inv.email} dibatalkan.`, 'success');
                  }}
                  className="h-8 px-3 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Batalkan
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal Tambah User */}
      {addOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-sky-600" />
                <h3 className="text-base font-bold text-slate-900">Tambah Akun Baru</h3>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setAuthMethod('google')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                  authMethod === 'google'
                    ? 'bg-white text-sky-700 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Login Google (Praktis)
              </button>
              <button
                type="button"
                onClick={() => setAuthMethod('password')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
                  authMethod === 'password'
                    ? 'bg-white text-sky-700 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Email & Password
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Contoh: Andi Wijaya"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {authMethod === 'google' ? 'Email Akun Google Petugas' : 'Email'}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="petugas@gmail.com"
                    className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              {authMethod === 'password' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password Awal (min. 6 karakter)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Peran</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-medium"
                >
                  <option value="PETUGAS">PETUGAS (Aplikasi Operator HP)</option>
                  <option value="ADMIN">ADMIN (Dashboard + Operator)</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {submitting
                    ? 'Menyimpan...'
                    : authMethod === 'google'
                      ? 'Simpan Undangan'
                      : 'Buat Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
