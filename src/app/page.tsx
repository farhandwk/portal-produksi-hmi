"use client";

import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import {
  Factory,
  Menu,
  X,
  ClipboardCheck,
  User,
  Package,
  Boxes,
  Clock,
  ShieldCheck,
  UserCog,
} from 'lucide-react';

type StationData = {
  table_number: number;
  status: string;
  updated_at: string;
  master_operators: { operator_name: string } | null;
  master_leaders: { leader_name: string } | null;
  master_qc: { qc_name: string } | null;
  master_parts: { part_number: string; part_name: string; part_type: string | null } | null;
};

type LogEntry = {
  id: string;
  qty: number;
  status: string;
  created_at: string;
  master_parts: { part_name: string; part_type: string | null } | null;
};

export default function PortalProduksiPage() {
  const [selectedTable, setSelectedTable] = useState<number>(1);
  const [availableTables, setAvailableTables] = useState<number[]>([1, 2, 3]);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);

  const [station, setStation] = useState<StationData | null>(null);
  const [totalQty, setTotalQty] = useState<number>(0);
  const [totalBox, setTotalBox] = useState<number>(0);
  const [recentLogs, setRecentLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Batas awal hari ini dalam WIB (UTC+7) untuk kalkulasi Jumlah FG harian
  const getStartOfTodayWIB = () => {
    const now = new Date();
    const wibOffset = 7 * 60 * 60 * 1000;
    const wibNow = new Date(now.getTime() + wibOffset);
    wibNow.setUTCHours(0, 0, 0, 0);
    return new Date(wibNow.getTime() - wibOffset).toISOString();
  };

  const fetchStationAndSummary = useCallback(async (tableNo: number) => {
    setLoading(true);

    // 1. Ambil daftar semua meja yang terdaftar di hmi_stations
    const { data: allStations } = await supabase
      .from('hmi_stations')
      .select('table_number')
      .order('table_number', { ascending: true });

    if (allStations && allStations.length > 0) {
      const nums = Array.from(new Set([1, ...allStations.map((s) => s.table_number)]));
      setAvailableTables(nums);
    }

    // 2. Ambil state meja yang dipilih
    const { data: stationRow } = await supabase
      .from('hmi_stations')
      .select(`
        table_number,
        status,
        updated_at,
        master_operators ( operator_name ),
        master_leaders ( leader_name ),
        master_qc ( qc_name ),
        master_parts ( part_number, part_name, part_type )
      `)
      .eq('table_number', tableNo)
      .maybeSingle();

    setStation((stationRow as unknown as StationData) || null);

    // 3. Ambil log hari ini (WIB) untuk menghitung Jumlah FG & Box pada meja terpilih
    const startToday = getStartOfTodayWIB();
    const { data: logsToday } = await supabase
      .from('hmi_production_logs')
      .select(`
        id,
        qty,
        status,
        created_at,
        master_parts ( part_name, part_type )
      `)
      .eq('table_number', tableNo)
      .gte('created_at', startToday)
      .order('created_at', { ascending: false });

    if (logsToday) {
      const sumPcs = logsToday.reduce((acc, row) => acc + (row.qty || 0), 0);
      setTotalQty(sumPcs);
      setTotalBox(logsToday.length);
      setRecentLogs((logsToday.slice(0, 5) as unknown as LogEntry[]) || []);
    } else {
      setTotalQty(0);
      setTotalBox(0);
      setRecentLogs([]);
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    fetchStationAndSummary(selectedTable);

    // Subscribe Realtime untuk perubahan status meja maupun masuknya lot baru
    const channel = supabase
      .channel(`portal-meja-${selectedTable}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'hmi_stations', filter: `table_number=eq.${selectedTable}` },
        () => fetchStationAndSummary(selectedTable)
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'hmi_production_logs', filter: `table_number=eq.${selectedTable}` },
        () => fetchStationAndSummary(selectedTable)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedTable, fetchStationAndSummary]);

  // Format waktu WIB sesuai mockup: "09:41:32 • 25 Nov 2026"
  const formatWaktuWIB = (isoString?: string) => {
    if (!isoString) return 'Belum ada aktivitas';
    const date = new Date(isoString);
    const jam = date.toLocaleTimeString('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).replace(/\./g, ':');

    const tanggal = date.toLocaleDateString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    return `${jam} • ${tanggal}`;
  };

  // Cek apakah meja masih aktif (transaksi terakhir < 60 menit)
  const isStationActive = () => {
    if (!station?.updated_at) return false;
    const diffMinutes = (Date.now() - new Date(station.updated_at).getTime()) / 60000;
    return diffMinutes <= 60;
  };

  const partDisplay = station?.master_parts
    ? `${station.master_parts.part_name}${
        station.master_parts.part_type && station.master_parts.part_type !== 'STANDARD'
          ? ` (${station.master_parts.part_type})`
          : ''
      }`
    : '-';

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col items-center">
      {/* Container Utama */}
      <div className="w-full max-w-md min-h-screen bg-white shadow-sm flex flex-col relative">
        {/* Top Navbar */}
        <header className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-white sticky top-0 z-20">
          <div className="flex items-center gap-3.5">
            <div className="p-2 bg-slate-900 text-white rounded-lg">
              <Factory className="w-5 h-5" />
            </div>
            <div className="h-7 w-[1px] bg-slate-300" />
            <div>
              <h1 className="text-base font-bold leading-tight text-slate-900">
                Portal Produksi
              </h1>
              <p className="text-xs text-slate-500 font-medium">Plating</p>
            </div>
          </div>

          <button
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Pilih Nomor Meja"
            className="p-2 rounded-lg hover:bg-slate-100 active:bg-slate-200 transition-colors"
          >
            {menuOpen ? <X className="w-6 h-6 text-slate-800" /> : <Menu className="w-6 h-6 text-slate-800" />}
          </button>
        </header>

        {/* Drawer Pemilih Meja HMI */}
        {menuOpen && (
          <div className="absolute top-[69px] left-0 right-0 bg-white border-b border-slate-200 shadow-lg z-30 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
              Pilih Terminal Meja HMI
            </p>
            <div className="grid grid-cols-3 gap-2">
              {availableTables.map((num) => (
                <button
                  key={num}
                  onClick={() => {
                    setSelectedTable(num);
                    setMenuOpen(false);
                  }}
                  className={`py-2.5 px-3 rounded-xl text-sm font-bold border transition-all ${
                    selectedTable === num
                      ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Meja {num}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Konten Utama */}
        <main className="flex-1 px-5 py-7 flex flex-col items-center">
          {/* Ikon Clipboard */}
          <div className="w-16 h-16 rounded-2xl bg-slate-100 border border-slate-200/80 flex items-center justify-center mb-4">
            <ClipboardCheck className="w-8 h-8 text-slate-800 stroke-[2]" />
          </div>

          <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight mb-2.5">
            Final Check
          </h2>

          {/* Badge Status */}
          {isStationActive() ? (
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold mb-7">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Aktif
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-bold mb-7">
              <span className="w-2 h-2 rounded-full bg-slate-400" />
              Standby
            </div>
          )}

          {/* Kartu Ringkasan Meja (Sesuai Mockup) */}
          <div className="w-full rounded-2xl border border-slate-200 bg-white shadow-sm divide-y divide-slate-100 overflow-hidden">
            {/* Baris 1: Nomor Meja */}
            <div className="flex items-center justify-between px-4 py-3.5">
              <div className="flex items-center gap-3 text-slate-600">
                <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700 font-bold text-xs">
                  #
                </div>
                <span className="text-sm font-medium">Nomor Meja</span>
              </div>
              <span className="text-base font-extrabold text-slate-900">
                {selectedTable}
              </span>
            </div>

            {/* Baris 2: Nama Operator */}
            <div className="flex items-center justify-between px-4 py-3.5">
              <div className="flex items-center gap-3 text-slate-600">
                <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
                  <User className="w-4 h-4" />
                </div>
                <span className="text-sm font-medium">Nama Operator</span>
              </div>
              <span className="text-base font-bold text-slate-900 text-right">
                {loading ? '...' : station?.master_operators?.operator_name || 'Belum Login'}
              </span>
            </div>

            {/* Baris 3: Part */}
            <div className="flex items-center justify-between px-4 py-3.5">
              <div className="flex items-center gap-3 text-slate-600">
                <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
                  <Package className="w-4 h-4" />
                </div>
                <span className="text-sm font-medium">Part</span>
              </div>
              <span className="text-base font-bold text-slate-900 text-right max-w-[180px] truncate">
                {loading ? '...' : partDisplay}
              </span>
            </div>

            {/* Baris 4: Jumlah FG */}
            <div className="flex items-center justify-between px-4 py-3.5 bg-slate-50/60">
              <div className="flex items-center gap-3 text-slate-600">
                <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
                  <Boxes className="w-4 h-4" />
                </div>
                <span className="text-sm font-medium">Jumlah FG</span>
              </div>
              <span className="text-base font-extrabold text-slate-900">
                {loading ? '...' : `${totalQty.toLocaleString('id-ID')} (${totalBox} box)`}
              </span>
            </div>
          </div>

          {/* Info Petugas Pendamping (Leader & QC Terkunci) */}
          {station && (
            <div className="w-full grid grid-cols-2 gap-2.5 mt-3">
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2.5">
                <UserCog className="w-4 h-4 text-slate-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase font-semibold text-slate-400">Leader</p>
                  <p className="text-xs font-bold text-slate-800 truncate">
                    {station.master_leaders?.leader_name || '-'}
                  </p>
                </div>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase font-semibold text-slate-400">QC Check</p>
                  <p className="text-xs font-bold text-slate-800 truncate">
                    {station.master_qc?.qc_name || '-'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Timestamp Pembaruan Terakhir */}
          <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-6">
            <Clock className="w-3.5 h-3.5" />
            <span>Terakhir diperbarui: {formatWaktuWIB(station?.updated_at)}</span>
          </div>

          {/* Riwayat 5 Lot Terakhir Hari Ini */}
          {recentLogs.length > 0 && (
            <div className="w-full mt-8 pt-5 border-t border-slate-100">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                5 Transaksi Lot Terakhir (Hari Ini)
              </p>
              <div className="space-y-2">
                {recentLogs.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-800">
                        {item.master_parts?.part_name || '-'}
                      </p>
                      <p className="text-slate-400">
                        {new Date(item.created_at).toLocaleTimeString('id-ID', {
                          timeZone: 'Asia/Jakarta',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })} WIB
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                      +{item.qty} PCS
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}