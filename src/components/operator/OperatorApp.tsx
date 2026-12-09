import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  MapPin,
  Barcode,
  Check,
  Minus,
  Plus,
  RotateCcw,
  Zap,
  History,
  User as UserIcon,
  ScanLine,
  Wifi,
  WifiOff,
  LayoutDashboard,
  LogOut,
  Pencil,
  Trash2,
  AlertTriangle,
  Delete,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  CountRecord,
  CountStatus,
  MasterLokasiItem,
  MasterSkuItem,
  OperatorTab,
  StockSession,
} from '../../types/stockOpname';
import {
  buildCountDocId,
  checkCountDocExists,
  deleteCountRecord,
  linkBarcodeToExistingSku,
  lookupSkuByBarcodeOrCode,
  submitCountWithTransaction,
  updateCountQty,
  updateOperatorPresence,
} from '../../services/firestoreService';
import { formatTimeID, playBeep, triggerVibrate } from '../../lib/utils';
import { BarcodeScannerModal } from '../BarcodeScannerModal';
import { UnknownBarcodeModal } from './UnknownBarcodeModal';
import { DuplicateCountModal } from './DuplicateCountModal';

interface OperatorAppProps {
  sessions: StockSession[];
  masterSkus: MasterSkuItem[];
  masterLokasi: MasterLokasiItem[];
  counts: CountRecord[];
}

interface SelectedProduct {
  sku: string;
  namaProduk: string;
  satuan: string;
  barcodeScanned: string;
  status: CountStatus;
}

