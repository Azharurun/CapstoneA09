import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Shell from "./components/Shell";
import { AuthProvider } from "./hooks/useAuth";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Energy = lazy(() => import("./pages/Energy"));
const History = lazy(() => import("./pages/History"));
const Login = lazy(() => import("./pages/Login"));
const Occupancy = lazy(() => import("./pages/Occupancy"));
const Schedule = lazy(() => import("./pages/Schedule"));
const Users = lazy(() => import("./pages/Users"));

function PageFallback() {
  return (
    <div className="p-[35px] text-center text-muted text-xs">
      Memuat halaman…
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<Shell />}>
              <Route index element={<Dashboard />} />
              <Route path="okupansi" element={<Occupancy />} />
              <Route path="energi" element={<Energy />} />
              <Route path="jadwal" element={<Schedule />} />
              <Route path="riwayat" element={<History />} />
              <Route path="pengguna" element={<Users />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}
