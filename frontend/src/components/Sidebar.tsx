import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useNow } from "../hooks/useNow";
import { useRoom } from "../hooks/useRoom";
import { useRoomTelemetry } from "../hooks/useRoomTelemetry";
import type { NodeHealth, RoomLatest } from "../types/database";
import {
  GATEWAY_NODES,
  GATEWAY_STATUS_COLORS,
  GATEWAY_STATUS_TEXT,
  getGatewayNodeStatus,
} from "../utils/gatewayHealth";
import {
  LayoutDashboard,
  Disc,
  Zap,
  Calendar,
  Logs,
  UserCog,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

// Tambahkan import useAuth di bagian atas:
import { useAuth } from "../hooks/useAuth";

// Ubah array TABS menjadi:
const TABS: {
  path: string;
  icon: any;
  label: string;
  adminOnly?: boolean;
}[] = [
  { path: "/", icon: <LayoutDashboard size={12} />, label: "Dashboard" },
  { path: "/okupansi", icon: <Disc size={12} />, label: "Lingkungan" },
  { path: "/energi", icon: <Zap size={12} />, label: "Energi" },
  { path: "/jadwal", icon: <Calendar size={12} />, label: "Jadwal" },
  { path: "/riwayat", icon: <Logs size={12} />, label: "Riwayat" },
  {
    path: "/pengguna",
    icon: <UserCog size={12} />,
    label: "Pengguna",
    adminOnly: true,
  },
];

function StatusItems({
  latest,
  health,
  now,
}: {
  latest: RoomLatest | null | undefined;
  health: NodeHealth[] | null | undefined;
  now: number;
}) {
  return (
    <>
      <div className="flex items-center justify-between gap-1.5 py-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#39c58a] shrink-0" />
          <span className="text-[10px] font-medium text-[#e2ebf5] truncate">
            Website
          </span>
        </div>
        <span className="text-[8px] font-bold tracking-[0.3px] text-[#39c58a] shrink-0">
          ONLINE
        </span>
      </div>
      {GATEWAY_NODES.map((g) => {
        const s = getGatewayNodeStatus(g.key, latest, health, now);
        return (
          <div
            key={g.key}
            className="flex items-start justify-between gap-1.5 py-1"
          >
            <div className="flex items-start gap-1.5 min-w-0">
              <span
                className="inline-block w-1.5 h-1.5 rounded-full mt-1 shrink-0"
                style={{ background: GATEWAY_STATUS_COLORS[s] }}
              />
              <div className="min-w-0 leading-tight">
                <div className="text-[10px] font-medium text-[#e2ebf5] leading-tight">
                  {g.label}
                </div>
                <div className="text-[8px] text-[#8fa4bf] leading-tight">
                  {g.desc}
                </div>
              </div>
            </div>
            <span
              className="text-[8px] font-bold tracking-[0.3px] mt-0.5 shrink-0"
              style={{ color: GATEWAY_STATUS_COLORS[s] }}
            >
              {GATEWAY_STATUS_TEXT[s]}
            </span>
          </div>
        );
      })}
    </>
  );
}

export default function Sidebar() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const nav = useNavigate();
  const { pathname } = useLocation();
  const { room } = useRoom();
  const [mobileStatusOpen, setMobileStatusOpen] = useState(false);
  const now = useNow();
  const { latest: latestData, health: healthList } = useRoomTelemetry();
  const nodeStates = GATEWAY_NODES.map((g) =>
    getGatewayNodeStatus(g.key, latestData, healthList, now),
  );
  const onlineCount = nodeStates.filter((s) => s === "online").length;

  return (
    <aside className="bg-navy text-[#d7e2ef] p-[10px] md:py-2 md:px-[15px] flex flex-col md:fixed md:top-0 md:bottom-0 md:left-0 md:w-[210px] lg:w-[245px] md:h-screen md:overflow-y-auto md:z-30">
      <div className="flex items-center justify-between gap-2 p-[6px] md:pt-[3px] md:px-[10px] md:pb-5">
        <div className="flex gap-2 items-center min-w-0">
          <div className="bg-blue text-white text-[20px] font-extrabold rounded-[10px] w-[42px] h-[42px] grid place-items-center shrink-0">
            S
          </div>
          <div className="min-w-0">
            <strong className="text-white text-[16px] md:text-[18px] font-bold tracking-wide">
              SIRENA
            </strong>
            <small className="block text-[8px] leading-[11px] tracking-[0.5px] text-[#9db0c8] mt-[1px]">
              SISTEM INTEGRASI RUANG DAN ENERGI BERKELANJUTAN
            </small>
          </div>
        </div>
        <button
          type="button"
          aria-expanded={mobileStatusOpen}
          aria-label="Tampilkan status aplikasi dan node"
          onClick={() => setMobileStatusOpen((v) => !v)}
          className="md:hidden shrink-0 flex items-center gap-1.5 bg-[#1d324d] border border-[#344860] text-[#e2ebf5] rounded-lg px-2.5 py-1.5 text-[10px] font-semibold cursor-pointer hover:bg-[#253c59] transition-colors"
        >
          <span className="flex items-center gap-1">
            {nodeStates.map((s, idx) => (
              <span
                key={GATEWAY_NODES[idx].key}
                className="inline-block w-1.5 h-1.5 rounded-full"
                style={{ background: GATEWAY_STATUS_COLORS[s] }}
              />
            ))}
          </span>
          <span>
            {onlineCount}/{GATEWAY_NODES.length}
          </span>
          {mobileStatusOpen ? (
            <ChevronUp size={14} className="text-[#9db0c8]" />
          ) : (
            <ChevronDown size={14} className="text-[#9db0c8]" />
          )}
        </button>
      </div>
      <div className="text-[8px] tracking-[1px] text-[#8499b4] py-1.5 px-[11px] hidden md:block">
        MENU UTAMA
      </div>
      <nav className="flex overflow-x-auto md:grid gap-1 md:gap-1 pb-1 md:pb-0">
        {TABS.filter((t) => !t.adminOnly || isAdmin).map((t) => (
          <button
            key={t.path}
            className={`border-0 text-left rounded-[8px] py-1.5 px-2.5 md:py-2 md:px-2.5 text-[10px] md:text-xs cursor-pointer whitespace-nowrap md:whitespace-normal shrink-0 transition-colors flex items-center gap-1.5 md:gap-2 ${
              pathname === t.path
                ? "bg-[#253c59] text-white font-medium"
                : "bg-transparent text-[#c3d0df] hover:bg-[#253c59] hover:text-white"
            }`}
            onClick={() => nav(t.path)}
          >
            <span className="inline-flex items-center justify-center text-[#afc0d4] shrink-0">
              {t.icon}
            </span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      {mobileStatusOpen && (
        <div className="md:hidden mt-1.5 border-t border-[#344860] pt-2 px-2 pb-1">
          <div className="flex items-center justify-between text-[8px] tracking-[0.8px] text-[#8499b4] pb-1">
            <span>STATUS APLIKASI • {room.room_code}</span>
            <span>
              {onlineCount}/{GATEWAY_NODES.length} ONLINE
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0">
            <StatusItems latest={latestData} health={healthList} now={now} />
          </div>
        </div>
      )}
      <div className="hidden md:block mt-4 border-t border-[#344860] pt-3.5 px-[11px]">
        <div className="text-[8px] tracking-[0.8px] text-[#8499b4] pb-1.5">
          STATUS APLIKASI
        </div>
        <div>
          <StatusItems latest={latestData} health={healthList} now={now} />
        </div>
      </div>
    </aside>
  );
}