export function OperatorApp({
  sessions,
  masterSkus,
  masterLokasi,
  counts,
}: OperatorAppProps) {
  const { appUser, isOnline, setViewMode, logout } = useAuth();
  const { showToast } = useToast();

  const activeSessions = useMemo(
    () => sessions.filter((s) => s.status === 'AKTIF'),
    [sessions],
  );

  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<OperatorTab>('input');
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Lokasi
  const [lokasiInput, setLokasiInput] = useState('');
  const [activeLokasi, setActiveLokasi] = useState('');
  const [unregisteredLokasiWarn, setUnregisteredLokasiWarn] = useState<string | null>(null);

  // Step 2: SKU / Barcode
  const [skuInput, setSkuInput] = useState('');
  const [fastScanMode, setFastScanMode] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<SelectedProduct | null>(null);
  const [unknownCode, setUnknownCode] = useState<string | null>(null);

  // Step 3: Qty
  const [qtyStr, setQtyStr] = useState('1');
  const [submitting, setSubmitting] = useState(false);

  // Camera Scanner
  const [scannerTarget, setScannerTarget] = useState<'lokasi' | 'sku' | null>(null);

  // Duplicate prompt
  const [duplicateTarget, setDuplicateTarget] = useState<{
    existing: CountRecord;
    pendingQty: number;
    product: SelectedProduct;
  } | null>(null);

  // Edit inline for History
  const [editingRecord, setEditingRecord] = useState<CountRecord | null>(null);
  const [editQtyStr, setEditQtyStr] = useState('');

  // Riwayat tab search
  const [historySearch, setHistorySearch] = useState('');

  const lokasiInputRef = useRef<HTMLInputElement | null>(null);
  const skuInputRef = useRef<HTMLInputElement | null>(null);

  // Pilih sesi aktif pertama otomatis
  useEffect(() => {
    if (activeSessions.length === 0) {
      setSelectedSessionId('');
      return;
    }
    const stillValid = activeSessions.some((s) => s.id === selectedSessionId);
    if (!stillValid) {
      setSelectedSessionId(activeSessions[0].id);
    }
  }, [activeSessions, selectedSessionId]);

  const currentSession = useMemo(
    () => activeSessions.find((s) => s.id === selectedSessionId) ?? null,
    [activeSessions, selectedSessionId],
  );

  // Auto-focus input untuk handheld scanner fisik (keyboard wedge)
  useEffect(() => {
    if (activeTab !== 'input' || scannerTarget || unknownCode || duplicateTarget) return;
    const timer = window.setTimeout(() => {
      if (step === 1) lokasiInputRef.current?.focus();
      if (step === 2) skuInputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [activeTab, step, scannerTarget, unknownCode, duplicateTarget]);

  const lokasiSuggestions = useMemo(() => {
    const q = lokasiInput.trim().toLowerCase();
    if (!q) return [];
    return masterLokasi
      .filter((l) => l.kode.toLowerCase().includes(q) || l.nama.toLowerCase().includes(q))
      .slice(0, 5);
  }, [lokasiInput, masterLokasi]);

  const sessionCounts = useMemo(
    () => counts.filter((c) => c.sessionId === selectedSessionId),
    [counts, selectedSessionId],
  );

  // 10 input terakhir user di lokasi aktif
  const recentAtLocation = useMemo(() => {
    if (!appUser || !activeLokasi) return [];
    return sessionCounts
      .filter(
        (c) =>
          c.userId === appUser.uid &&
          c.lokasi.toLowerCase() === activeLokasi.toLowerCase(),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 10);
  }, [sessionCounts, appUser, activeLokasi]);

  // Semua riwayat milik user pada sesi aktif
  const mySessionHistory = useMemo(() => {
    if (!appUser) return [];
    const q = historySearch.trim().toLowerCase();
    return sessionCounts
      .filter((c) => c.userId === appUser.uid)
      .filter((c) => {
        if (!q) return true;
        return (
          c.sku.toLowerCase().includes(q) ||
          c.namaProduk.toLowerCase().includes(q) ||
          c.lokasi.toLowerCase().includes(q) ||
          c.barcodeScanned.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [sessionCounts, appUser, historySearch]);

  const pendingSyncCount = useMemo(
    () => sessionCounts.filter((c) => c.hasPendingWrites).length,
    [sessionCounts],
  );

  if (!appUser) return null;

  // --- HANDLER LANGKAH 1: LOKASI ---
  const commitLokasi = (kodeRaw: string, bypassMasterWarning = false) => {
    const kode = kodeRaw.trim().toUpperCase();
    if (!kode) {
      showToast('Masukkan atau scan kode lokasi terlebih dahulu.', 'warning');
      return;
    }

    if (!bypassMasterWarning && masterLokasi.length > 0) {
      const found = masterLokasi.some((l) => l.kode.toLowerCase() === kode.toLowerCase());
      if (!found) {
        setUnregisteredLokasiWarn(kode);
        return;
      }
    }

    setUnregisteredLokasiWarn(null);
    setActiveLokasi(kode);
    setLokasiInput(kode);
    setStep(2);
    void updateOperatorPresence(appUser.uid, kode);
  };

  // --- HANDLER LANGKAH 2: SKU / BARCODE ---
  const proceedWithProduct = async (product: SelectedProduct) => {
    if (!currentSession) return;
    if (fastScanMode) {
      // Mode Scan Cepat: langsung +1 secara atomik tanpa berhenti di Langkah 3
      setSubmitting(true);
      try {
        await submitCountWithTransaction({
          sessionId: currentSession.id,
          lokasi: activeLokasi,
          sku: product.sku,
          barcodeScanned: product.barcodeScanned,
          namaProduk: product.namaProduk,
          satuan: product.satuan,
          qty: 1,
          status: product.status,
          mode: 'add',
          user: appUser,
        });
        playBeep('success');
        triggerVibrate(80);
        setSelectedProduct(product);
        setSkuInput('');
        showToast(`+1 ${product.namaProduk} (${product.sku})`, 'success');
      } catch (err) {
        playBeep('error');
        showToast(
          err instanceof Error ? err.message : 'Gagal menyimpan scan cepat.',
          'error',
        );
      } finally {
        setSubmitting(false);
        skuInputRef.current?.focus();
      }
      return;
    }

    setSelectedProduct(product);
    setQtyStr('1');
    setSkuInput('');
    setStep(3);
  };

  const handleLookupSkuOrBarcode = async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) {
      showToast('Scan atau ketik SKU / Barcode produk.', 'warning');
      return;
    }

    // Jika sedang di Langkah 3 dan Mode Scan Cepat aktif & scan barcode yang sama -> +1 qty di layar
    if (step === 3 && fastScanMode && selectedProduct) {
      const sameSku =
        selectedProduct.sku.toLowerCase() === code.toLowerCase() ||
        selectedProduct.barcodeScanned.toLowerCase() === code.toLowerCase();
      if (sameSku) {
        const currentQty = Math.max(0, Number(qtyStr) || 0);
        setQtyStr(String(currentQty + 1));
        playBeep('success');
        triggerVibrate(60);
        return;
      }
    }

    const found = await lookupSkuByBarcodeOrCode(code, masterSkus);
    if (found) {
      await proceedWithProduct({
        sku: found.sku,
        namaProduk: found.nama,
        satuan: found.satuan,
        barcodeScanned: code,
        status: 'Terdaftar',
      });
    } else {
      playBeep('error');
      setUnknownCode(code);
    }
  };

  // --- HANDLER LANGKAH 3: SIMPAN QTY ---
  const handleSaveCount = async () => {
    if (!currentSession || !selectedProduct || !activeLokasi) return;
    const parsedQty = Number(qtyStr);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      showToast('Qty harus lebih dari 0.', 'warning');
      return;
    }

    // Cek duplikat kombinasi Lokasi + SKU pada sesi aktif
    const countId = buildCountDocId(currentSession.id, activeLokasi, selectedProduct.sku);
    let existing = sessionCounts.find((c) => c.id === countId) ?? null;
    if (!existing && navigator.onLine) {
      existing = await checkCountDocExists(currentSession.id, activeLokasi, selectedProduct.sku);
    }

    if (existing) {
      setDuplicateTarget({
        existing,
        pendingQty: parsedQty,
        product: selectedProduct,
      });
      return;
    }

    await executeSave('create', parsedQty, selectedProduct);
  };

  const executeSave = async (
    mode: 'create' | 'add' | 'replace',
    qty: number,
    product: SelectedProduct,
  ) => {
    if (!currentSession) return;
    setSubmitting(true);
    try {
      await submitCountWithTransaction({
        sessionId: currentSession.id,
        lokasi: activeLokasi,
        sku: product.sku,
        barcodeScanned: product.barcodeScanned,
        namaProduk: product.namaProduk,
        satuan: product.satuan,
        qty,
        status: product.status,
        mode,
        user: appUser,
      });
      playBeep('success');
      triggerVibrate(100);
      showToast('Tersimpan', 'success');
      setDuplicateTarget(null);
      setSelectedProduct(null);
      setQtyStr('1');
      setStep(2); // Otomatis kembali ke Langkah 2 dengan Lokasi yang sama tetap aktif
    } catch (err) {
      playBeep('error');
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan data.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const appendKeypadDigit = (digit: string) => {
    setQtyStr((prev) => {
      if (prev === '0' || prev === '') return digit;
      if (prev.length >= 6) return prev;
      return prev + digit;
    });
  };

  const backspaceKeypad = () => {
    setQtyStr((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)));
  };

  const adjustQty = (delta: number) => {
    const next = Math.max(0, (Number(qtyStr) || 0) + delta);
    setQtyStr(String(next));
  };

  const handleSaveHistoryEdit = async () => {
    if (!editingRecord) return;
    const nextQty = Number(editQtyStr);
    if (!Number.isFinite(nextQty) || nextQty < 0) {
      showToast('Qty tidak valid.', 'warning');
      return;
    }
    try {
      await updateCountQty({ record: editingRecord, newQty: nextQty, actor: appUser });
      showToast('Qty berhasil diperbarui', 'success');
      setEditingRecord(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah qty.', 'error');
    }
  };

  const handleDeleteHistory = async (rec: CountRecord) => {
    try {
      await deleteCountRecord({ record: rec, actor: appUser });
      showToast('Input berhasil dihapus', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus data.', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col pb-16">
      {/* STICKY TOP HEADER (Compact 56px) */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-slate-500 leading-none">
              {currentSession ? currentSession.nama : 'Tidak Ada Sesi Aktif'}
            </p>
            <p className="text-sm font-bold text-slate-900 font-mono truncate mt-0.5">
              {activeLokasi ? `Lokasi: ${activeLokasi}` : 'Pilih Lokasi'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Indikator Online / Offline */}
          <div
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${
              isOnline
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-900 border-amber-300'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span className="whitespace-nowrap">
              {isOnline
                ? pendingSyncCount > 0
                  ? `Sync (${pendingSyncCount})`
                  : 'Online'
                : 'Offline'}
            </span>
          </div>

          {appUser.role === 'ADMIN' && (
            <button
              type="button"
              onClick={() => setViewMode('DASHBOARD')}
              className="min-h-[40px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Dashboard</span>
            </button>
          )}
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="flex-1 w-full max-w-2xl mx-auto p-4 space-y-4">
        {!isOnline && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              Koneksi terputus. Input tetap tersimpan aman di perangkat dan akan sync otomatis saat online.
            </span>
          </div>
        )}

        {/* TAB INPUT */}
        {activeTab === 'input' && (
          <>
            {activeSessions.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <h2 className="text-base font-bold text-slate-900">
                  Belum Ada Sesi Stock Opname Aktif
                </h2>
                <p className="text-sm text-slate-600">
                  Hubungi Admin untuk membuat atau mengaktifkan sesi Stock Opname sebelum mulai menghitung.
                </p>
                {appUser.role === 'ADMIN' && (
                  <button
                    type="button"
                    onClick={() => setViewMode('DASHBOARD')}
                    className="min-h-[48px] px-5 rounded-xl bg-sky-600 text-white font-semibold text-sm"
                  >
                    Buka Dashboard untuk Buat Sesi
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Pemilih Sesi jika lebih dari 1 */}
                {activeSessions.length > 1 && (
                  <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-3">
                    <label
                      htmlFor="op-session-select"
                      className="text-xs font-semibold text-slate-600 whitespace-nowrap"
                    >
                      Sesi Aktif:
                    </label>
                    <select
                      id="op-session-select"
                      value={selectedSessionId}
                      onChange={(e) => {
                        setSelectedSessionId(e.target.value);
                        setStep(1);
                        setActiveLokasi('');
                        setSelectedProduct(null);
                      }}
                      className="flex-1 min-h-[44px] px-3 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-900"
                    >
                      {activeSessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nama} ({s.gudang})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Indikator 3 Langkah */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { num: 1, label: '1. Lokasi' },
                    { num: 2, label: '2. SKU / Scan' },
                    { num: 3, label: '3. Qty' },
                  ].map((item) => {
                    const isCurrent = step === item.num;
                    const isDone = step > item.num;
                    return (
                      <div
                        key={item.num}
                        className={`py-2 px-3 rounded-xl text-center text-xs font-bold border transition-colors ${
                          isCurrent
                            ? 'bg-sky-600 text-white border-sky-600'
                            : isDone
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-white text-slate-500 border-slate-200'
                        }`}
                      >
                        {item.label}
                      </div>
                    );
                  })}
                </div>

                {/* LANGKAH 1 – LOKASI */}
                {step === 1 && (
                  <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">
                        Langkah 1: Pilih Lokasi Rak
                      </h2>
                      <p className="text-sm text-slate-500 mt-0.5">
                        Scan barcode/QR rak atau ketik kode lokasi secara manual.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setScannerTarget('lokasi')}
                      className="w-full min-h-[56px] rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-[0.99] text-white font-bold text-base flex items-center justify-center gap-2.5 transition-all shadow-sm"
                    >
                      <Camera className="w-5 h-5" />
                      Scan Lokasi (Kamera)
                    </button>

                    <div className="relative flex items-center py-1">
                      <div className="flex-grow border-t border-slate-200" />
                      <span className="shrink mx-3 text-xs font-medium text-slate-400">
                        atau ketik manual
                      </span>
                      <div className="flex-grow border-t border-slate-200" />
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitLokasi(lokasiInput);
                      }}
                      className="space-y-3"
                    >
                      <input
                        ref={lokasiInputRef}
                        type="text"
                        value={lokasiInput}
                        onChange={(e) => {
                          setLokasiInput(e.target.value);
                          setUnregisteredLokasiWarn(null);
                        }}
                        placeholder="Ketik kode lokasi (misal: A-01-01)..."
                        className="w-full min-h-[52px] px-4 rounded-xl border-2 border-slate-300 bg-white text-slate-900 font-mono text-base font-semibold uppercase focus:outline-none focus:border-sky-600"
                      />

                      {lokasiSuggestions.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {lokasiSuggestions.map((loc) => (
                            <button
                              key={loc.id}
                              type="button"
                              onClick={() => commitLokasi(loc.kode, true)}
                              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-xs font-semibold text-slate-800 font-mono"
                            >
                              {loc.kode} · {loc.nama}
                            </button>
                          ))}
                        </div>
                      )}

                      {unregisteredLokasiWarn && (
                        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-3">
                          <p className="text-sm font-semibold text-amber-950">
                            Kode lokasi <span className="font-mono">{unregisteredLokasiWarn}</span>{' '}
                            tidak terdaftar di Master Lokasi. Tetap lanjutkan?
                          </p>
                          <div className="grid grid-cols-2 gap-2.5">
                            <button
                              type="button"
                              onClick={() => setUnregisteredLokasiWarn(null)}
                              className="min-h-[48px] rounded-xl border border-amber-300 bg-white text-amber-950 font-semibold text-sm"
                            >
                              Ubah Kode
                            </button>
                            <button
                              type="button"
                              onClick={() => commitLokasi(unregisteredLokasiWarn, true)}
                              className="min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm"
                            >
                              Tetap Lanjut
                            </button>
                          </div>
                        </div>
                      )}

                      <button
                        type="submit"
                        className="w-full min-h-[52px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base transition-colors"
                      >
                        Lanjut ke Scan SKU
                      </button>
                    </form>
                  </section>
                )}

                {/* LANGKAH 2 – SKU / BARCODE */}
                {step === 2 && (
                  <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">
                          Langkah 2: Scan SKU / Barcode
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Input otomatis fokus untuk scanner USB/Bluetooth (Enter).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setStep(1);
                          setSelectedProduct(null);
                        }}
                        className="min-h-[48px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Ganti Lokasi
                      </button>
                    </div>

                    {/* Toggle Mode Scan Cepat */}
                    <button
                      type="button"
                      onClick={() => setFastScanMode((prev) => !prev)}
                      className={`w-full min-h-[52px] px-4 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                        fastScanMode
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 text-left">
                        <Zap
                          className={`w-5 h-5 shrink-0 ${
                            fastScanMode ? 'text-emerald-600' : 'text-slate-400'
                          }`}
                        />
                        <div>
                          <p className="text-sm font-bold">Mode Scan Cepat (+1 Otomatis)</p>
                          <p className="text-xs opacity-80">
                            Setiap scan barcode langsung menambah qty +1 tanpa langkah input angka
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-3 py-1 rounded-lg text-xs font-bold shrink-0 ${
                          fastScanMode
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {fastScanMode ? 'AKTIF' : 'NONAKTIF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setScannerTarget('sku')}
                      className="w-full min-h-[60px] rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-[0.99] text-white font-bold text-base flex items-center justify-center gap-2.5 transition-all shadow-sm disabled:opacity-60"
                    >
                      <Camera className="w-6 h-6" />
                      Scan Barcode Produk (Kamera)
                    </button>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleLookupSkuOrBarcode(skuInput);
                      }}
                      className="space-y-3"
                    >
                      <div className="relative">
                        <Barcode className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          ref={skuInputRef}
                          type="text"
                          value={skuInput}
                          onChange={(e) => setSkuInput(e.target.value)}
                          placeholder="Scan / ketik barcode atau kode SKU..."
                          className="w-full min-h-[52px] pl-11 pr-4 rounded-xl border-2 border-slate-300 bg-white text-slate-900 font-mono text-base font-semibold focus:outline-none focus:border-sky-600"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full min-h-[52px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-base transition-colors disabled:opacity-60"
                      >
                        {submitting ? 'Menyimpan...' : 'Cari Produk / Lanjut'}
                      </button>
                    </form>

                    {/* Kartu info hasil scan cepat terakhir */}
                    {fastScanMode && selectedProduct && (
                      <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-emerald-800">
                            Scan Cepat Terakhir Tersimpan
                          </p>
                          <p className="text-sm font-bold text-slate-900 truncate">
                            {selectedProduct.namaProduk}
                          </p>
                          <p className="text-xs font-mono text-slate-600">
                            SKU: {selectedProduct.sku} · BC: {selectedProduct.barcodeScanned}
                          </p>
                        </div>
                        <Check className="w-6 h-6 text-emerald-600 shrink-0" />
                      </div>
                    )}
                  </section>
                )}

                {/* LANGKAH 3 – QTY */}
                {step === 3 && selectedProduct && (
                  <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-sky-700">
                          Langkah 3: Input Jumlah Fisik
                        </p>
                        <h2 className="text-lg font-bold text-slate-900 mt-0.5 leading-snug">
                          {selectedProduct.namaProduk}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setStep(2);
                          setSelectedProduct(null);
                        }}
                        className="min-h-[48px] px-3 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 shrink-0"
                      >
                        Ganti SKU
                      </button>
                    </div>

                    {/* Kartu Produk */}
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <p className="text-slate-500">Kode SKU</p>
                        <p className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                          {selectedProduct.sku}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Satuan</p>
                        <p className="font-bold text-slate-900 text-sm mt-0.5">
                          {selectedProduct.satuan}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Barcode Discan</p>
                        <p className="font-mono text-slate-800 mt-0.5 truncate">
                          {selectedProduct.barcodeScanned}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Status Master</p>
                        <p
                          className={`font-semibold mt-0.5 ${
                            selectedProduct.status === 'Terdaftar'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {selectedProduct.status}
                        </p>
                      </div>
                    </div>

                    {/* Input Angka Besar + Tombol -1 / +1 */}
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => adjustQty(-1)}
                        className="min-h-[60px] min-w-[64px] rounded-xl border-2 border-slate-300 bg-white hover:bg-slate-100 active:scale-95 text-slate-900 flex items-center justify-center transition-transform"
                        aria-label="Kurangi 1"
                      >
                        <Minus className="w-6 h-6" />
                      </button>

                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={qtyStr}
                        onChange={(e) => {
                          const clean = e.target.value.replace(/[^0-9]/g, '');
                          setQtyStr(clean);
                        }}
                        className="flex-1 min-h-[60px] px-4 rounded-xl border-2 border-sky-500 bg-sky-50/40 text-center font-mono text-3xl font-bold text-slate-900 tabular-nums focus:outline-none"
                      />

                      <button
                        type="button"
                        onClick={() => adjustQty(1)}
                        className="min-h-[60px] min-w-[64px] rounded-xl border-2 border-slate-300 bg-white hover:bg-slate-100 active:scale-95 text-slate-900 flex items-center justify-center transition-transform"
                        aria-label="Tambah 1"
                      >
                        <Plus className="w-6 h-6" />
                      </button>
                    </div>

                    {/* Keypad Angka Besar Ramah Satu Tangan */}
                    <div className="grid grid-cols-3 gap-2">
                      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                        <button
                          key={digit}
                          type="button"
                          onClick={() => appendKeypadDigit(digit)}
                          className="min-h-[52px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 font-mono text-xl font-bold text-slate-900 tabular-nums transition-colors"
                        >
                          {digit}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setQtyStr('0')}
                        className="min-h-[52px] rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-sm font-bold text-slate-700"
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => appendKeypadDigit('0')}
                        className="min-h-[52px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 font-mono text-xl font-bold text-slate-900 tabular-nums"
                      >
                        0
                      </button>
                      <button
                        type="button"
                        onClick={backspaceKeypad}
                        className="min-h-[52px] rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center"
                        aria-label="Hapus satu digit"
                      >
                        <Delete className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setStep(1);
                          setSelectedProduct(null);
                        }}
                        className="min-h-[56px] px-3 rounded-xl border border-slate-300 bg-white text-slate-800 font-bold text-sm"
                      >
                        Ganti Lokasi
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleSaveCount}
                        className="col-span-2 min-h-[56px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-bold text-base flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-60"
                      >
                        <Check className="w-5 h-5" />
                        {submitting ? 'Menyimpan...' : 'SIMPAN'}
                      </button>
                    </div>
                  </section>
                )}

                {/* 10 INPUT TERAKHIR USER DI LOKASI AKTIF */}
                {activeLokasi && (
                  <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                    <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        10 Input Terakhir di {activeLokasi}
                      </h3>
                      <span className="text-xs font-mono text-slate-500 tabular-nums">
                        {recentAtLocation.length} item
                      </span>
                    </div>

                    {recentAtLocation.length === 0 ? (
                      <p className="p-5 text-sm text-slate-500 text-center">
                        Belum ada hasil hitung Anda di lokasi {activeLokasi}.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {recentAtLocation.map((rec) => (
                          <div
                            key={rec.id}
                            className="p-4 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {rec.namaProduk}
                              </p>
                              <p className="text-xs text-slate-500 font-mono mt-0.5 truncate">
                                {rec.sku} · {formatTimeID(rec.updatedAt)}
                                {rec.hasPendingWrites ? ' · Menunggu Sync' : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-base font-mono font-bold text-sky-700 tabular-nums mr-1">
                                {rec.qty} {rec.satuan}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRecord(rec);
                                  setEditQtyStr(String(rec.qty));
                                }}
                                className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 flex items-center justify-center"
                                aria-label="Edit qty"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteHistory(rec)}
                                className="min-h-[44px] min-w-[44px] rounded-xl border border-red-200 text-red-600 hover:bg-red-50 flex items-center justify-center"
                                aria-label="Hapus input"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </>
            )}
          </>
        )}

        {/* TAB RIWAYAT */}
        {activeTab === 'riwayat' && (
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  Riwayat Input Saya ({mySessionHistory.length})
                </h2>
                <span className="text-xs text-slate-500">
                  {currentSession?.nama || '-'}
                </span>
              </div>
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Cari SKU, nama produk, atau lokasi..."
                className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {mySessionHistory.length === 0 ? (
              <p className="p-6 text-sm text-slate-500 text-center">
                Belum ada riwayat input pada sesi ini.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {mySessionHistory.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {rec.namaProduk}
                      </p>
                      <p className="text-xs text-slate-500 font-mono mt-0.5 truncate">
                        Lok: {rec.lokasi} · {rec.sku} · {formatTimeID(rec.updatedAt)}
                        {rec.hasPendingWrites ? ' · Menunggu Sync' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-base font-mono font-bold text-sky-700 tabular-nums mr-1">
                        {rec.qty}
                      </span>
                      {currentSession?.status === 'AKTIF' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRecord(rec);
                              setEditQtyStr(String(rec.qty));
                            }}
                            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 flex items-center justify-center"
                            aria-label="Edit qty"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteHistory(rec)}
                            className="min-h-[44px] min-w-[44px] rounded-xl border border-red-200 text-red-600 hover:bg-red-50 flex items-center justify-center"
                            aria-label="Hapus input"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB PROFIL */}
        {activeTab === 'profil' && (
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-sky-600 text-white font-bold text-lg flex items-center justify-center shrink-0">
                {appUser.nama.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-slate-900 truncate">{appUser.nama}</h2>
                <p className="text-sm text-slate-500 truncate">{appUser.email}</p>
                <p className="text-xs font-semibold text-emerald-700 mt-0.5">
                  Peran: {appUser.role} · Status: Aktif
                </p>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-3">
              {appUser.role === 'ADMIN' && (
                <button
                  type="button"
                  onClick={() => setViewMode('DASHBOARD')}
                  className="w-full min-h-[52px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-sm flex items-center justify-center gap-2"
                >
                  <LayoutDashboard className="w-5 h-5" />
                  Buka Dashboard Admin
                </button>
              )}

              <button
                type="button"
                onClick={() => void logout()}
                className="w-full min-h-[52px] px-4 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-bold text-sm flex items-center justify-center gap-2"
              >
                <LogOut className="w-5 h-5" />
                Keluar dari Akun
              </button>
            </div>
          </section>
        )}
      </main>

      {/* BOTTOM NAVIGATION BAR (Compact 56px) */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-3 items-center">
        {[
          { id: 'input' as OperatorTab, label: 'Input', icon: ScanLine },
          { id: 'riwayat' as OperatorTab, label: 'Riwayat', icon: History },
          { id: 'profil' as OperatorTab, label: 'Profil', icon: UserIcon },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`h-full min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-sky-600 font-bold' : 'text-slate-500 font-medium hover:text-slate-900'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] leading-none">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* MODAL EDIT QTY RIWAYAT */}
      {editingRecord && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
          <div className="w-full md:max-w-sm bg-white rounded-t-3xl md:rounded-2xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Edit Qty Hitung</h3>
            <p className="text-sm text-slate-600">
              {editingRecord.namaProduk} ·{' '}
              <span className="font-mono">{editingRecord.lokasi}</span>
            </p>
            <input
              type="text"
              inputMode="numeric"
              autoFocus
              value={editQtyStr}
              onChange={(e) => setEditQtyStr(e.target.value.replace(/[^0-9]/g, ''))}
              className="w-full min-h-[52px] px-4 rounded-xl border-2 border-sky-500 text-center font-mono text-2xl font-bold text-slate-900 tabular-nums"
            />
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="min-h-[48px] rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveHistoryEdit}
                className="min-h-[48px] rounded-xl bg-emerald-600 text-white font-bold text-sm"
              >
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL KAMERA SCANNER */}
      <BarcodeScannerModal
        open={scannerTarget !== null}
        title={scannerTarget === 'lokasi' ? 'Scan Kode Lokasi' : 'Scan Barcode / QR Produk'}
        subtitle={
          scannerTarget === 'lokasi'
            ? 'Arahkan kamera ke label barcode/QR rak'
            : `Lokasi aktif: ${activeLokasi}`
        }
        onScan={(decoded) => {
          const target = scannerTarget;
          setScannerTarget(null);
          if (target === 'lokasi') {
            commitLokasi(decoded);
          } else if (target === 'sku') {
            void handleLookupSkuOrBarcode(decoded);
          }
        }}
        onClose={() => setScannerTarget(null)}
      />

      {/* MODAL BARCODE TIDAK DIKENAL */}
      <UnknownBarcodeModal
        open={unknownCode !== null}
        scannedCode={unknownCode ?? ''}
        masterSkus={masterSkus}
        onLinkSku={async (skuItem) => {
          if (!unknownCode) return;
          try {
            const updated = await linkBarcodeToExistingSku({
              barcode: unknownCode,
              skuItem,
              user: appUser,
            });
            showToast(`Barcode ${unknownCode} dihubungkan ke ${updated.sku}`, 'success');
            const code = unknownCode;
            setUnknownCode(null);
            await proceedWithProduct({
              sku: updated.sku,
              namaProduk: updated.nama,
              satuan: updated.satuan,
              barcodeScanned: code,
              status: 'Terdaftar',
            });
          } catch (err) {
            showToast(
              err instanceof Error ? err.message : 'Gagal menghubungkan barcode.',
              'error',
            );
          }
        }}
        onUseUnregistered={(customName) => {
          if (!unknownCode) return;
          const code = unknownCode;
          setUnknownCode(null);
          void proceedWithProduct({
            sku: code,
            namaProduk: customName,
            satuan: 'PCS',
            barcodeScanned: code,
            status: 'Tidak Terdaftar',
          });
        }}
        onCancel={() => {
          setUnknownCode(null);
          setSkuInput('');
        }}
      />

      {/* MODAL KONFIRMASI DUPLIKAT */}
      <DuplicateCountModal
        open={duplicateTarget !== null}
        existingRecord={duplicateTarget?.existing ?? null}
        newQty={duplicateTarget?.pendingQty ?? 0}
        submitting={submitting}
        onAddToExisting={() => {
          if (!duplicateTarget) return;
          void executeSave('add', duplicateTarget.pendingQty, duplicateTarget.product);
        }}
        onReplaceExisting={() => {
          if (!duplicateTarget) return;
          void executeSave('replace', duplicateTarget.pendingQty, duplicateTarget.product);
        }}
        onCancel={() => setDuplicateTarget(null)}
      />
    </div>
  );
}
