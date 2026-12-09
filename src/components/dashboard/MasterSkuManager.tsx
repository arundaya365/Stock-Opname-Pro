import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AppUser, MasterSkuItem } from '../../types/stockOpname';
import {
  bulkImportMasterSku,
  deleteMasterSku,
  saveMasterSku,
} from '../../services/firestoreService';
import { downloadSkuTemplate, parseMasterSkuFile } from '../../services/excelService';
import { useToast } from '../../contexts/ToastContext';

interface MasterSkuManagerProps {
  masterSkus: MasterSkuItem[];
  adminUser: AppUser;
}

export function MasterSkuManager({ masterSkus, adminUser }: MasterSkuManagerProps) {
  const { showToast } = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [search, setSearch] = useState('');
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MasterSkuItem | null>(null);
  const [sku, setSku] = useState('');
  const [barcodesText, setBarcodesText] = useState('');
  const [nama, setNama] = useState('');
  const [satuan, setSatuan] = useState('PCS');
  const [stokSistem, setStokSistem] = useState('0');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return masterSkus;
    return masterSkus.filter(
      (m) =>
        m.sku.toLowerCase().includes(q) ||
        m.nama.toLowerCase().includes(q) ||
        m.barcodes.some((b) => b.toLowerCase().includes(q)),
    );
  }, [masterSkus, search]);

  const openAddModal = () => {
    setEditingItem(null);
    setSku('');
    setBarcodesText('');
    setNama('');
    setSatuan('PCS');
    setStokSistem('0');
    setModalOpen(true);
  };

  const openEditModal = (item: MasterSkuItem) => {
    setEditingItem(item);
    setSku(item.sku);
    setBarcodesText(item.barcodes.join(', '));
    setNama(item.nama);
    setSatuan(item.satuan);
    setStokSistem(String(item.stokSistem));
    setModalOpen(true);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSku = sku.trim();
    const barcodes = Array.from(
      new Set(
        barcodesText
          .split(',')
          .map((b) => b.trim())
          .filter(Boolean),
      ),
    );

    // Validasi barcode tidak dipakai oleh SKU lain
    for (const bc of barcodes) {
      const conflict = masterSkus.find(
        (m) =>
          m.sku.toLowerCase() !== cleanSku.toLowerCase() &&
          m.barcodes.some((other) => other.toLowerCase() === bc.toLowerCase()),
      );
      if (conflict) {
        showToast(
          `Barcode "${bc}" sudah dipakai oleh SKU "${conflict.sku}".`,
          'error',
        );
        return;
      }
    }

    setSaving(true);
    try {
      await saveMasterSku({
        sku: cleanSku,
        barcodes,
        nama,
        satuan,
        stokSistem: Number(stokSistem) || 0,
        previousBarcodes: editingItem?.barcodes ?? [],
        adminUser,
        isEdit: Boolean(editingItem),
      });
      showToast(
        editingItem ? `SKU ${cleanSku} diperbarui.` : `SKU ${cleanSku} ditambahkan.`,
        'success',
      );
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan SKU.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadErrors([]);
    setImporting(true);
    try {
      const result = await parseMasterSkuFile(file, masterSkus);
      if (result.errors.length > 0) {
        setUploadErrors(result.errors);
        showToast(
          `Upload ditolak: ditemukan ${result.errors.length} kesalahan validasi.`,
          'error',
        );
      } else {
        await bulkImportMasterSku(result.validItems, adminUser);
        showToast(`${result.validItems.length} SKU berhasil diimpor.`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca file Excel/CSV.', 'error');
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleDelete = async (item: MasterSkuItem) => {
    try {
      await deleteMasterSku(item, adminUser);
      showToast(`SKU ${item.sku} dihapus.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus SKU.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari SKU, nama produk, atau barcode..."
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={downloadSkuTemplate}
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
            disabled={importing}
            onClick={() => fileRef.current?.click()}
            className="h-10 px-3.5 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            {importing ? 'Mengimpor...' : 'Upload Excel / CSV'}
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="h-10 px-4 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Tambah SKU
          </button>
        </div>
      </div>

      {/* Daftar Error Validasi Upload */}
      {uploadErrors.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-red-800 font-bold text-sm">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>Upload Ditolak — Ditemukan Bentrok Barcode atau Data Tidak Valid</span>
            </div>
            <button
              type="button"
              onClick={() => setUploadErrors([])}
              className="text-red-700 hover:text-red-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <ul className="list-disc pl-5 text-xs text-red-800 space-y-1 max-h-44 overflow-y-auto font-mono">
            {uploadErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Tabel Master SKU */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Master SKU ({filtered.length})
          </h3>
          <span className="text-xs text-slate-500">
            Multi-barcode per SKU dipisah koma saat upload
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Barcode (Multi)</th>
                <th className="py-3 px-4">Nama Produk</th>
                <th className="py-3 px-4">Satuan</th>
                <th className="py-3 px-4 text-right">Stok Sistem</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80">
                  <td className="py-2.5 px-4 font-mono font-semibold text-sky-700 whitespace-nowrap">
                    {item.sku}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600 max-w-xs">
                    {item.barcodes.length > 0 ? item.barcodes.join(', ') : '-'}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{item.nama}</td>
                  <td className="py-2.5 px-4 text-slate-600">{item.satuan}</td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                    {item.stokSistem.toLocaleString('id-ID')}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        title="Edit SKU"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                        title="Hapus SKU"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Belum ada data Master SKU. Download template atau tambahkan SKU secara manual.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tambah / Edit SKU */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingItem ? 'Edit Master SKU' : 'Tambah Master SKU'}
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">Kode SKU</label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingItem)}
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="Contoh: SKU-001"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-sm disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Barcode (pisahkan koma jika lebih dari satu)
                </label>
                <input
                  type="text"
                  value={barcodesText}
                  onChange={(e) => setBarcodesText(e.target.value)}
                  placeholder="8992761139012, 18992761139019"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Produk
                </label>
                <input
                  type="text"
                  required
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Nama lengkap produk"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Satuan</label>
                  <input
                    type="text"
                    required
                    value={satuan}
                    onChange={(e) => setSatuan(e.target.value)}
                    placeholder="PCS / DUS / BOX"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Stok Sistem
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={stokSistem}
                    onChange={(e) => setStokSistem(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 font-mono text-sm"
                  />
                </div>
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
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : 'Simpan SKU'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
