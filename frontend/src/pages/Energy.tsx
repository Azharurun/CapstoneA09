import { useState } from "react";
import { EnergyPeriod, fetchEnergy, fetchEnergyRealtime } from "../data/energy";
import { downloadCsv } from "../data/historyTable";
import { useNow } from "../hooks/useNow";
import { useQuery } from "../hooks/useQuery";
import { useRealtime } from "../hooks/useRealtime";
import { useRoom } from "../hooks/useRoom";
import { useRoomTelemetry } from "../hooks/useRoomTelemetry";
import { useVisibilityInterval } from "../hooks/useVisibilityInterval";
import { CONFIG } from "../lib/config";
import {
  agoText,
  fmtDateTime,
  hourRange,
  monthLabel,
  MONTHS_SHORT,
  parseLocal,
  todayLocal,
  weekRange,
} from "../lib/time";
import type { EnergyBucket } from "../types/database";

// >>> UBAH MANUAL: batas frekuensi dan tegangan yang dianggap "Stabil/Normal".
const FREQ_OK = { min: 49.5, max: 50.5 };
const VOLT_OK = { min: 198, max: 242 };

type ViewPeriod = "realtime" | EnergyPeriod;

const periodLabel = (p: EnergyPeriod, r: EnergyBucket, i: number) => {
  if (p === "hour") {
    const { d, mo, y } = parseLocal(r.bucket_local);
    const dateStr = `${String(d).padStart(2, "0")} ${MONTHS_SHORT[mo - 1]} ${y}`;
    return `${dateStr}, ${hourRange(r.bucket_local)}`;
  }
  return p === "week"
    ? weekRange(r.bucket_local)
    : monthLabel(r.bucket_local) + (i === 0 ? " (Berjalan)" : "");
};

