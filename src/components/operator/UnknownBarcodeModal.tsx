import { useMemo, useState } from 'react';
import { Link2, PlusCircle, Search, X } from 'lucide-react';
import { MasterSkuItem } from '../../types/stockOpname';

interface UnknownBarcodeModalProps {
  open: boolean;
  scannedCode: string;
  masterSkus: MasterSkuItem[];
  onLinkSku: (skuItem: MasterSkuItem) => Promise<void>;
  onUseUnregistered: (customName: string) => void;
  onCancel: () => void;
}

export function UnknownBarcodeModal({
  open,
  scannedCode,
  masterSkus,
  onLinkSku,
  onUseUnregistered,
  onCancel,
}: UnknownBarcodeModalProps) {
  const [tab, setTab] = useState<'choice' | 'link' | 'unregistered'>('choice');
  const [search, setSearch] = useState('');
  const [customName, setCustomName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const filteredSkus = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return masterSkus.slice(0, 30);
    return masterSkus
      .filter(
        (m) =>
          m.sku.toLowerCase().includes(q) ||
          m.nama.toLowerCase().includes(q) ||
          m.barcodes.some((b) => b.toLowerCase().includes(q)),
      )
      .slice(0, 40);
  }, [masterSkus, search]);

  if (!open) return null;

  const handleSelectSku = async (item: MasterSkuItem) => {
    setSubmitting(true);
    try {
      await onLinkSku(item);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="w-full md:max-w-lg bg-white rounded-t-3xl md:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[88vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900">
              Barcode / SKU Tidak Ditemukan
            </h3>
            <p className="text-xs text-slate-500 font-mono truncate mt-0.5">
              Kode: {scannedCode}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {tab === 'choice' && (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">
                Kode <span className="font-mono font-semibold text-slate-900">{scannedCode}</span>{' '}
                belum ada di Master SKU. Pilih tindakan:
              </p>

              <button
                type="button"
                onClick={() => setTab('link')}
                className="w-full min-h-[60px] p-4 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-left flex items-center gap-3.5 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                  <Link2 className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Hubungkan barcode ini ke SKU yang ada
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Cari SKU di master, simpan barcode ke master & catat di audit log
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTab('unregistered')}
                className="w-full min-h-[60px] p-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-left flex items-center gap-3.5 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                  <PlusCircle className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Simpan sebagai SKU tidak terdaftar
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Catat sementara dengan status Tidak Terdaftar untuk dicek Admin
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={onCancel}
                className="w-full min-h-[48px] rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50"
              >
                Batal & Scan Ulang
              </button>
            </div>
          )}

          {tab === 'link' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari kode SKU atau nama produk..."
                  className="w-full min-h-[48px] pl-10 pr-4 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-64 overflow-y-auto">
                {filteredSkus.length === 0 ? (
                  <p className="p-4 text-sm text-slate-500 text-center">
                    Tidak ada SKU yang cocok dengan pencarian.
                  </p>
                ) : (
                  filteredSkus.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={submitting}
                      onClick={() => handleSelectSku(item)}
                      className="w-full min-h-[56px] px-4 py-3 text-left hover:bg-sky-50 flex items-center justify-between gap-3 transition-colors disabled:opacity-50"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.nama}
                        </p>
                        <p className="text-xs text-slate-500 font-mono truncate">
                          SKU: {item.sku} · Satuan: {item.satuan}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-sky-700 shrink-0">
                        Pilih
                      </span>
                    </button>
                  ))
                )}
              </div>

              <button
                type="button"
                onClick={() => setTab('choice')}
                className="w-full min-h-[48px] rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm"
              >
                Kembali
              </button>
            </div>
          )}

          {tab === 'unregistered' && (
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Nama Produk (Opsional)
                </label>
                <input
                  type="text"
                  autoFocus
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder={`Contoh: Produk Baru (${scannedCode})`}
                  className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setTab('choice')}
                  className="min-h-[48px] rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm"
                >
                  Kembali
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUseUnregistered(customName.trim() || `Produk Tidak Terdaftar (${scannedCode})`)
                  }
                  className="min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-sm"
                >
                  Lanjut ke Qty
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
