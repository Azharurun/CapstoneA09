import { useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

// Judul halaman sama dengan prototipe.
const TITLES: Record<string, string> = {
  "/": "Dashboard Monitoring",
  "/okupansi": "Lingkungan",
  "/energi": "Konsumsi Energi",
  "/jadwal": "Jadwal Perkuliahan",
  "/riwayat": "Riwayat & Laporan",
  "/pengguna": "Manajemen Pengguna",
};

export default function Topbar() {
  const { pathname } = useLocation();
  const { profile, session, signOut } = useAuth();
  const roleLabel = profile?.role === "admin" ? "Administrator" : "Operator";
  return (
    <header className="bg-white border-b border-line p-[14px] md:py-5 md:px-7 flex items-center justify-between gap-3 md:gap-5">
      <div className="min-w-0">
        <h1
          id="pageTitle"
          className="text-[18px] md:text-[22px] font-bold m-0 text-ink truncate"
        >
          {TITLES[pathname] ?? "Dashboard Monitoring"}
        </h1>
        <div className="text-[10px] text-muted md:hidden mt-0.5 truncate">
          {session?.user.email} • {roleLabel}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className="hidden md:inline-flex items-center gap-[7px] py-2 px-3 bg-[#f2f6fb] border border-line rounded-full text-muted text-[10px]">
          {session?.user.email} • {roleLabel}
        </span>
        <button
          className="border border-[#ccd6e3] bg-white rounded-lg py-[9px] px-[11px] text-xs text-ink font-bold cursor-pointer hover:brightness-95 transition-all"
          onClick={() => void signOut()}
        >
          Keluar
        </button>
      </div>
    </header>
  );
}
