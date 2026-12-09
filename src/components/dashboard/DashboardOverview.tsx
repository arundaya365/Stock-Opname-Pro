import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
} from 'recharts';
import { MapPin, Package, Layers, ListChecks, Users } from 'lucide-react';
import { AppUser, CountRecord, MasterLokasiItem } from '../../types/stockOpname';
import { formatTimeID } from '../../lib/utils';

interface DashboardOverviewProps {
  filteredCounts: CountRecord[];
  masterLokasi: MasterLokasiItem[];
  users: AppUser[];
}

export function DashboardOverview({
  filteredCounts,
  masterLokasi,
  users,
}: DashboardOverviewProps) {
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(new Set());
  const seenKeyRef = useRef<Set<string>>(new Set());
  const isInitialMountRef = useRef(true);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Deteksi item baru untuk memberi highlight pada Live Activity Feed
  useEffect(() => {
    if (isInitialMountRef.current) {
      filteredCounts.forEach((c) => seenKeyRef.current.add(`${c.id}_${c.updatedAt}`));
      isInitialMountRef.current = false;
      return;
    }

    const newlyArrived: string[] = [];
    for (const c of filteredCounts) {
      const k = `${c.id}_${c.updatedAt}`;
      if (!seenKeyRef.current.has(k)) {
        seenKeyRef.current.add(k);
        newlyArrived.push(c.id);
      }
    }

    if (newlyArrived.length > 0) {
      setHighlightedIds((prev) => {
        const next = new Set(prev);
        newlyArrived.forEach((id) => next.add(id));
        return next;
      });
      const timeout = window.setTimeout(() => {
        setHighlightedIds((prev) => {
          const next = new Set(prev);
          newlyArrived.forEach((id) => next.delete(id));
          return next;
        });
      }, 4500);
      return () => window.clearTimeout(timeout);
    }
  }, [filteredCounts]);

  const metrics = useMemo(() => {
    const uniqueLokasi = new Set<string>();
    const uniqueSku = new Set<string>();
    let totalQty = 0;

    for (const c of filteredCounts) {
      uniqueLokasi.add(c.lokasi.toLowerCase());
      uniqueSku.add(c.sku.toLowerCase());
      totalQty += c.qty;
    }

    const onlineThreshold = nowTs - 5 * 60 * 1000;
    const onlineUsers = users.filter((u) => u.aktif && u.lastActive >= onlineThreshold);

    const masterLokasiTotal = masterLokasi.length;
    const countedMasterCount =
      masterLokasiTotal > 0
        ? masterLokasi.filter((l) => uniqueLokasi.has(l.kode.toLowerCase())).length
        : uniqueLokasi.size;
    const lokasiProgressPct =
      masterLokasiTotal > 0
        ? Math.min(100, Math.round((countedMasterCount / masterLokasiTotal) * 100))
        : 0;

    return {
      totalLokasi: uniqueLokasi.size,
      totalSku: uniqueSku.size,
      totalQty,
      totalBaris: filteredCounts.length,
      onlineCount: onlineUsers.length,
      masterLokasiTotal,
      countedMasterCount,
      lokasiProgressPct,
    };
  }, [filteredCounts, masterLokasi, users, nowTs]);

  // Grafik Batang: Jumlah input per petugas
  const chartByStaff = useMemo(() => {
    const map = new Map<string, { nama: string; baris: number; qty: number }>();
    for (const c of filteredCounts) {
      const existing = map.get(c.userName);
      if (existing) {
        existing.baris += 1;
        existing.qty += c.qty;
      } else {
        map.set(c.userName, { nama: c.userName, baris: 1, qty: c.qty });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.baris - a.baris);
  }, [filteredCounts]);

  // Grafik Garis: Jumlah input per jam
  const chartByHour = useMemo(() => {
    const map = new Map<string, { jam: string; sortKey: number; input: number }>();
    for (const c of filteredCounts) {
      const d = new Date(c.updatedAt);
      const hour = d.getHours();
      const label = `${String(hour).padStart(2, '0')}:00`;
      const existing = map.get(label);
      if (existing) {
        existing.input += 1;
      } else {
        map.set(label, { jam: label, sortKey: hour, input: 1 });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.sortKey - b.sortKey);
  }, [filteredCounts]);

  const liveFeed = useMemo(
    () => [...filteredCounts].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 20),
    [filteredCounts],
  );

  const staffPresence = useMemo(() => {
    const onlineThreshold = nowTs - 5 * 60 * 1000;
    return users
      .filter((u) => u.aktif)
      .sort((a, b) => b.lastActive - a.lastActive)
      .map((u) => ({
        ...u,
        online: u.lastActive >= onlineThreshold,
      }));
  }, [users, nowTs]);

  const kpiCards = [
    {
      label: 'Total Lokasi Terhitung',
      value: metrics.totalLokasi,
      icon: MapPin,
      accent: 'text-sky-600 bg-sky-50',
    },
    {
      label: 'Total SKU Unik',
      value: metrics.totalSku,
      icon: Package,
      accent: 'text-emerald-600 bg-emerald-50',
    },
    {
      label: 'Total Qty Terhitung',
      value: metrics.totalQty,
      icon: Layers,
      accent: 'text-sky-600 bg-sky-50',
    },
    {
      label: 'Total Baris Input',
      value: metrics.totalBaris,
      icon: ListChecks,
      accent: 'text-slate-700 bg-slate-100',
    },
    {
      label: 'Petugas Online',
      value: metrics.onlineCount,
      icon: Users,
      accent: 'text-emerald-600 bg-emerald-50',
    },
  ];

  return (
    <div className="space-y-6">
      {/* 5 Kartu Ringkasan KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white border border-slate-200 rounded-xl p-4 flex items-start justify-between gap-3"
            >
              <div>
                <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                <p className="text-2xl font-mono font-bold text-slate-900 tabular-nums mt-1.5">
                  {kpi.value.toLocaleString('id-ID')}
                </p>
              </div>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${kpi.accent}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Progress Lokasi */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Progress Cakupan Lokasi Gudang
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {metrics.masterLokasiTotal > 0
                ? `${metrics.countedMasterCount} dari ${metrics.masterLokasiTotal} lokasi di Master Lokasi sudah memiliki hasil hitung`
                : 'Belum ada data Master Lokasi. Tambahkan di menu Master Lokasi untuk menghitung persentase cakupan.'}
            </p>
          </div>
          <span className="text-lg font-mono font-bold text-emerald-700 tabular-nums">
            {metrics.lokasiProgressPct}%
          </span>
        </div>
        <div className="w-full h-3 rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full bg-emerald-600 transition-all duration-500 rounded-full"
            style={{ width: `${metrics.lokasiProgressPct}%` }}
          />
        </div>
      </div>

      {/* 2 Grafik Realtime */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900">Jumlah Input per Petugas</h3>
            <p className="text-xs text-slate-500">Perbandingan jumlah baris input tiap petugas</p>
          </div>
          <div className="h-64 w-full">
            {chartByStaff.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Belum ada data hitung pada filter ini.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartByStaff} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="nama" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#475569' }} allowDecimals={false} />
                  <Tooltip
                    formatter={(value: unknown) => [`${value} baris`, 'Input']}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="baris" fill="#0284C7" radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900">Aktivitas Input per Jam</h3>
            <p className="text-xs text-slate-500">Distribusi kecepatan hitung sepanjang hari</p>
          </div>
          <div className="h-64 w-full">
            {chartByHour.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                Belum ada data hitung pada filter ini.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartByHour} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="jam" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#475569' }} allowDecimals={false} />
                  <Tooltip
                    formatter={(value: unknown) => [`${value} input`, 'Jumlah']}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="input"
                    stroke="#059669"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#059669' }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Live Feed + Daftar Petugas Aktif */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Live Activity Feed</h3>
              <p className="text-xs text-slate-500">Pembaruan otomatis langsung dari perangkat operator</p>
            </div>
            <span className="text-xs font-mono text-emerald-700 font-semibold">
              Realtime Aktif
            </span>
          </div>

          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {liveFeed.length === 0 ? (
              <p className="p-6 text-sm text-slate-500 text-center">
                Belum ada aktivitas hitung tercatat.
              </p>
            ) : (
              liveFeed.map((item) => {
                const isNew = highlightedIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    className={`px-5 py-3.5 text-sm transition-colors duration-500 ${
                      isNew ? 'bg-emerald-50' : 'bg-white'
                    }`}
                  >
                    <p className="text-slate-800 leading-relaxed">
                      <span className="font-bold text-slate-900">{item.userName}</span> input SKU{' '}
                      <span className="font-mono font-semibold text-sky-700">{item.sku}</span>{' '}
                      (barcode <span className="font-mono text-slate-600">{item.barcodeScanned || '-'}</span>)
                      di Lokasi <span className="font-mono font-semibold text-slate-900">{item.lokasi}</span>,
                      qty <span className="font-mono font-bold text-emerald-700 tabular-nums">{item.qty}</span>{' '}
                      – <span className="font-mono text-xs text-slate-500 tabular-nums">{formatTimeID(item.updatedAt)}</span>
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">Status Petugas & Lokasi Terakhir</h3>
            <p className="text-xs text-slate-500">Pemantauan kehadiran 5 menit terakhir</p>
          </div>
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {staffPresence.length === 0 ? (
              <p className="p-6 text-sm text-slate-500 text-center">Belum ada user aktif.</p>
            ) : (
              staffPresence.map((u) => (
                <div key={u.uid} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{u.nama}</p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {u.role} · Lokasi terakhir:{' '}
                      <span className="font-mono text-slate-800">{u.lastLokasi || '-'}</span>
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      u.online ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  >
                    {u.online ? 'Online' : 'Offline'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
