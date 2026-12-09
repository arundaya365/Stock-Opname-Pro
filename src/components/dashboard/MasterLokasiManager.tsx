import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { AppUser, MasterLokasiItem } from '../../types/stockOpname';
import {
  bulkImportMasterLokasi,
  deleteMasterLokasi,
  saveMasterLokasi,
} from '../../services/firestoreService';
import {
  downloadLokasiTemplate,
  parseMasterLokasiFile,
} from '../../services/excelService';
import { useToast } from '../../contexts/ToastContext';

interface MasterLokasiManagerProps {
  masterLokasi: MasterLokasiItem[];
  adminUser: AppUser;
}

function LocationLabelCard({ item }: { item: MasterLokasiItem }) {
  const [qrUrl, setQrUrl] = useState<string>('');
  const barcodeSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(item.kode, { width: 120, margin: 1 })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => undefined);

    if (barcodeSvgRef.current) {
      try {
        JsBarcode(barcodeSvgRef.current, item.kode, {
          format: 'CODE128',
          width: 1.4,
          height: 36,
          displayValue: false,
          margin: 2,
        });
      } catch {
        // Abaikan jika karakter tidak didukung Code128
      }
    }
    return () => {
      active = false;
    };
  }, [item.kode]);

  return (
    <div className="print-label-card border border-slate-300 rounded-lg p-3 bg-white flex flex-col items-center justify-between text-center gap-1.5">
      <div className="w-full flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5">
        <div className="text-left min-w-0">
          <p className="text-[10px] font-semibold uppercase text-slate-500">Lokasi Rak</p>
          <p className="text-base font-mono font-bold text-slate-900 truncate">{item.kode}</p>
          <p className="text-[11px] text-slate-700 truncate">{item.nama}</p>
        </div>
        {qrUrl && (
          <img
            src={qrUrl}
            alt={`QR ${item.kode}`}
            className="w-16 h-16 shrink-0 border border-slate-100"
          />
        )}
      </div>
      <svg ref={barcodeSvgRef} className="max-w-full h-9" />
    </div>
  );
}

export function MasterLokasiManager({
  masterLokasi,
  adminUser,
}: MasterLokasiManagerProps) {
  const { showToast } = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [printModalOpen, setPrintModalOpen] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MasterLokasiItem | null>(null);
  const [kode, setKode] = useState('');
  const [nama, setNama] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return masterLokasi;
    return masterLokasi.filter(
      (l) => l.kode.toLowerCase().includes(q) || l.nama.toLowerCase().includes(q),
    );
  }, [masterLokasi, search]);

  const labelsToPrint = useMemo(() => {
    if (selectedIds.size === 0) return filtered;
    return masterLokasi.filter((l) => selectedIds.has(l.id));
  }, [selectedIds, filtered, masterLokasi]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length && filtered.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((l) => l.id)));
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveMasterLokasi(
        { kode: kode.trim().toUpperCase(), nama },
        adminUser,
        Boolean(editingItem),
      );
      showToast('Master Lokasi tersimpan.', 'success');
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan lokasi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await parseMasterLokasiFile(file);
      if (res.errors.length > 0) {
        showToast(res.errors[0], 'error');
      } else {
        await bulkImportMasterLokasi(res.validItems, adminUser);
        showToast(`${res.validItems.length} lokasi berhasil diimpor.`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca file.', 'error');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode lokasi atau nama zona..."
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={masterLokasi.length === 0}
            onClick={() => setPrintModalOpen(true)}
            className="h-10 px-3.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            Cetak Label A4 ({selectedIds.size > 0 ? selectedIds.size : filtered.length})
          </button>

          <button
            type="button"
            onClick={downloadLokasiTemplate}
            className="h-10 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            Download Template
          </button>

          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="h-10 px-3.5 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Upload className="w-4 h-4" />
            Upload Excel / CSV
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setKode('');
              setNama('');
              setModalOpen(true);
            }}
            className="h-10 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Tambah Lokasi
          </button>
        </div>
      </div>

      {/* Tabel Lokasi */}
      <div className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    checked={filtered.length > 0 && selectedIds.size === filtered.length}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 accent-sky-600"
                    aria-label="Pilih semua lokasi"
                  />
                </th>
                <th className="py-3 px-4">Kode Lokasi</th>
                <th className="py-3 px-4">Nama / Zona</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80">
                  <td className="py-2.5 px-4">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(item.id)}
                      onChange={() => toggleSelect(item.id)}
                      className="w-4 h-4 accent-sky-600"
                    />
                  </td>
                  <td className="py-2.5 px-4 font-mono font-bold text-slate-900">{item.kode}</td>
                  <td className="py-2.5 px-4 text-slate-700">{item.nama}</td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingItem(item);
                          setKode(item.kode);
                          setNama(item.nama);
                          setModalOpen(true);
                        }}
                        className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteMasterLokasi(item, adminUser);
                          showToast(`Lokasi ${item.kode} dihapus.`, 'success');
                        }}
                        className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-slate-500">
                    Belum ada Master Lokasi. Upload file Excel atau tambah manual.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tambah/Edit Lokasi */}
      {modalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingItem ? 'Edit Lokasi' : 'Tambah Lokasi'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveManual} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kode Lokasi
                </label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingItem)}
                  value={kode}
                  onChange={(e) => setKode(e.target.value)}
                  placeholder="Contoh: A-01-01"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-sm uppercase disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama / Zona
                </label>
                <input
                  type="text"
                  required
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Contoh: Zona A - Rak Minuman"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Preview & Cetak Label A4 */}
      {printModalOpen && (
        <div className="fixed inset-0 z-50 bg-white md:bg-slate-950/70 overflow-y-auto p-0 md:p-6">
          <div className="max-w-4xl mx-auto bg-white rounded-none md:rounded-2xl overflow-hidden">
            <div className="no-print px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 sticky top-0 bg-white z-10">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Pratinjau Cetak Label Lokasi (Format A4)
                </h3>
                <p className="text-xs text-slate-500">
                  {labelsToPrint.length} label siap dicetak (Barcode Code128 + QR Code)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-10 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold inline-flex items-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  Cetak Sekarang
                </button>
                <button
                  type="button"
                  onClick={() => setPrintModalOpen(false)}
                  className="h-10 px-3 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium"
                >
                  Tutup
                </button>
              </div>
            </div>

            <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
              {labelsToPrint.map((item) => (
                <LocationLabelCard key={item.id} item={item} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
