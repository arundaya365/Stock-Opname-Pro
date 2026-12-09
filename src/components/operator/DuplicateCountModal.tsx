import { AlertTriangle, Plus, RefreshCw, X } from 'lucide-react';
import { CountRecord } from '../../types/stockOpname';
import { formatTimeID } from '../../lib/utils';

interface DuplicateCountModalProps {
  open: boolean;
  existingRecord: CountRecord | null;
  newQty: number;
  submitting: boolean;
  onAddToExisting: () => void;
  onReplaceExisting: () => void;
  onCancel: () => void;
}

export function DuplicateCountModal({
  open,
  existingRecord,
  newQty,
  submitting,
  onAddToExisting,
  onReplaceExisting,
  onCancel,
}: DuplicateCountModalProps) {
  if (!open || !existingRecord) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
      <div className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Data Sudah Pernah Diinput</h3>
              <p className="text-xs text-slate-500">
                Kombinasi Lokasi + SKU sudah ada di sesi ini
              </p>
            </div>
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

        <div className="p-5 space-y-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Produk</span>
              <span className="font-semibold text-slate-900 text-right truncate">
                {existingRecord.namaProduk}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Lokasi · SKU</span>
              <span className="font-mono text-slate-900">
                {existingRecord.lokasi} · {existingRecord.sku}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <span className="text-slate-600 font-medium">Qty Sebelumnya</span>
              <span className="text-lg font-mono font-bold text-sky-700 tabular-nums">
                {existingRecord.qty} {existingRecord.satuan}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span>Diinput oleh {existingRecord.userName}</span>
              <span className="font-mono tabular-nums">
                Jam {formatTimeID(existingRecord.updatedAt)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <span className="text-slate-600 font-medium">Input Baru Anda</span>
              <span className="text-base font-mono font-bold text-emerald-700 tabular-nums">
                {newQty} {existingRecord.satuan}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={onAddToExisting}
              className="w-full min-h-[52px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <Plus className="w-5 h-5" />
              Tambahkan ke Qty Lama (Jadi {existingRecord.qty + newQty})
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={onReplaceExisting}
              className="w-full min-h-[48px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <RefreshCw className="w-4 h-4" />
              Ganti Qty Lama (Jadi {newQty})
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm"
            >
              Batal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
