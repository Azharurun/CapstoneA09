import { supabase, unwrap } from "../lib/supabase";
import type { NodeHealth, RoomLatest } from "../types/database";

const ROOM_LATEST_COLS =
  "room_id,room_code,room_name,person_count,occupied,occupancy_at,temperature_c,humidity_rh,env_at,active_power_w,energy_kwh,power_at,door_state,light_state,ac_state";
const NODE_HEALTH_COLS = "room_id,node,online,last_seen";

/** Nilai terbaru satu ruang untuk kartu Dashboard & status telemetri node. View: room_latest (0003_views.sql). */
export async function fetchRoomLatest(roomId: number): Promise<RoomLatest | null> {
  return unwrap(
    await supabase.from("room_latest").select(ROOM_LATEST_COLS).eq("room_id", roomId).maybeSingle(),
  );
}

/** Status ONLINE/OFFLINE node non-telemetri berkala (seperti node2). View: node_health. */
export async function fetchNodeHealth(roomId: number): Promise<NodeHealth[]> {
  return unwrap(await supabase.from("node_health").select(NODE_HEALTH_COLS).eq("room_id", roomId));
}
