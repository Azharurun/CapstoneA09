import { useEffect, useRef } from "react";
import { supabase } from "../lib/supabase";

export type RealtimeEvent = "*" | "INSERT" | "UPDATE" | "DELETE";

export interface UseRealtimeOptions {
  event?: RealtimeEvent;
  /** Jeda debounce dalam milidetik sebelum memanggil onChange. Default: 500 ms. */
  debounceMs?: number;
}

const CHANNEL_PREFIX = "rt";
let nextChannelId = 1;

/**
 * Memanggil onChange (dengan debounce) setiap ada perubahan pada tabel yang dipantau untuk satu ruang.
 * Syarat: tabel sudah masuk publication supabase_realtime (dilakukan oleh 0001_schema.sql).
 * >>> UBAH MANUAL: bila Realtime tidak aktif, dashboard tetap bekerja melalui polling berkala / refresh manual.
 */
export function useRealtime(tables: string[], onChange: () => void, options?: UseRealtimeOptions): void;
export function useRealtime(
  tables: string[],
  roomId: number | undefined,
  onChange: () => void,
  options?: UseRealtimeOptions,
): void;
export function useRealtime(
  tables: string[],
  roomIdOrCb?: number | (() => void),
  maybeChangeOrOptions?: (() => void) | UseRealtimeOptions,
  maybeOptions?: UseRealtimeOptions,
) {
  const hasRoomArg = typeof roomIdOrCb !== "function";
  const onChange = hasRoomArg
    ? (typeof maybeChangeOrOptions === "function" ? maybeChangeOrOptions : () => {})
    : roomIdOrCb;
  const roomId = typeof roomIdOrCb === "number" ? roomIdOrCb : undefined;
  const options = hasRoomArg
    ? maybeOptions
    : (typeof maybeChangeOrOptions === "object" ? maybeChangeOrOptions : undefined);

  const event: RealtimeEvent = options?.event ?? "*";
  const debounceMs = options?.debounceMs ?? 500;
  const cb = useRef(onChange);
  cb.current = onChange;
  const key = tables.join(",");

  useEffect(() => {
    if (!key) return;

    let timer: number | undefined;
    const fire = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => cb.current(), debounceMs);
    };

    const channelName = `${CHANNEL_PREFIX}-${key}-${roomId ?? "all"}-${event}-${nextChannelId++}`;
    const ch = supabase.channel(channelName);
    tables.forEach((t) => {
      if (roomId !== undefined) {
        ch.on(
          "postgres_changes",
          { event, schema: "public", table: t, filter: `room_id=eq.${roomId}` },
          fire,
        );
      } else {
        ch.on("postgres_changes", { event, schema: "public", table: t }, fire);
      }
    });

    ch.subscribe((status, err) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn(`[Realtime] channel ${channelName} status=${status}`, err ?? "");
      }
    });

    return () => {
      window.clearTimeout(timer);
      void supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, key, event, debounceMs]);
}
