import {
  fetchActiveModelName,
  fetchLatestOccupancy,
  fetchOccupancyHourly,
} from "../data/occupancy";
import { useNow } from "../hooks/useNow";
import { useQuery } from "../hooks/useQuery";
import { useRealtime } from "../hooks/useRealtime";
import { useRoom } from "../hooks/useRoom";
import { useRoomTelemetry } from "../hooks/useRoomTelemetry";
import { useVisibilityInterval } from "../hooks/useVisibilityInterval";
import { CONFIG } from "../lib/config";
import { agoText, hourRange, MONTHS_SHORT, parseLocal } from "../lib/time";
import type { OccupancyBucket } from "../types/database";
import { isGatewayStale } from "../utils/gatewayHealth";

const MAX_ROWS = 50;

function formatHourlyBucket(bucketLocal: string): string {
  const { d, mo, y } = parseLocal(bucketLocal);
  const dateStr = `${String(d).padStart(2, "0")} ${MONTHS_SHORT[mo - 1]} ${y}`;
  return `${dateStr}, ${hourRange(bucketLocal)}`;
}

function getDataQuality(
  hasValue: boolean,
  ts: string | null | undefined,
  now: number,
) {
  if (!hasValue && !ts) {
    return {
      label: "Belum ada data",
      color: "#6d7d91",
      bg: "#f1f5f9",
      sub: "belum ada data",
    };
  }
  if (!ts) {
    return {
      label: "Valid",
      color: "#168873",
      bg: "#e8f7f0",
      sub: "data tersedia",
    };
  }
  const isFresh = (now - Date.parse(ts)) / 1000 <= CONFIG.staleSeconds;
  return isFresh
    ? {
        label: "Valid",
        color: "#168873",
        bg: "#e8f7f0",
        sub: `${agoText(ts, now)}`,
      }
    : {
        label: "Kedaluwarsa",
        color: "#c98420",
        bg: "#fff5e5",
        sub: `${agoText(ts, now)}`,
      };
}

function getLuxQuality(
  hasValue: boolean,
  ts: string | null | undefined,
  isNode2Offline: boolean,
  gatewayStale: boolean,
  now: number,
) {
  if (!hasValue) {
    return {
      label: "Belum ada data",
      color: "#6d7d91",
      bg: "#f1f5f9",
      sub: "belum ada data",
      dimmed: false,
    };
  }
  if (isNode2Offline || gatewayStale) {
    return {
      label: "Data terakhir",
      color: "#6d7d91",
      bg: "#f1f5f9",
      sub: ts ? agoText(ts, now) : "perangkat offline",
      dimmed: true,
    };
  }
  return {
    label: "Valid",
    color: "#168873",
    bg: "#e8f7f0",
    sub: ts ? agoText(ts, now) : "data tersedia",
    dimmed: false,
  };
}

