import React, { useState } from 'react';
import {
  Boxes,
  Lock,
  Mail,
  User,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { registerFirstAdmin } from '../services/firestoreService';
import { useToast } from '../contexts/ToastContext';

export function AuthScreen() {
  const { isBootstrapped, refreshBootstrap, login, loginWithGoogle, authError } = useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<'login' | 'bootstrap'>('login');
  const [nama, setNama] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const activeMode = !isBootstrapped && mode === 'login' ? 'bootstrap' : mode;

  const handleGoogleLogin = async () => {
    setErrorText(null);
    setGoogleLoading(true);
    try {
      await loginWithGoogle();
      showToast('Berhasil masuk dengan akun Google!', 'success');
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('auth/popup-closed-by-user')) {
        setErrorText('Jendela login Google ditutup sebelum selesai.');
      } else {
        setErrorText(raw);
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText(null);
    setLoading(true);
    try {
      if (activeMode === 'bootstrap') {
        if (!nama.trim()) {
          throw new Error('Nama lengkap Admin wajib diisi.');
        }
        if (password.length < 6) {
          throw new Error('Password minimal 6 karakter.');
        }
        await registerFirstAdmin({ nama, email, password });
        await refreshBootstrap();
        showToast('Akun Admin pertama berhasil dibuat!', 'success');
      } else {
        await login(email, password);
        showToast('Berhasil masuk ke sistem Stock Opname', 'success');
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('auth/operation-not-allowed')) {
        setErrorText(
          'Login Email/Password belum diaktifkan di Firebase Console. Gunakan tombol "Masuk dengan Google" di atas untuk langsung masuk sebagai Admin.',
        );
      } else if (
        raw.includes('auth/invalid-credential') ||
        raw.includes('auth/wrong-password') ||
        raw.includes('auth/user-not-found')
      ) {
        setErrorText('Email atau password tidak sesuai.');
      } else if (raw.includes('auth/email-already-in-use')) {
        setErrorText('Email ini sudah terdaftar. Silakan gunakan tab Masuk.');
      } else if (raw.includes('auth/too-many-requests')) {
        setErrorText('Terlalu banyak percobaan gagal. Coba lagi beberapa saat.');
      } else {
        setErrorText(raw);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Panel Branding Sisi Kiri (Desktop) */}
      <div className="lg:w-5/12 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 p-6 md:p-10 lg:p-12 flex flex-col justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
            <Boxes className="w-6 h-6" />
          </div>
          <span className="text-xl font-bold tracking-tight text-slate-900">
            StockOpname Pro
          </span>
        </div>

        <div className="my-8 lg:my-0 space-y-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
            Sistem Inventori Gudang Realtime
          </p>
          <h1 className="text-2xl md:text-4xl font-bold text-slate-900 leading-tight max-w-md [text-wrap:balance]">
            Hitung stok lebih cepat di lorong gudang, pantau langsung di dashboard.
          </h1>
          <p className="text-sm md:text-base text-slate-600 max-w-md leading-relaxed">
            Dilengkapi pemindai kamera belakang, dukungan scanner fisik USB/Bluetooth,
            penyimpanan offline otomatis, dan export laporan Excel 6 sheet.
          </p>

          <div className="grid grid-cols-2 gap-3 pt-2 max-w-md">
            <div className="p-4 rounded-xl bg-sky-50/70 border border-sky-100">
              <p className="text-xs font-semibold text-sky-800">Aplikasi Operator</p>
              <p className="text-xs text-slate-600 mt-1">
                Alur 3 langkah satu tangan · Mode Scan Cepat · Offline Sync
              </p>
            </div>
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-100">
              <p className="text-xs font-semibold text-emerald-800">Dashboard Admin</p>
              <p className="text-xs text-slate-600 mt-1">
                Live Feed · Analisis Selisih · Cetak Label Rak A4
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-500 hidden lg:block">
          Akses otomatis diarahkan sesuai peran akun Anda (Admin atau Petugas).
        </p>
      </div>

      {/* Panel Masuk */}
      <div className="flex-1 flex items-center justify-center p-5 md:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 md:p-8 space-y-5">
          {!isBootstrapped && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-900 leading-relaxed">
                <p className="font-semibold">Siap Digunakan — Buat Admin Pertama</p>
                <p className="mt-0.5">
                  Klik tombol <strong>Masuk dengan Google</strong> di bawah untuk langsung
                  menjadi Admin pertama secara instan.
                </p>
              </div>
            </div>
          )}

          {/* Tombol Masuk Google 1-Klik */}
          <button
            type="button"
            disabled={googleLoading || loading}
            onClick={handleGoogleLogin}
            className="w-full min-h-[52px] px-5 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm flex items-center justify-center gap-3 shadow-sm transition-colors disabled:opacity-60"
          >
            <svg className="w-5 h-5 bg-white rounded-full p-0.5 shrink-0" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            {googleLoading
              ? 'Menghubungkan Akun Google...'
              : !isBootstrapped
                ? 'Masuk dengan Google (Jadi Admin Pertama)'
                : 'Masuk dengan Google'}
          </button>

          <div className="relative flex items-center">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink mx-3 text-xs font-medium text-slate-400">
              atau login Email & Password
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          {(errorText || authError) && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-sm text-red-800">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <span>{errorText || authError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {activeMode === 'bootstrap' && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Nama Lengkap Admin
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={nama}
                    onChange={(e) => setNama(e.target.value)}
                    placeholder="Contoh: Budi Santoso"
                    className="w-full min-h-[48px] pl-10 pr-4 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Alamat Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@perusahaan.com"
                  className="w-full min-h-[48px] pl-10 pr-4 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={activeMode === 'bootstrap' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full min-h-[48px] pl-10 pr-12 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500 hover:text-slate-700"
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl font-semibold text-sm text-white bg-emerald-600 hover:bg-emerald-700 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              {loading
                ? 'Memproses...'
                : activeMode === 'bootstrap'
                  ? 'Daftar Admin via Email & Masuk'
                  : 'Masuk dengan Email'}
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          {!isBootstrapped && (
            <div className="pt-2 border-t border-slate-100 text-center">
              <button
                type="button"
                onClick={() => setMode(activeMode === 'bootstrap' ? 'login' : 'bootstrap')}
                className="text-xs font-medium text-sky-700 hover:underline"
              >
                {activeMode === 'bootstrap'
                  ? 'Sudah memiliki akun? Masuk di sini'
                  : 'Belum ada Admin? Daftar Admin Pertama'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
