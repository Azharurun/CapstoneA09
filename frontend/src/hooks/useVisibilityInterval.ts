import { useEffect, useRef } from "react";

/**
 * Menjalankan callback secara berkala hanya saat tab browser sedang terlihat (visible).
 * Saat pengguna kembali ke tab, callback langsung dipanggil satu kali untuk menyegarkan data.
 */
export function useVisibilityInterval(callback: () => void, intervalMs: number | null) {
  const cbRef = useRef(callback);
  cbRef.current = callback;

  useEffect(() => {
    if (intervalMs === null || intervalMs <= 0) return;

    let timer: number | undefined;

    const start = () => {
      if (timer !== undefined) return;
      timer = window.setInterval(() => {
        if (document.visibilityState === "visible") {
          cbRef.current();
        }
      }, intervalMs);
    };

    const stop = () => {
      if (timer !== undefined) {
        window.clearInterval(timer);
        timer = undefined;
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        cbRef.current();
        start();
      } else {
        stop();
      }
    };

    if (document.visibilityState === "visible") {
      start();
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [intervalMs]);
}