export default function Occupancy() {
  const { rooms, room, setRoomId } = useRoom();
  const now = useNow(5000);

  const {
    latest: envData,
    latestLoading: envLoading,
    health: healthData,
    reloadTelemetry,
    reloadLatest: reloadEnv,
  } = useRoomTelemetry();
  const latest = useQuery(
    () => fetchLatestOccupancy(room.room_id),
    [room.room_id],
    { key: `occ_latest:${room.room_id}`, staleTimeMs: 10_000 },
  );
  const history = useQuery(
    () => fetchOccupancyHourly(room.room_id, MAX_ROWS),
    [room.room_id],
    { key: `occ_hourly:${room.room_id}`, staleTimeMs: 30_000 },
  );
  const model = useQuery(fetchActiveModelName, [], {
    key: "cv_active_model",
    staleTimeMs: 10 * 60_000,
  });

  const reloadAll = () => {
    void latest.reload();
    void history.reload();
    void reloadTelemetry();
  };

  // Subscribe terpisah agar event occupancy tidak memicu refetch env, dan hanya event INSERT.
  useRealtime(
    ["occupancy"],
    room.room_id,
    () => {
      void latest.reload();
    },
    { event: "INSERT" },
  );
  useRealtime(
    ["env_read"],
    room.room_id,
    () => {
      void reloadEnv();
    },
    { event: "INSERT" },
  );

  // Polling berkala hanya saat tab terlihat untuk data deteksi & riwayat per jam.
  useVisibilityInterval(() => {
    void latest.reload();
    void history.reload();
  }, 20_000);

  const L = latest.data;
  const envTemp =
    envData?.temperature_c != null
      ? `${Math.round(envData.temperature_c)} °C`
      : "—";
  const envHumidity =
    envData?.humidity_rh != null ? `${Math.round(envData.humidity_rh)} %` : "—";
  const lightState = envData?.light_state;
  const envLux = lightState?.lux != null ? `${lightState.lux} Lux` : "Otomatis";
  const formatLightOnOff = (val: boolean | undefined) =>
    val == null ? "—" : val ? "Nyala" : "Mati";
  const lightFront = formatLightOnOff(lightState?.front);
  const lightBack = formatLightOnOff(lightState?.back);
  const lightBypass =
    lightState?.bypass == null ? "—" : lightState.bypass ? "Aktif" : "Nonaktif";
  const hasLightState =
    lightState?.front != null ||
    lightState?.back != null ||
    lightState?.bypass != null;

  const occQuality = getDataQuality(!!L, L?.detected_at, now);
  const tempQuality = getDataQuality(
    envData?.temperature_c != null,
    envData?.env_at,
    now,
  );
  const humidityQuality = getDataQuality(
    envData?.humidity_rh != null,
    envData?.env_at,
    now,
  );
  const node2Health = healthData?.find((h) => h.node === "node2");
  const isNode2Offline = healthData != null && !node2Health?.online;
  const gatewayStale =
    (!envLoading || envData != null) && isGatewayStale(envData, now);

  const luxQuality = getLuxQuality(
    lightState?.lux != null,
    lightState?.ts ?? (lightState?.lux != null ? envData?.env_at : null),
    isNode2Offline,
    gatewayStale,
    now,
  );
  const lightQuality = getDataQuality(
    hasLightState,
    lightState?.ts ?? (hasLightState ? envData?.env_at : null),
    now,
  );
  const err = latest.error ?? history.error;
  const rows = history.data ?? [];

  return (
    <section id="occupancy" className="block">
      <div className="flex flex-wrap justify-between items-end gap-[14px] mb-4">
        <div>
          <h2 className="text-[16px] md:text-[18px] font-bold text-ink m-0 mb-[5px]">
            Lingkungan
          </h2>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            id="occRoom"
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
          <button
            className="border border-[#ccd6e3] bg-white rounded-lg py-[9px] px-[11px] text-xs text-ink font-bold cursor-pointer hover:brightness-95 transition-all"
            id="occRefresh"
            onClick={reloadAll}
          >
            Muat ulang
          </button>
        </div>
      </div>
      {err && (
        <div className="bg-[#fff5e5] text-[#815414] p-[12px_14px] rounded-[10px] text-xs my-3">
          Gagal memuat data: {err}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-[14px] mb-4">
        <div className="bg-white border border-line rounded-[14px] p-[19px] shadow-[0_3px_10px_#1a31500a]">
          <div className="text-[10px] font-extrabold text-muted tracking-[0.5px] uppercase">
            JUMLAH TERBARU
          </div>
          <div className="text-[20px] md:text-[24px] font-extrabold my-[12px] mb-[7px] text-ink">
            {L ? `${L.person_count} orang` : "—"}
          </div>
        </div>

        <div className="bg-white border border-line rounded-[14px] p-3.5 sm:p-[19px] shadow-[0_3px_10px_#1a31500a]">
          <div className="text-[10px] font-extrabold text-muted tracking-[0.5px] uppercase">
            FPS
          </div>
          <div className="text-[20px] md:text-[24px] font-extrabold my-2 sm:my-[12px] mb-[5px] sm:mb-[7px] text-ink">
            {L?.inference_fps != null ? Math.round(L.inference_fps) : "—"}
          </div>
        </div>
        <div className="bg-white border border-line rounded-[14px] p-3.5 sm:p-[19px] shadow-[0_3px_10px_#1a31500a]">
          <div className="text-[10px] font-extrabold text-muted tracking-[0.5px] uppercase">
            KUALITAS DATA
          </div>
          <div
            className="text-[18px] md:text-[18px] md:text-[22px] font-extrabold my-2 sm:my-[12px] mb-[5px] sm:mb-[7px]"
            style={{ color: occQuality.color }}
          >
            {occQuality.label}
          </div>
          <div className="text-[10px] text-muted">{occQuality.sub}</div>
        </div>
      </div>

      {/* Ringkasan Kondisi Lingkungan Ruangan */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-[14px] mb-4">
        <div className="bg-white border border-line rounded-[14px] p-3.5 sm:p-[19px] shadow-[0_3px_10px_#1a31500a]">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] font-extrabold text-muted tracking-[0.5px] uppercase">
              SUHU RUANGAN (SHT31)
            </div>
            <span
              className="inline-block py-0.5 px-2 rounded-full font-bold text-[10px] shrink-0"
              style={{
                backgroundColor: tempQuality.bg,
                color: tempQuality.color,
              }}
            >
              {tempQuality.label}
            </span>
          </div>
          <div className="text-[20px] md:text-[24px] font-extrabold my-2 sm:my-[12px] mb-[5px] sm:mb-[7px] text-ink">
            {envTemp}
          </div>
          <div className="text-[10px] text-muted">{tempQuality.sub}</div>
        </div>
        <div className="bg-white border border-line rounded-[14px] p-3.5 sm:p-[19px] shadow-[0_3px_10px_#1a31500a]">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] font-extrabold text-muted tracking-[0.5px] uppercase">
              KELEMBAPAN RUANGAN (SHT31)
            </div>
            <span
              className="inline-block py-0.5 px-2 rounded-full font-bold text-[10px] shrink-0"
              style={{
                backgroundColor: humidityQuality.bg,
                color: humidityQuality.color,
              }}
            >
              {humidityQuality.label}
            </span>
          </div>
          <div className="text-[20px] md:text-[24px] font-extrabold my-2 sm:my-[12px] mb-[5px] sm:mb-[7px] text-ink">
            {envHumidity}
          </div>
          <div className="text-[10px] text-muted">{humidityQuality.sub}</div>
        </div>
        <div className="bg-white border border-line rounded-[14px] p-3.5 sm:p-[19px] shadow-[0_3px_10px_#1a31500a]">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] font-extrabold text-muted tracking-[0.5px] uppercase">
              INTENSITAS CAHAYA (TSL2561)
            </div>
          </div>
          <div
            className={`text-[20px] md:text-[24px] font-extrabold my-2 sm:my-[12px] mb-[5px] sm:mb-[7px] ${
              luxQuality.dimmed ? "text-muted opacity-60" : "text-ink"
            }`}
          >
            {envLux}
          </div>
          <div className="text-[10px] text-muted">{luxQuality.sub}</div>
        </div>
        <div className="bg-white border border-line rounded-[14px] p-3.5 sm:p-[19px] shadow-[0_3px_10px_#1a31500a]">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] font-extrabold text-muted tracking-[0.5px] uppercase">
              STATUS LAMPU (Relay)
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 my-2 sm:my-[12px] mb-[5px] sm:mb-[7px]">
            <div>
              <div className="text-[10px] text-muted">Depan</div>
              <div
                className="text-[16px] md:text-[18px] font-extrabold"
                style={{
                  color:
                    lightState?.front == null
                      ? "var(--ink)"
                      : lightState.front
                        ? "#168873"
                        : "#6d7d91",
                }}
              >
                {lightFront}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-muted">Belakang</div>
              <div
                className="text-[16px] md:text-[18px] font-extrabold"
                style={{
                  color:
                    lightState?.back == null
                      ? "var(--ink)"
                      : lightState.back
                        ? "#168873"
                        : "#6d7d91",
                }}
              >
                {lightBack}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 text-[10px] text-muted">
            <span>
              Bypass:{" "}
              <strong
                style={{
                  color:
                    lightState?.bypass == null
                      ? "var(--muted)"
                      : lightState.bypass
                        ? "#c98420"
                        : "#168873",
                }}
              >
                {lightBypass}
              </strong>
            </span>
            <span>{lightQuality.sub}</span>
          </div>
        </div>
      </div>

      <div className="bg-white border border-line rounded-[14px] p-[19px] shadow-[0_3px_10px_#1a31500a]">
        <div className="text-[14px] md:text-[16px] font-bold text-ink mb-[6px]">
          Riwayat deteksi terbaru
        </div>
        <div className="text-xs text-muted mb-3">
          Maksimal {MAX_ROWS} data deteksi per jam terbaru (hari ini &amp;
          sebelumnya)
        </div>
        <div className="overflow-x-auto rounded-xl border border-line bg-white mt-3">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#f7f9fc]">
                <th className="py-3 px-[13px] border-b border-[#edf1f6] text-left whitespace-nowrap text-[10px] text-muted uppercase tracking-[0.4px]">
                  Waktu
                </th>
                <th className="py-3 px-[13px] border-b border-[#edf1f6] text-left whitespace-nowrap text-[10px] text-muted uppercase tracking-[0.4px]">
                  Ruang
                </th>
                <th className="py-3 px-[13px] border-b border-[#edf1f6] text-left whitespace-nowrap text-[10px] text-muted uppercase tracking-[0.4px]">
                  Jumlah orang
                </th>
                <th className="py-3 px-[13px] border-b border-[#edf1f6] text-left whitespace-nowrap text-[10px] text-muted uppercase tracking-[0.4px]">
                  Okupansi
                </th>
                <th className="py-3 px-[13px] border-b border-[#edf1f6] text-left whitespace-nowrap text-[10px] text-muted uppercase tracking-[0.4px]">
                  FPS
                </th>
                <th className="py-3 px-[13px] border-b border-[#edf1f6] text-left whitespace-nowrap text-[10px] text-muted uppercase tracking-[0.4px]">
                  Sampel
                </th>
                <th className="py-3 px-[13px] border-b border-[#edf1f6] text-left whitespace-nowrap text-[10px] text-muted uppercase tracking-[0.4px]">
                  Model
                </th>
              </tr>
            </thead>
            <tbody id="occupancyTable">
              {rows.slice(0, MAX_ROWS).map((r: OccupancyBucket) => (
                <tr
                  key={r.bucket_local}
                  className="hover:bg-[#f8fafd] transition-colors border-b border-[#edf1f6] last:border-b-0"
                >
                  <td className="py-3 px-[13px] whitespace-nowrap">
                    {formatHourlyBucket(r.bucket_local)}
                  </td>
                  <td className="py-3 px-[13px] whitespace-nowrap">
                    {room.room_code}
                  </td>
                  <td className="py-3 px-[13px] whitespace-nowrap">
                    {r.max_count}
                  </td>
                  <td className="py-3 px-[13px] whitespace-nowrap">
                    <span
                      className="inline-block py-0.5 px-2 rounded-md font-bold text-[10px]"
                      style={
                        r.occupied
                          ? { background: "#e8f7f0", color: "#168873" }
                          : { background: "#f1f5f9", color: "#64748b" }
                      }
                    >
                      {r.occupied ? "Terisi" : "Kosong"}
                    </span>
                  </td>
                  <td className="py-3 px-[13px] whitespace-nowrap">
                    {r.avg_fps != null ? Math.round(Number(r.avg_fps)) : "—"}
                  </td>
                  <td className="py-3 px-[13px] whitespace-nowrap">
                    {r.samples}
                  </td>
                  <td className="py-3 px-[13px] whitespace-nowrap">
                    {model.data ?? "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!history.loading && rows.length === 0 && (
          <div className="p-[35px] text-center text-muted text-xs">
            Belum ada data deteksi untuk ruang ini.
          </div>
        )}
      </div>
    </section>
  );
}
