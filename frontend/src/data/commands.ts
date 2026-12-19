import { CONFIG } from "../lib/config";
import { supabase, unwrap } from "../lib/supabase";
import type { CommandRow } from "../types/database";

export type DoorAction = "lock" | "unlock";

/**
 * Kirim perintah pintu: hanya menulis ke tabel commands (RLS memeriksa role dan created_by).
 * Bridge mengambilnya (pending), mem-publish ke MQTT topik cmd/door, dan Node 2 mengirim ack.
 * >>> UBAH MANUAL: bentuk payload harus sama dengan kontrak MQTT (docs/mqtt-contract.md):
 *     {action: "lock" | "unlock"}. Tipe lain yang tersedia: 'light', 'ac'.
 */
export async function sendDoorCommand(
  roomId: number,
  action: DoorAction,
): Promise<number> {
  const row = unwrap(
    await supabase
      .from("commands")
      .insert({ room_id: roomId, type: "door", payload: { action } })
      .select("id")
      .single(),
  ) as { id: number };
  return row.id;
}

/**
 * Menunggu perintah selesai (done) atau gagal (failed) menggunakan Realtime UPDATE
 * pada tabel commands, dengan fallback polling lambat setiap 3 detik jika Realtime terlambat/putus.
 */
export async function waitCommand(id: number): Promise<CommandRow> {
  return new Promise<CommandRow>((resolve, reject) => {
    let settled = false;
    let pollTimer: number | undefined;
    let timeoutTimer: number | undefined;

    const channel = supabase.channel(`cmd-ack-${id}`);

    const cleanup = () => {
      if (pollTimer !== undefined) window.clearInterval(pollTimer);
      if (timeoutTimer !== undefined) window.clearTimeout(timeoutTimer);
      void supabase.removeChannel(channel);
    };

    const finish = (row: CommandRow) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(row);
    };

    const checkRow = async () => {
      if (settled) return;
      try {
        const row = unwrap(
          await supabase
            .from("commands")
            .select("id,status,error")
            .eq("id", id)
            .single(),
        ) as CommandRow;
        if (row.status === "done" || row.status === "failed") {
          finish(row);
        }
      } catch (err) {
        if (!settled) {
          settled = true;
          cleanup();
          reject(err);
        }
      }
    };

    channel.on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "commands",
        filter: `id=eq.${id}`,
      },
      (payload) => {
        const row = payload.new as CommandRow;
        if (row.status === "done" || row.status === "failed") {
          finish({ id: row.id, status: row.status, error: row.error ?? null });
        }
      },
    );
    channel.subscribe();

    // Cek segera sekali (mengantisipasi race condition sebelum channel selesai subscribe)
    void checkRow();

    // Fallback polling lambat setiap 3 detik (bukan 1 detik)
    pollTimer = window.setInterval(() => {
      void checkRow();
    }, 3000);

    timeoutTimer = window.setTimeout(() => {
      finish({
        id,
        status: "failed",
        error: "Tidak ada konfirmasi dari Node",
      });
    }, CONFIG.commandTimeoutMs);
  });
}
