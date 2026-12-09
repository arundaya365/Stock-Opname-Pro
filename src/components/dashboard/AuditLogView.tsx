import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { AuditLogEntry } from '../../types/stockOpname';
import { formatDateTimeID } from '../../lib/utils';

interface AuditLogViewProps {
  logs: AuditLogEntry[];
}

export function AuditLogView({ logs }: AuditLogViewProps) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...logs].sort((a, b) => b.waktu - a.waktu);
    if (!q) return sorted;
    return sorted.filter(
      (l) =>
        l.aksi.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q) ||
        l.userName.toLowerCase().includes(q) ||
        l.nilaiBaru.toLowerCase().includes(q),
    );
  }, [logs, search]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari aksi, target, atau nama user..."
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
        <span className="text-xs font-mono text-slate-500 tabular-nums">
          {filtered.length} catatan
        </span>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Waktu</th>
                <th className="py-3 px-4">Pelaku</th>
                <th className="py-3 px-4">Aksi</th>
                <th className="py-3 px-4">Target</th>
                <th className="py-3 px-4">Nilai Lama</th>
                <th className="py-3 px-4">Nilai Baru</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/80">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {formatDateTimeID(l.waktu)}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                    {l.userName}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs font-semibold text-sky-700 whitespace-nowrap">
                    {l.aksi}
                  </td>
                  <td className="py-2.5 px-4 text-slate-800">{l.target}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-500 max-w-xs truncate">
                    {l.nilaiLama}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-800 max-w-xs truncate">
                    {l.nilaiBaru}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Belum ada riwayat perubahan pada Audit Log.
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