export default function Energy() {
  const { rooms, room, setRoomId } = useRoom();
  const [period, setPeriod] = useState<ViewPeriod>("realtime");
  const now = useNow(10000);
  const bucketPeriod: EnergyPeriod = period === "realtime" ? "hour" : period;
  const { latest: L, latestError, reloadLatest } = useRoomTelemetry();
  const rows = useQuery(
    () => fetchEnergy(room.room_id, bucketPeriod),
    [room.room_id, bucketPeriod],
    {
      key: `energy_bucket:${room.room_id}:${bucketPeriod}`,
      staleTimeMs: bucketPeriod === "hour" ? 20_000 : 5 * 60_000,
    },
  );
  const realtime = useQuery(
    () => fetchEnergyRealtime(room.room_id, 50),
    [room.room_id],
    { key: `energy_rt:${room.room_id}`, staleTimeMs: 8_000 },
  );
  const reloadAll = () => {
    void realtime.reload();
    void rows.reload();
    void reloadLatest();
  };
  useRealtime(["energy_read"], room.room_id, reloadAll, { event: "INSERT" });

  // Polling otomatis saat tab terlihat: 10 dtk untuk mode realtime, 60 dtk untuk agregasi.
  useVisibilityInterval(reloadAll, period === "realtime" ? 10_000 : 60_000);

  const data = rows.data ?? [];
  const rtRows = realtime.data ?? [];
  const latestRead = rtRows[0];
  const first = data[0];
  const latestTime = latestRead?.measured_at ?? L?.power_at ?? null;
  const fresh = !latestTime
    ? false
    : (now - Date.parse(latestTime)) / 1000 <= CONFIG.staleSeconds;

  // Kartu ringkasan menyesuaikan periode, dengan pembacaan realtime setiap 10 detik untuk daya, tegangan, arus, dan frekuensi.
  let totalLabel = "TOTAL ENERGI",
    totalVal = "—",
    totalSub = "Akumulasi energi hari ini";
  let powerLabel = "DAYA AKTIF REALTIME",
    powerVal = "—",
    powerSub = "belum ada data";
  if (period === "realtime" || period === "hour") {
    const sum = data.reduce((a, r) => a + Number(r.energy_kwh), 0);
    totalVal = data.length
      ? `${sum.toFixed(2)} kWh`
      : latestRead
        ? `${Number(latestRead.energy_kwh).toFixed(2)} kWh`
        : "—";
    const activeW = latestRead?.active_power_w ?? L?.active_power_w ?? null;
    powerVal =
      activeW != null ? `${(Number(activeW) / 1000).toFixed(2)} kW` : "—";
    powerSub =
      activeW != null
        ? `${Math.round(Number(activeW))} W • ${latestTime ? fmtDateTime(latestTime) : "Realtime 10 dtk"}`
        : "belum ada data";
  } else {
    totalLabel =
      period === "week" ? "TOTAL ENERGI MINGGUAN" : "TOTAL ENERGI BULANAN";
    totalVal = first ? `${Number(first.energy_kwh).toFixed(1)} kWh` : "—";
    totalSub = period === "week" ? "Minggu berjalan" : "Bulan berjalan";
    powerLabel = "RATA-RATA DAYA AKTIF";
    powerVal = first
      ? `${(Number(first.active_power_w) / 1000).toFixed(2)} kW`
      : "—";
    powerSub = "Rata-rata pada periode berjalan";
  }

  const voltage = latestRead
    ? Number(latestRead.voltage_v)
    : first
      ? Number(first.voltage_v)
      : null;
  const voltageOk =
    voltage != null && voltage >= VOLT_OK.min && voltage <= VOLT_OK.max;
  const current = latestRead
    ? Number(latestRead.current_a)
    : first
      ? Number(first.current_a)
      : null;
  const freq = latestRead
    ? Number(latestRead.frequency_hz)
    : first
      ? Number(first.frequency_hz)
      : null;
  const freqOk = freq != null && freq >= FREQ_OK.min && freq <= FREQ_OK.max;

  function onExportCsv() {
    const head = [
      "timestamp",
      "room_code",
      "voltage_v",
      "current_a",
      "frequency_hz",
      "active_power_w",
      "energy_kwh",
    ];
    let exportRows: string[][] = [];
    if (period === "realtime") {
      exportRows = rtRows.map((r) => [
        r.measured_at,
        room.room_code,
        String(r.voltage_v ?? ""),
        String(r.current_a ?? ""),
        String(r.frequency_hz ?? ""),
        String(r.active_power_w ?? ""),
        String(r.energy_kwh ?? ""),
      ]);
    } else {
      exportRows = data.map((r) => [
        r.bucket_local,
        room.room_code,
        String(r.voltage_v ?? ""),
        String(r.current_a ?? ""),
        String(r.frequency_hz ?? ""),
        String(r.active_power_w ?? ""),
        String(r.energy_kwh ?? ""),
      ]);
    }
    downloadCsv(
      `laporan_energi_${room.room_code}_${period}_${todayLocal()}.csv`,
      head,
      exportRows,
    );
  }

  return (
    <section id="energy" className="block">
      <div className="flex flex-wrap justify-between items-end gap-[14px] mb-4">
        <div>
          <h2 className="text-[16px] md:text-[18px] font-bold text-ink m-0 mb-[5px]">
            Konsumsi energi
          </h2>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            id="energyRoomSelect"
            value={room.room_id}
            onChange={(e) => setRoomId(Number(e.target.value))}
            className="border border-[#ccd6e3] bg-white rounded-lg py-[9px] px-[11px] text-xs text-ink cursor-pointer"
          >
            {rooms.map((r) => (
              <option key={r.room_id} value={r.room_id}>
                {r.room_name}
              </option>
            ))}
          </select>
          <label className="text-[10px] font-semibold text-muted">
            Opsi Riwayat:
          </label>
          <select
            id="energyPeriodSelect"
            aria-label="Filter Opsi Riwayat Pengukuran"
            value={period}
            onChange={(e) => setPeriod(e.target.value as ViewPeriod)}
            className="border border-[#ccd6e3] bg-white rounded-lg py-[9px] px-[11px] text-xs text-ink cursor-pointer"
          >
            <option value="realtime">Realtime</option>
            <option value="hour">Hari ini (per jam)</option>
            <option value="week">Minggu ini</option>
            <option value="month">Bulan ini</option>
          </select>
          <button
            className="border border-[#ccd6e3] bg-white rounded-lg py-[9px] px-[11px] text-xs text-ink font-bold cursor-pointer hover:brightness-95 transition-all"
            id="energyRefresh"
            onClick={reloadAll}
          >
            Muat ulang
          </button>
        </div>
      </div>
      {(rows.error || realtime.error || latestError) && (
        <div className="bg-[#fff5e5] text-[#815414] p-[12px_14px] rounded-[10px] text-xs my-3">
          Gagal memuat data: {rows.error ?? realtime.error ?? latestError}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-[14px] mb-4">
        <div className="bg-white border border-line rounded-[14px] p-[19px] shadow-[0_3px_10px_#1a31500a]">
          <div className="text-[10px] font-extrabold text-muted tracking-[0.5px] uppercase">
            {totalLabel}
          </div>
          <div className="text-[20px] md:text-[24px] font-extrabold my-[12px] mb-[7px] text-ink">
            {totalVal}
          </div>
          <div className="text-[10px] text-muted">{totalSub}</div>
        </div>
        <div className="bg-white border border-line rounded-[14px] p-[19px] shadow-[0_3px_10px_#1a31500a]">
          <div className="text-[10px] font-extrabold text-muted tracking-[0.5px] uppercase">
            {powerLabel}
          </div>
          <div className="text-[20px] md:text-[24px] font-extrabold my-[12px] mb-[7px] text-ink">
            {powerVal}
          </div>
          <div className="text-[10px] text-muted">{powerSub}</div>
        </div>
        <div className="bg-white border border-line rounded-[14px] p-[19px] shadow-[0_3px_10px_#1a31500a]">
          <div className="text-[10px] font-extrabold text-muted tracking-[0.5px] uppercase">
            TEGANGAN LISTRIK
          </div>
          <div
            className={`text-[20px] md:text-[24px] font-extrabold my-[12px] mb-[7px] ${
              voltage == null || voltageOk ? "text-ink" : "text-warn"
            }`}
          >
            {voltage != null ? `${voltage.toFixed(1)} V` : "—"}
          </div>
          <div className="text-[10px] text-muted">
            {voltage == null
              ? "belum ada data"
              : `Tiap 10 dtk • ${voltageOk ? "Normal" : "Di luar rentang"}`}
          </div>
        </div>
        <div className="bg-white border border-line rounded-[14px] p-[19px] shadow-[0_3px_10px_#1a31500a]">
          <div className="text-[10px] font-extrabold text-muted tracking-[0.5px] uppercase">
            PENGGUNAAN ARUS
          </div>
          <div className="text-[20px] md:text-[24px] font-extrabold my-[12px] mb-[7px] text-blue">
            {current != null ? `${current.toFixed(2)} A` : "—"}
          </div>
          <div className="text-[10px] text-muted">
            {current == null
              ? "belum ada data"
              : `Tiap 10 dtk • ${agoText(latestTime, now)}`}
          </div>
        </div>
        <div className="bg-white border border-line rounded-[14px] p-[19px] shadow-[0_3px_10px_#1a31500a]">
          <div className="text-[10px] font-extrabold text-muted tracking-[0.5px] uppercase">
            FREKUENSI LISTRIK
          </div>
          <div
            className={`text-[20px] md:text-[24px] font-extrabold my-[12px] mb-[7px] ${
              freq == null || freqOk ? "text-teal" : "text-warn"
            }`}
          >
            {freq != null ? `${freq.toFixed(1)} Hz` : "—"}
          </div>
          <div className="text-[10px] text-muted">
            {freq == null
              ? "belum ada data"
              : `Tiap 10 dtk • ${freqOk ? "Stabil" : "Di luar rentang"}`}
          </div>
        </div>
        <div className="bg-white border border-line rounded-[14px] p-[19px] shadow-[0_3px_10px_#1a31500a]">
          <div className="text-[10px] font-extrabold text-muted tracking-[0.5px] uppercase">
            KUALITAS DATA
          </div>
          <div className="text-[18px] md:text-[22px] font-extrabold my-[12px] mb-[7px] text-ink">
            {!latestTime ? "Belum ada data" : fresh ? "Valid" : "Kedaluwarsa"}
          </div>
          <div className="text-[10px] text-muted">
            terakhir diterima {agoText(latestTime, now)}
          </div>
        </div>
      </div>

      <div className="bg-white border border-line rounded-[14px] p-[19px] shadow-[0_3px_10px_#1a31500a]">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-[6px]">
          <div>
            <div className="text-[14px] md:text-[16px] font-bold text-ink">
              {period === "realtime"
                ? "Tabel pengukuran realtime"
                : "Riwayat pengukuran"}
            </div>
            <div className="text-xs text-muted">
              {period === "realtime"
                ? "Data pembacaan langsung dari sensor PZEM-004T"
                : `Agregasi data energi (${period === "hour" ? "per jam" : period === "week" ? "per minggu" : "per bulan"})`}
            </div>
          </div>
          <button
            type="button"
            onClick={onExportCsv}
            disabled={
              period === "realtime" ? rtRows.length === 0 : data.length === 0
            }
            className="border border-[#ccd6e3] bg-white rounded-lg py-1.5 px-3 text-xs text-ink font-semibold cursor-pointer hover:bg-[#f8fafc] disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-1.5"
          >
            <svg
              className="w-3.5 h-3.5 text-muted"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
              />
            </svg>
            <span>Ekspor CSV</span>
          </button>
        </div>
        <div className="overflow-x-auto rounded-xl border border-line bg-white mt-3">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#f7f9fc]">
                <th
                  id="thEnergyPeriod"
                  className="py-3 px-[13px] border-b border-[#edf1f6] text-left whitespace-nowrap text-[10px] text-muted uppercase tracking-[0.4px]"
                >
                  Waktu / Periode
                </th>
                <th className="py-3 px-[13px] border-b border-[#edf1f6] text-left whitespace-nowrap text-[10px] text-muted uppercase tracking-[0.4px]">
                  Tegangan
                </th>
                <th className="py-3 px-[13px] border-b border-[#edf1f6] text-left whitespace-nowrap text-[10px] text-muted uppercase tracking-[0.4px]">
                  Arus
                </th>
                <th className="py-3 px-[13px] border-b border-[#edf1f6] text-left whitespace-nowrap text-[10px] text-muted uppercase tracking-[0.4px]">
                  Frekuensi
                </th>
                <th className="py-3 px-[13px] border-b border-[#edf1f6] text-left whitespace-nowrap text-[10px] text-muted uppercase tracking-[0.4px]">
                  Daya aktif
                </th>
                <th className="py-3 px-[13px] border-b border-[#edf1f6] text-left whitespace-nowrap text-[10px] text-muted uppercase tracking-[0.4px]">
                  Energi
                </th>
              </tr>
            </thead>
            <tbody id="energyTableBody">
              {period === "realtime"
                ? rtRows.slice(0, 50).map((r, i) => (
                    <tr
                      key={r.reading_id ?? `${r.measured_at}-${i}`}
                      className="hover:bg-[#f8fafd] transition-colors border-b border-[#edf1f6] last:border-b-0"
                    >
                      <td className="py-3 px-[13px] whitespace-nowrap">
                        {fmtDateTime(r.measured_at)}
                      </td>
                      <td className="py-3 px-[13px] whitespace-nowrap">
                        {Number(r.voltage_v).toFixed(1)} V
                      </td>
                      <td className="py-3 px-[13px] whitespace-nowrap">
                        {Number(r.current_a).toFixed(2)} A
                      </td>
                      <td className="py-3 px-[13px] whitespace-nowrap">
                        <span className="font-bold text-teal">
                          {Number(r.frequency_hz).toFixed(1)} Hz
                        </span>
                      </td>
                      <td className="py-3 px-[13px] whitespace-nowrap">
                        {(Number(r.active_power_w) / 1000).toFixed(2)} kW (
                        {Math.round(Number(r.active_power_w))} W)
                      </td>
                      <td className="py-3 px-[13px] whitespace-nowrap">
                        {Number(r.energy_kwh).toFixed(3)} kWh
                      </td>
                    </tr>
                  ))
                : data.slice(0, 50).map((r, i) => (
                    <tr
                      key={r.bucket_local}
                      className="hover:bg-[#f8fafd] transition-colors border-b border-[#edf1f6] last:border-b-0"
                    >
                      <td className="py-3 px-[13px] whitespace-nowrap">
                        {periodLabel(bucketPeriod, r, i)}
                      </td>
                      <td className="py-3 px-[13px] whitespace-nowrap">
                        {Math.round(Number(r.voltage_v))} V
                      </td>
                      <td className="py-3 px-[13px] whitespace-nowrap">
                        {Number(r.current_a).toFixed(1)} A
                      </td>
                      <td className="py-3 px-[13px] whitespace-nowrap">
                        <span className="font-bold text-teal">
                          {Number(r.frequency_hz).toFixed(1)} Hz
                        </span>
                      </td>
                      <td className="py-3 px-[13px] whitespace-nowrap">
                        {(Number(r.active_power_w) / 1000).toFixed(2)} kW
                      </td>
                      <td className="py-3 px-[13px] whitespace-nowrap">
                        {Number(r.energy_kwh).toFixed(2)} kWh
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
        {period === "realtime" && !realtime.loading && rtRows.length === 0 && (
          <div className="p-[35px] text-center text-muted text-xs">
            Belum ada data energi realtime.
          </div>
        )}
        {period !== "realtime" && !rows.loading && data.length === 0 && (
          <div className="p-[35px] text-center text-muted text-xs">
            Belum ada data energi pada periode ini.
          </div>
        )}
      </div>
    </section>
  );
}
