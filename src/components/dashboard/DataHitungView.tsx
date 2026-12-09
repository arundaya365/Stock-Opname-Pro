import { useMemo, useState } from 'react';
import { ArrowUpDown, Pencil, Search, Trash2 } from 'lucide-react';
import { AppUser, CountRecord, MasterSkuItem } from '../../types/stockOpname';
import { formatDateTimeID } from '../../lib/utils';
import { deleteCountRecord, updateCountQty } from '../../services/firestoreService';
import { useToast } from '../../contexts/ToastContext';

interface DataHitungViewProps {
  filteredCounts: CountRecord[];
  masterSkus: MasterSkuItem[];
  adminUser: AppUser;
}

type TabKey = 'detail' | 'rekap-sku' | 'rekap-lokasi';
type SortField = 'updatedAt' | 'sku' | 'lokasi' | 'qty' | 'userName';

export function DataHitungView({
  filteredCounts,
  masterSkus,
  adminUser,
}: DataHitungViewProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<TabKey>('detail');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Terdaftar' | 'Tidak Terdaftar'>('ALL');
  const [sortField, setSortField] = useState<SortField>('updatedAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const [editTarget, setEditTarget] = useState<CountRecord | null>(null);
  const [editQty, setEditQty] = useState('');

  const masterBySku = useMemo(() => {
    const map = new Map<string, MasterSkuItem>();
    masterSkus.forEach((m) => map.set(m.sku.toLowerCase(), m));
    return map;
  }, [masterSkus]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'updatedAt' || field === 'qty' ? 'desc' : 'asc');
    }
    setPage(1);
  };

  const detailRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = filteredCounts.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.sku.toLowerCase().includes(q) ||
        c.namaProduk.toLowerCase().includes(q) ||
        c.lokasi.toLowerCase().includes(q) ||
        c.barcodeScanned.toLowerCase().includes(q) ||
        c.userName.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      if (sortField === 'updatedAt') return (a.updatedAt - b.updatedAt) * mul;
      if (sortField === 'qty') return (a.qty - b.qty) * mul;
      return a[sortField].localeCompare(b[sortField]) * mul;
    });
    return list;
  }, [filteredCounts, search, statusFilter, sortField, sortDir]);

  const rekapSkuRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<
      string,
      { sku: string; barcode: string; nama: string; totalQty: number; lokasiSet: Set<string> }
    >();
    for (const c of filteredCounts) {
      const key = c.sku.toLowerCase();
      const master = masterBySku.get(key);
      const existing = map.get(key);
      if (existing) {
        existing.totalQty += c.qty;
        existing.lokasiSet.add(c.lokasi);
      } else {
        map.set(key, {
          sku: c.sku,
          barcode: master ? master.barcodes.join(', ') : c.barcodeScanned,
          nama: master ? master.nama : c.namaProduk,
          totalQty: c.qty,
          lokasiSet: new Set([c.lokasi]),
        });
      }
    }
    return Array.from(map.values())
      .filter((r) => {
        if (!q) return true;
        return (
          r.sku.toLowerCase().includes(q) ||
          r.nama.toLowerCase().includes(q) ||
          r.barcode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.totalQty - a.totalQty);
  }, [filteredCounts, masterBySku, search]);

  const rekapLokasiRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, { lokasi: string; skuSet: Set<string>; totalQty: number }>();
    for (const c of filteredCounts) {
      const key = c.lokasi.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.skuSet.add(c.sku.toLowerCase());
        existing.totalQty += c.qty;
      } else {
        map.set(key, {
          lokasi: c.lokasi,
          skuSet: new Set([c.sku.toLowerCase()]),
          totalQty: c.qty,
        });
      }
    }
    return Array.from(map.values())
      .filter((r) => (!q ? true : r.lokasi.toLowerCase().includes(q)))
      .sort((a, b) => a.lokasi.localeCompare(b.lokasi));
  }, [filteredCounts, search]);

  const activeTotalCount =
    tab === 'detail'
      ? detailRows.length
      : tab === 'rekap-sku'
        ? rekapSkuRows.length
        : rekapLokasiRows.length;
  const totalPages = Math.max(1, Math.ceil(activeTotalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;

  const handleSaveEdit = async () => {
    if (!editTarget) return;
    const val = Number(editQty);
    if (!Number.isFinite(val) || val < 0) {
      showToast('Qty harus berupa angka >= 0.', 'warning');
      return;
    }
    try {
      await updateCountQty({
        record: editTarget,
        newQty: val,
        actor: adminUser,
        isAdminAction: true,
      });
      showToast('Data hitung berhasil diperbarui & dicatat di Audit Log.', 'success');
      setEditTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui data.', 'error');
    }
  };

  const handleDelete = async (rec: CountRecord) => {
    try {
      await deleteCountRecord({
        record: rec,
        actor: adminUser,
        isAdminAction: true,
      });
      showToast('Data hitung dihapus & dicatat di Audit Log.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus data.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar & Tab Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {[
            { id: 'detail' as TabKey, label: 'Detail' },
            { id: 'rekap-sku' as TabKey, label: 'Rekap per SKU' },
            { id: 'rekap-lokasi' as TabKey, label: 'Rekap per Lokasi' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setPage(1);
              }}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${
                tab === item.id
                  ? 'bg-white text-sky-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 flex-1 lg:justify-end">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari SKU, barcode, nama, lokasi, petugas..."
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {tab === 'detail' && (
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | 'Terdaftar' | 'Tidak Terdaftar');
                setPage(1);
              }}
              className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-700"
            >
              <option value="ALL">Semua Status</option>
              <option value="Terdaftar">Terdaftar</option>
              <option value="Tidak Terdaftar">Tidak Terdaftar</option>
            </select>
          )}
        </div>
      </div>

      {/* Tabel Data */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'detail' && (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('updatedAt')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Waktu <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </th>
                  <th className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('userName')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Petugas <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </th>
                  <th className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('lokasi')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Lokasi <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </th>
                  <th className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('sku')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      SKU & Barcode <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </th>
                  <th className="py-3 px-4">Nama Produk</th>
                  <th className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('qty')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Qty <ArrowUpDown className="w-3.5 h-3.5" />
                    </button>
                  </th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {detailRows.slice(startIdx, startIdx + pageSize).map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {formatDateTimeID(row.updatedAt)}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {row.userName}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {row.lokasi}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs">
                      <span className="font-semibold text-sky-700">{row.sku}</span>
                      <span className="block text-slate-400">{row.barcodeScanned || '-'}</span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-800 max-w-xs truncate">
                      {row.namaProduk}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {row.qty.toLocaleString('id-ID')} {row.satuan}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap text-xs font-semibold">
                      <span
                        className={
                          row.status === 'Terdaftar' ? 'text-emerald-700' : 'text-amber-700'
                        }
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditTarget(row);
                            setEditQty(String(row.qty));
                          }}
                          className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                          title="Edit Qty"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(row)}
                          className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                          title="Hapus Baris"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {detailRows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      Tidak ada data hitung yang sesuai.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {tab === 'rekap-sku' && (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4">Barcode</th>
                  <th className="py-3 px-4">Nama Produk</th>
                  <th className="py-3 px-4 text-right">Jumlah Lokasi</th>
                  <th className="py-3 px-4 text-right">Total Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rekapSkuRows.slice(startIdx, startIdx + pageSize).map((row) => (
                  <tr key={row.sku} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-mono font-semibold text-sky-700">{row.sku}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                      {row.barcode || '-'}
                    </td>
                    <td className="py-2.5 px-4 text-slate-900 font-medium">{row.nama}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.lokasiSet.size}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-emerald-700">
                      {row.totalQty.toLocaleString('id-ID')}
                    </td>
                  </tr>
                ))}
                {rekapSkuRows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      Belum ada data rekap per SKU.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}

          {tab === 'rekap-lokasi' && (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Kode Lokasi</th>
                  <th className="py-3 px-4 text-right">Jumlah SKU</th>
                  <th className="py-3 px-4 text-right">Total Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rekapLokasiRows.slice(startIdx, startIdx + pageSize).map((row) => (
                  <tr key={row.lokasi} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                      {row.lokasi}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {row.skuSet.size}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-emerald-700">
                      {row.totalQty.toLocaleString('id-ID')}
                    </td>
                  </tr>
                ))}
                {rekapLokasiRows.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-10 text-center text-slate-500">
                      Belum ada data rekap per lokasi.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
          <span>
            Menampilkan {activeTotalCount === 0 ? 0 : startIdx + 1}–
            {Math.min(startIdx + pageSize, activeTotalCount)} dari {activeTotalCount} baris
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-50"
            >
              Sebelumnya
            </button>
            <span className="font-mono tabular-nums">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white disabled:opacity-50"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* Modal Edit Qty Admin */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Edit Qty (Admin)</h3>
            <p className="text-xs text-slate-600">
              {editTarget.namaProduk} · Lokasi{' '}
              <span className="font-mono font-semibold">{editTarget.lokasi}</span>
            </p>
            <input
              type="number"
              min={0}
              value={editQty}
              onChange={(e) => setEditQty(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-300 font-mono text-lg font-bold text-slate-900"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold"
              >
                Simpan Perubahan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
