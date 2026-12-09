import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Boxes,
  CalendarClock,
  ClipboardList,
  Download,
  FileSpreadsheet,
  GitCompare,
  History,
  LogOut,
  MapPin,
  Maximize2,
  Menu,
  Minimize2,
  Package,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  AppUser,
  AuditLogEntry,
  CountRecord,
  DashboardTab,
  MasterLokasiItem,
  MasterSkuItem,
  StockSession,
  UserInvite,
} from '../../types/stockOpname';
import { exportStockOpnameExcel } from '../../services/excelService';
import { DashboardOverview } from './DashboardOverview';
import { DataHitungView } from './DataHitungView';
import { SelisihView } from './SelisihView';
import { SesiManager } from './SesiManager';
import { MasterSkuManager } from './MasterSkuManager';
import { MasterLokasiManager } from './MasterLokasiManager';
import { UserManager } from './UserManager';
import { AuditLogView } from './AuditLogView';

interface AdminDashboardProps {
  sessions: StockSession[];
  masterSkus: MasterSkuItem[];
  masterLokasi: MasterLokasiItem[];
  counts: CountRecord[];
  users: AppUser[];
  userInvites: UserInvite[];
  auditLogs: AuditLogEntry[];
}

const NAV_ITEMS: { id: DashboardTab; label: string; icon: typeof Activity }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Activity },
  { id: 'data-hitung', label: 'Data Hitung', icon: ClipboardList },
  { id: 'selisih', label: 'Selisih', icon: GitCompare },
  { id: 'sesi', label: 'Sesi', icon: CalendarClock },
  { id: 'master-sku', label: 'Master SKU', icon: Package },
  { id: 'master-lokasi', label: 'Master Lokasi', icon: MapPin },
  { id: 'user', label: 'User', icon: Users },
  { id: 'audit-log', label: 'Audit Log', icon: History },
];

