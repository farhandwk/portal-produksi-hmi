"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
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
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type StationData = {
  table_number: number;
  part_id: string | null;
  status: string;
  hmi_mode?: string | null;
  updated_at: string;
  last_seen_at?: string | null;
  master_operators: { operator_name: string } | null;
  master_leaders: { leader_name: string } | null;
  master_qc: { qc_name: string } | null;
  master_parts: {
    part_number: string;
    part_name: string;
    part_type: string | null;
  } | null;
};

type LogEntry = {
  id: string;
  part_id: string;
  qty: number;
  status: string;
  created_at: string;
  master_operators: { operator_name: string } | null;
  master_leaders: { leader_name: string } | null;
  master_qc: { qc_name: string } | null;
  master_parts: {
    part_number: string;
    part_name: string;
    part_type: string | null;
  } | null;
};

type PartTypeSummary = {
  partType: string;
  partNumber: string;
  totalQty: number;
  totalBox: number;
};

type CategoryGroup = {
  categoryName: string;
  items: PartTypeSummary[];
};

function getStartOfTodayWIB() {
  const now = new Date();
  const wibOffset = 7 * 60 * 60 * 1000;
  const wibNow = new Date(now.getTime() + wibOffset);
  wibNow.setUTCHours(0, 0, 0, 0);
  return new Date(wibNow.getTime() - wibOffset).toISOString();
}

