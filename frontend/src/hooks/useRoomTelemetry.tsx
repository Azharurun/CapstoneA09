import { createContext, ReactNode, useCallback, useContext, useMemo } from "react";
import { fetchNodeHealth, fetchRoomLatest } from "../data/latest";
import type { NodeHealth, RoomLatest } from "../types/database";
import { useQuery } from "./useQuery";
import { useRealtime } from "./useRealtime";
import { useRoom } from "./useRoom";
import { useVisibilityInterval } from "./useVisibilityInterval";

interface RoomTelemetryState {
  latest: RoomLatest | null;
  latestLoading: boolean;
  latestError: string | null;
  health: NodeHealth[] | null;
  healthLoading: boolean;
  healthError: string | null;
  reloadLatest: () => Promise<void>;
  reloadHealth: () => Promise<void>;
  reloadTelemetry: () => Promise<void>;
}

const Ctx = createContext<RoomTelemetryState | null>(null);

/**
 * Sumber tunggal (shared) untuk `room_latest` dan `node_health` ruang aktif.
 * Menghindari query & channel Realtime duplikat antara Sidebar, Dashboard, Lingkungan, dan Energi.
 */
export function RoomTelemetryProvider({ children }: { children: ReactNode }) {
  const { room } = useRoom();
  const roomId = room.room_id;

  const latest = useQuery(() => fetchRoomLatest(roomId), [roomId], {
    key: `room_latest:${roomId}`,
    staleTimeMs: 5000,
  });
  const health = useQuery(() => fetchNodeHealth(roomId), [roomId], {
    key: `node_health:${roomId}`,
    staleTimeMs: 5000,
  });

  const reloadLatest = latest.reload;
  const reloadHealth = health.reload;
  const reloadTelemetry = useCallback(async () => {
    await Promise.all([reloadLatest(), reloadHealth()]);
  }, [reloadLatest, reloadHealth]);

  // Satu channel Realtime bersama untuk status perangkat & node ruang aktif.
  useRealtime(["device_state", "node_status"], roomId, () => {
    void reloadTelemetry();
  });

  // Polling berkala hanya saat tab terlihat (menjaga nilai telemetri & fallback bila Realtime terputus).
  useVisibilityInterval(() => {
    void reloadTelemetry();
  }, 20000);

  const value = useMemo<RoomTelemetryState>(
    () => ({
      latest: latest.data,
      latestLoading: latest.loading,
      latestError: latest.error,
      health: health.data,
      healthLoading: health.loading,
      healthError: health.error,
      reloadLatest,
      reloadHealth,
      reloadTelemetry,
    }),
    [
      latest.data,
      latest.loading,
      latest.error,
      health.data,
      health.loading,
      health.error,
      reloadLatest,
      reloadHealth,
      reloadTelemetry,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRoomTelemetry(): RoomTelemetryState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useRoomTelemetry harus dipakai di dalam RoomTelemetryProvider");
  return v;
}
