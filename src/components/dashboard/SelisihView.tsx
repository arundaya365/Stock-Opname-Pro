import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { CountRecord, MasterSkuItem } from '../../types/stockOpname';

interface SelisihViewProps {
  filteredCounts: CountRecord[];
  masterSkus: MasterSkuItem[];
}

export function SelisihView({ filteredCounts, masterSkus }: SelisihViewProps) {
  const [search, setSearch] = useState('');
  const [onlyVariance, setOnlyVariance] = useState(false);

  const { varianceRows, uncountedSkus } = useMemo(() => {
    const countedMap = new Map<string, { qty: number; sku: string; nama: string; barcode: string }>();
    for (const c of filteredCounts) {
      const key = c.sku.toLowerCase();
      const existing = countedMap.get(key);
      if (existing) {
        existing.qty += c.qty;
      } else {
        countedMap.set(key, {
          qty: c.qty,
          sku: c.sku,
          nama: c.namaProduk,
          barcode: c.barcodeScanned,
        });
      }
    }

    const rows: {
      sku: string;
      barcode: string;
      nama: string;
      stokSistem: number;
      hasilHitung: number;
      selisih: number;
    }[] = [];
    const seen = new Set<string>();
    const uncounted: MasterSkuItem[] = [];

    for (const m of masterSkus) {
      const key = m.sku.toLowerCase();
      seen.add(key);
      const counted = countedMap.get(key);
      const hasilHitung = counted ? counted.qty : 0;
      if (!counted) {
        uncounted.push(m);
      }
      rows.push({
        sku: m.sku,
        barcode: m.barcodes.join(', ') || '-',
        nama: m.nama,
        stokSistem: m.stokSistem,
        hasilHitung,
        selisih: hasilHitung - m.stokSistem,
      });
    }

    for (const [key, c] of countedMap.entries()) {
      if (!seen.has(key)) {
        rows.push({
          sku: c.sku,
          barcode: c.barcode || '-',
          nama: `${c.nama} (Tidak Terdaftar)`,
          stokSistem: 0,
          hasilHitung: c.qty,
          selisih: c.qty,
        });
      }
    }

    return { varianceRows: rows, uncountedSkus: uncounted };
  }, [filteredCounts, masterSkus]);

  const displayedVariance = useMemo(() => {
    const q = search.trim().toLowerCase();
    return varianceRows
      .filter((r) => (onlyVariance ? r.selisih !== 0 : true))
      .filter((r) => {
        if (!q) return true;
        return (
          r.sku.toLowerCase().includes(q) ||
          r.nama.toLowerCase().includes(q) ||
          r.barcode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Math.abs(b.selisih) - Math.abs(a.selisih));
  }, [varianceRows, onlyVariance, search]);

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari SKU, barcode, atau nama produk..."
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm font-medium text-slate-800">
          <input
            type="checkbox"
            checked={onlyVariance}
            onChange={(e) => setOnlyVariance(e.target.checked)}
            className="w-4 h-4 accent-sky-600 rounded"
          />
          Hanya yang selisih
        </label>
      </div>

      {/* Tabel Selisih */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Perbandingan Stok Sistem vs Hasil Hitung ({displayedVariance.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Barcode</th>
                <th className="py-3 px-4">Nama Produk</th>
                <th className="py-3 px-4 text-right">Stok Sistem</th>
                <th className="py-3 px-4 text-right">Hasil Hitung</th>
                <th className="py-3 px-4 text-right">Selisih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedVariance.map((r) => {
                const isMinus = r.selisih < 0;
                const isPlus = r.selisih > 0;
                return (
                  <tr key={r.sku} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-4 font-mono font-semibold text-sky-700 whitespace-nowrap">
                      {r.sku}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500 max-w-[180px] truncate">
                      {r.barcode}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{r.nama}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                      {r.stokSistem.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {r.hasilHitung.toLocaleString('id-ID')}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                        isMinus
                          ? 'text-red-600'
                          : isPlus
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {isMinus
                        ? `${r.selisih.toLocaleString('id-ID')} (Kurang)`
                        : isPlus
                          ? `+${r.selisih.toLocaleString('id-ID')} (Lebih)`
                          : '0 (Sesuai)'}
                    </td>
                  </tr>
                );
              })}
              {displayedVariance.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Tidak ada data selisih yang sesuai filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SKU di Master yang BELUM Terhitung */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              SKU Master Belum Terhitung ({uncountedSkus.length})
            </h3>
            <p className="text-xs text-slate-500">
              Daftar SKU yang ada di Master SKU tetapi belum memiliki hasil hitung pada filter aktif
            </p>
          </div>
        </div>
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Barcode</th>
                <th className="py-3 px-4">Nama Produk</th>
                <th className="py-3 px-4">Satuan</th>
                <th className="py-3 px-4 text-right">Stok Sistem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {uncountedSkus.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/80">
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{m.sku}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-500">
                    {m.barcodes.join(', ') || '-'}
                  </td>
                  <td className="py-2.5 px-4 text-slate-800">{m.nama}</td>
                  <td className="py-2.5 px-4 text-slate-600">{m.satuan}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-800">
                    {m.stokSistem.toLocaleString('id-ID')}
                  </td>
                </tr>
              ))}
              {uncountedSkus.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-emerald-700 font-medium">
                    Seluruh SKU di Master SKU sudah memiliki hasil hitung.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