export default function PortalProduksiPage() {
  const [selectedTable, setSelectedTable] = useState<number>(1);
  const [availableTables, setAvailableTables] = useState<number[]>([1, 2, 3]);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);

  const [station, setStation] = useState<StationData | null>(null);
  const [activePartQty, setActivePartQty] = useState<number>(0);
  const [activePartBox, setActivePartBox] = useState<number>(0);
  const [groupedRecap, setGroupedRecap] = useState<CategoryGroup[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchStationAndSummary = useCallback(async (tableNo: number) => {
    setLoading(true);
    setLoadError(null);

    try {
      // 1. Ambil daftar meja yang tersedia.
      const { data: allStations, error: stationsError } = await supabase
        .from("hmi_stations")
        .select("table_number")
        .order("table_number", { ascending: true });

      if (stationsError) throw stationsError;

      if (allStations && allStations.length > 0) {
        const nums = Array.from(
          new Set([1, ...allStations.map((s) => s.table_number)])
        );
        setAvailableTables(nums);
      }

      // 2. Ambil state meja terpilih dari hmi_stations.
      const { data: stationRow, error: stationError } = await supabase
        .from("hmi_stations")
        .select(`
          table_number,
          part_id,
          status,
          hmi_mode,
          updated_at,
          last_seen_at,
          master_operators ( operator_name ),
          master_leaders ( leader_name ),
          master_qc ( qc_name ),
          master_parts ( part_number, part_name, part_type )
        `)
        .eq("table_number", tableNo)
        .maybeSingle();

      if (stationError) throw stationError;

      // 3. Ambil seluruh log berstatus OK hari ini (WIB) untuk meja terpilih.
      const startToday = getStartOfTodayWIB();
      const { data: logsToday, error: logsError } = await supabase
        .from("hmi_production_logs")
        .select(`
          id,
          part_id,
          qty,
          status,
          created_at,
          master_operators ( operator_name ),
          master_leaders ( leader_name ),
          master_qc ( qc_name ),
          master_parts ( part_number, part_name, part_type )
        `)
        .eq("table_number", tableNo)
        .eq("status", "OK")
        .gte("created_at", startToday)
        .order("created_at", { ascending: false });

      if (logsError) throw logsError;

      const typedLogs = (logsToday as unknown as LogEntry[]) || [];

      // State meja saat ini bersumber dari hmi_stations.
      // Fallback ke log terbaru hanya bila baris station memang belum tersedia.
      let currentStation: StationData | null = null;
      if (stationRow) {
        currentStation = stationRow as unknown as StationData;
      } else if (typedLogs.length > 0) {
        const latest = typedLogs[0];
        currentStation = {
          table_number: tableNo,
          part_id: latest.part_id,
          status: "AKTIF",
          hmi_mode: "ON",
          updated_at: latest.created_at,
          master_operators: latest.master_operators,
          master_leaders: latest.master_leaders,
          master_qc: latest.master_qc,
          master_parts: latest.master_parts,
        };
      }
      setStation(currentStation);

      // 4. Hitung jumlah FG khusus part_type yang sedang aktif di meja ini.
      const activeType =
        currentStation?.master_parts?.part_type ||
        currentStation?.master_parts?.part_name ||
        null;

      if (activeType) {
        const matchingLogs = typedLogs.filter((log) => {
          const logType =
            log.master_parts?.part_type || log.master_parts?.part_name;
          return logType === activeType;
        });
        setActivePartQty(
          matchingLogs.reduce((acc, row) => acc + (row.qty || 0), 0)
        );
        setActivePartBox(matchingLogs.length);
      } else {
        setActivePartQty(0);
        setActivePartBox(0);
      }

      // 5. Kelompokkan rekap harian berdasarkan part_name dan part_type.
      const categoryMap = new Map<string, Map<string, PartTypeSummary>>();

      for (const log of typedLogs) {
        const catName = log.master_parts?.part_name || "Lainnya";
        const typeName = log.master_parts?.part_type || catName;
        const partNum = log.master_parts?.part_number || "-";

        if (!categoryMap.has(catName)) {
          categoryMap.set(catName, new Map());
        }
        const typeMap = categoryMap.get(catName)!;

        if (!typeMap.has(typeName)) {
          typeMap.set(typeName, {
            partType: typeName,
            partNumber: partNum,
            totalQty: 0,
            totalBox: 0,
          });
        }

        const entry = typeMap.get(typeName)!;
        entry.totalQty += log.qty || 0;
        entry.totalBox += 1;
      }

      const sortedGroups: CategoryGroup[] = Array.from(categoryMap.entries())
        .sort(([catA], [catB]) => catA.localeCompare(catB, "id-ID"))
        .map(([categoryName, typeMap]) => ({
          categoryName,
          items: Array.from(typeMap.values()).sort((a, b) =>
            a.partType.localeCompare(b.partType, "id-ID")
          ),
        }));

      setGroupedRecap(sortedGroups);
    } catch (error) {
      console.error("Gagal memuat data dashboard:", error);
      setLoadError("Data meja gagal dimuat. Periksa koneksi atau izin Supabase.");
      setStation(null);
      setActivePartQty(0);
      setActivePartBox(0);
      setGroupedRecap([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchStationAndSummary(selectedTable);

    const channel = supabase
      .channel(`portal-meja-${selectedTable}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "hmi_stations",
          filter: `table_number=eq.${selectedTable}`,
        },
        () => void fetchStationAndSummary(selectedTable)
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "hmi_production_logs",
          filter: `table_number=eq.${selectedTable}`,
        },
        () => void fetchStationAndSummary(selectedTable)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [selectedTable, fetchStationAndSummary]);

  const formatWaktuWIB = (isoString?: string | null) => {
    if (!isoString) return "Belum ada aktivitas";

    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return "Waktu tidak tersedia";

    const jam = date
      .toLocaleTimeString("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      })
      .replace(/\./g, ":");

    const tanggal = date.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    return `${jam} • ${tanggal}`;
  };

  const isStationActive = () => {
    if (
      !station?.updated_at ||
      station.hmi_mode === "OFF" ||
      station.status !== "AKTIF"
    ) {
      return false;
    }

    const diffMinutes =
      (Date.now() - new Date(station.updated_at).getTime()) / 60000;
    return diffMinutes <= 60;
  };

  const isHmiOff = station?.hmi_mode === "OFF";
  const partDisplay =
    station?.master_parts?.part_type ||
    station?.master_parts?.part_name ||
    "-";

  return (
    <div className="min-h-screen bg-muted/40 text-foreground flex flex-col items-center font-sans">
      <div className="w-full max-w-md min-h-screen bg-background shadow-sm flex flex-col relative border-x border-border">
        {/* Top Navbar */}
        <header className="flex items-center justify-between px-5 py-4 border-b border-border bg-background sticky top-0 z-20">
          <div className="flex items-center gap-3.5">
            <div className="p-2 bg-primary text-primary-foreground rounded-lg">
              <Factory className="w-5 h-5" />
            </div>
            <div className="h-7 w-px bg-border" />
            <div>
              <h1 className="text-base font-bold leading-tight text-foreground font-heading">
                Portal Produksi
              </h1>
              <p className="text-xs text-muted-foreground font-medium">Plating</p>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label="Pilih Nomor Meja"
            aria-expanded={menuOpen}
          >
            {menuOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </Button>
        </header>

        {/* Drawer Pemilih Meja HMI */}
        {menuOpen && (
          <div className="absolute top-[69px] left-0 right-0 bg-popover text-popover-foreground border-b border-border shadow-lg z-30 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
              Pilih Terminal Meja HMI
            </p>
            <div className="grid grid-cols-3 gap-2">
              {availableTables.map((num) => (
                <Button
                  key={num}
                  type="button"
                  size="sm"
                  variant={selectedTable === num ? "default" : "outline"}
                  onClick={() => {
                    setSelectedTable(num);
                    setMenuOpen(false);
                  }}
                  className="w-full"
                >
                  Meja {num}
                </Button>
              ))}
            </div>
          </div>
        )}

        {/* Konten Utama */}
        <main className="flex-1 px-5 py-7 flex flex-col items-center">
          <div className="w-16 h-16 rounded-2xl bg-muted border border-border flex items-center justify-center mb-4">
            <ClipboardCheck className="w-8 h-8 text-foreground stroke-[2]" />
          </div>

          <h2 className="text-2xl font-extrabold text-foreground tracking-tight mb-2.5 font-heading">
            Final Check
          </h2>

          {loading ? (
            <Badge variant="secondary" className="mb-7">
              Memuat status...
            </Badge>
          ) : isHmiOff ? (
            <Badge variant="destructive" className="mb-7">
              HMI Offline
            </Badge>
          ) : isStationActive() ? (
            <Badge className="mb-7 border-transparent bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
              <span className="mr-1.5 h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Aktif
            </Badge>
          ) : (
            <Badge variant="secondary" className="mb-7">
              <span className="mr-1.5 h-2 w-2 rounded-full bg-muted-foreground" />
              Standby
            </Badge>
          )}

          {loadError && (
            <div className="w-full mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
              <p>{loadError}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => void fetchStationAndSummary(selectedTable)}
              >
                Coba lagi
              </Button>
            </div>
          )}

          {/* Kartu Ringkasan Meja */}
          <Card className="w-full rounded-2xl py-0 gap-0 shadow-sm">
            <CardContent className="p-0">
              <div className="divide-y divide-border overflow-hidden rounded-2xl">
                <div className="flex items-center justify-between px-4 py-3.5">
                  <div className="flex items-center gap-3 text-muted-foreground">
                    <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center text-foreground font-bold text-xs">
                      #
                    </div>
                    <span className="text-sm font-medium">Nomor Meja</span>
                  </div>
                  <span className="text-base font-extrabold text-foreground">
                    {selectedTable}
                  </span>
                </div>

                <div className="flex items-center justify-between px-4 py-3.5">
                  <div className="flex items-center gap-3 text-muted-foreground">
                    <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center text-foreground">
                      <User className="w-4 h-4" />
                    </div>
                    <span className="text-sm font-medium">Nama Operator</span>
                  </div>
                  <span className="text-sm font-bold text-foreground text-right">
                    {loading
                      ? "..."
                      : station?.master_operators?.operator_name || "Belum Login"}
                  </span>
                </div>

                <div className="flex items-center justify-between px-4 py-3.5">
                  <div className="flex items-center gap-3 text-muted-foreground">
                    <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center text-foreground">
                      <Package className="w-4 h-4" />
                    </div>
                    <span className="text-sm font-medium">Part</span>
                  </div>
                  <span className="text-sm font-bold text-foreground text-right max-w-[180px] truncate">
                    {loading ? "..." : partDisplay}
                  </span>
                </div>

                <div className="flex items-center justify-between px-4 py-3.5 bg-muted/40">
                  <div className="flex items-center gap-3 text-muted-foreground">
                    <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center text-foreground">
                      <Boxes className="w-4 h-4" />
                    </div>
                    <span className="text-sm font-medium">Jumlah FG</span>
                  </div>
                  <span className="text-base font-extrabold text-foreground">
                    {loading
                      ? "..."
                      : `${activePartQty.toLocaleString("id-ID")} (${activePartBox} box)`}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Info Leader & QC */}
          {station && (
            <div className="w-full grid grid-cols-2 gap-2.5 mt-3">
              <Card className="rounded-xl py-0 gap-0 shadow-none bg-muted/40">
                <CardContent className="px-3.5 py-2.5 flex items-center gap-2.5">
                  <UserCog className="w-4 h-4 text-muted-foreground shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase font-semibold text-muted-foreground">
                      Leader
                    </p>
                    <p className="text-xs font-bold text-foreground truncate">
                      {station.master_leaders?.leader_name || "-"}
                    </p>
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-xl py-0 gap-0 shadow-none bg-muted/40">
                <CardContent className="px-3.5 py-2.5 flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-muted-foreground shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase font-semibold text-muted-foreground">
                      QC Check
                    </p>
                    <p className="text-xs font-bold text-foreground truncate">
                      {station.master_qc?.qc_name || "-"}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Timestamp Pembaruan Terakhir */}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-6">
            <Clock className="w-3.5 h-3.5" />
            <span>
              Terakhir diperbarui: {formatWaktuWIB(station?.updated_at)}
            </span>
          </div>

          {/* Rekap Output Hari Ini */}
          {groupedRecap.length > 0 && (
            <div className="w-full mt-8 pt-5 border-t border-border">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">
                Rekap Output Hari Ini (Per Material)
              </p>

              <div className="space-y-4">
                {groupedRecap.map((group) => (
                  <Card
                    key={group.categoryName}
                    className="rounded-xl py-0 gap-0 shadow-none overflow-hidden"
                  >
                    <div className="px-3.5 py-2 bg-muted/70 border-b border-border flex items-center justify-between">
                      <span className="text-[11px] font-extrabold uppercase tracking-wide text-foreground">
                        {group.categoryName}
                      </span>
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        {group.items.length} tipe
                      </span>
                    </div>

                    <CardContent className="p-0 divide-y divide-border/70">
                      {group.items.map((item) => {
                        const isCurrentlyActive = item.partType === partDisplay;

                        return (
                          <div
                            key={item.partType}
                            className={`flex items-center justify-between px-3.5 py-2.5 text-xs ${
                              isCurrentlyActive ? "bg-primary/5" : "bg-card"
                            }`}
                          >
                            <div className="min-w-0 pr-2">
                              <div className="flex items-center gap-1.5">
                                <p className="font-bold text-foreground truncate">
                                  {item.partType}
                                </p>
                                {isCurrentlyActive && (
                                  <Badge
                                    variant="secondary"
                                    className="px-1.5 py-0 text-[9px] font-bold shrink-0"
                                  >
                                    AKTIF
                                  </Badge>
                                )}
                              </div>
                              <p className="text-[11px] font-mono text-muted-foreground">
                                {item.partNumber}
                              </p>
                            </div>

                            <Badge
                              variant="default"
                              className="px-2.5 py-1 rounded-full whitespace-nowrap"
                            >
                              {item.totalQty.toLocaleString("id-ID")} ({item.totalBox} box)
                            </Badge>
                          </div>
                        );
                      })}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