export function AdminDashboard({
  sessions,
  masterSkus,
  masterLokasi,
  counts,
  users,
  userInvites,
  auditLogs,
}: AdminDashboardProps) {
  const { appUser, setViewMode, logout } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<DashboardTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Filter global
  const [selectedSessionId, setSelectedSessionId] = useState<string>('ALL');
  const [selectedPetugasId, setSelectedPetugasId] = useState<string>('ALL');
  const [selectedLokasi, setSelectedLokasi] = useState<string>('ALL');

  // Pilih sesi aktif terbaru secara otomatis saat sesi pertama kali tersedia
  useEffect(() => {
    if (sessions.length === 0) return;
    if (selectedSessionId === 'ALL') {
      const firstActive = sessions.find((s) => s.status === 'AKTIF') ?? sessions[0];
      if (firstActive) setSelectedSessionId(firstActive.id);
    }
  }, [sessions, selectedSessionId]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      showToast('Mode layar penuh tidak didukung oleh browser ini.', 'warning');
    }
  };

  const sessionObj = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? null,
    [sessions, selectedSessionId],
  );

  // Opsi lokasi unik berdasarkan counts + masterLokasi
  const lokasiOptions = useMemo(() => {
    const set = new Set<string>();
    masterLokasi.forEach((l) => set.add(l.kode));
    counts.forEach((c) => {
      if (selectedSessionId === 'ALL' || c.sessionId === selectedSessionId) {
        set.add(c.lokasi);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [masterLokasi, counts, selectedSessionId]);

  // Filter counts berdasarkan Sesi, Petugas, dan Lokasi
  const filteredCounts = useMemo(() => {
    return counts.filter((c) => {
      if (selectedSessionId !== 'ALL' && c.sessionId !== selectedSessionId) return false;
      if (selectedPetugasId !== 'ALL' && c.userId !== selectedPetugasId) return false;
      if (selectedLokasi !== 'ALL' && c.lokasi.toLowerCase() !== selectedLokasi.toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [counts, selectedSessionId, selectedPetugasId, selectedLokasi]);

  if (!appUser) return null;

  const handleExportExcel = () => {
    const selectedStaff = users.find((u) => u.uid === selectedPetugasId);
    exportStockOpnameExcel({
      session: sessionObj,
      filteredCounts,
      masterSkus,
      filterSummary: {
        petugas: selectedStaff ? selectedStaff.nama : 'Semua Petugas',
        lokasi: selectedLokasi === 'ALL' ? 'Semua Lokasi' : selectedLokasi,
      },
    });
    showToast('File Excel laporan Stock Opname sedang diunduh.', 'success');
  };

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Backdrop Mobile Sidebar */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/50 md:hidden no-print"
        />
      )}

      {/* Sidebar Kiri */}
      <aside
        className={`no-print fixed md:sticky top-0 left-0 z-50 h-screen w-60 lg:w-64 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 shrink-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0">
                <Boxes className="w-5 h-5" />
              </div>
              <span className="font-bold text-slate-900 tracking-tight whitespace-nowrap">
                StockOpname Pro
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="md:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1 overflow-y-auto flex-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-sky-50 text-sky-700 font-semibold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-sky-600' : 'text-slate-400'
                    }`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer Sidebar: Buka Operator + Akun */}
        <div className="p-3 border-t border-slate-200 space-y-2">
          <button
            type="button"
            onClick={() => setViewMode('OPERATOR')}
            className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Smartphone className="w-4 h-4" />
            Buka Aplikasi Operator
          </button>

          <div className="px-2 py-1.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">{appUser.nama}</p>
              <p className="text-[11px] text-slate-500 truncate">{appUser.role}</p>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
              title="Keluar"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200 px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="md:hidden px-2.5 py-2 rounded-lg border border-slate-200 text-slate-700 inline-flex items-center gap-1.5 text-xs font-semibold"
              aria-label="Buka menu"
            >
              <Menu className="w-4 h-4" />
              <span>Menu</span>
            </button>
            <div>
              <h1 className="text-lg font-bold text-slate-900 leading-tight">
                {activeNavLabel}
              </h1>
              <p className="text-xs text-slate-500">
                {sessionObj ? `${sessionObj.nama} · ${sessionObj.gudang}` : 'Semua Sesi'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter Sesi */}
            <select
              value={selectedSessionId}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 max-w-[180px]"
              aria-label="Filter Sesi"
            >
              <option value="ALL">Semua Sesi</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nama} ({s.status})
                </option>
              ))}
            </select>

            {/* Filter Petugas */}
            <select
              value={selectedPetugasId}
              onChange={(e) => setSelectedPetugasId(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 max-w-[150px]"
              aria-label="Filter Petugas"
            >
              <option value="ALL">Semua Petugas</option>
              {users.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.nama}
                </option>
              ))}
            </select>

            {/* Filter Lokasi */}
            <select
              value={selectedLokasi}
              onChange={(e) => setSelectedLokasi(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 max-w-[140px]"
              aria-label="Filter Lokasi"
            >
              <option value="ALL">Semua Lokasi</option>
              {lokasiOptions.map((lok) => (
                <option key={lok} value={lok}>
                  {lok}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              title="Mode Layar Penuh untuk Monitor / TV Gudang"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" /> Keluar Layar Penuh
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" /> Mode Layar Penuh
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Unduh Excel
              <Download className="w-3.5 h-3.5 hidden sm:inline" />
            </button>
          </div>
        </header>

        {/* Konten Utama */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {activeTab === 'dashboard' && sessions.length === 0 && (
            <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  Belum Ada Sesi Stock Opname
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Buat sesi baru terlebih dahulu agar petugas bisa mulai memindai dan menghitung stok.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('sesi')}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold whitespace-nowrap"
              >
                + Buat Sesi Sekarang
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardOverview
              filteredCounts={filteredCounts}
              masterLokasi={masterLokasi}
              users={users}
            />
          )}
          {activeTab === 'data-hitung' && (
            <DataHitungView
              filteredCounts={filteredCounts}
              masterSkus={masterSkus}
              adminUser={appUser}
            />
          )}
          {activeTab === 'selisih' && (
            <SelisihView filteredCounts={filteredCounts} masterSkus={masterSkus} />
          )}
          {activeTab === 'sesi' && (
            <SesiManager sessions={sessions} adminUser={appUser} />
          )}
          {activeTab === 'master-sku' && (
            <MasterSkuManager masterSkus={masterSkus} adminUser={appUser} />
          )}
          {activeTab === 'master-lokasi' && (
            <MasterLokasiManager masterLokasi={masterLokasi} adminUser={appUser} />
          )}
          {activeTab === 'user' && (
            <UserManager users={users} userInvites={userInvites} adminUser={appUser} />
          )}
          {activeTab === 'audit-log' && <AuditLogView logs={auditLogs} />}
        </main>
      </div>
    </div>
  );
}
