import { useState } from "react";
import { useVisibilityInterval } from "./useVisibilityInterval";

/** Waktu sekarang (ms) yang diperbarui berkala saat tab terlihat; dipakai untuk "x detik lalu" dan penanda kedaluwarsa. */
export function useNow(intervalMs = 5000): number {
  const [now, setNow] = useState(Date.now());
  useVisibilityInterval(() => setNow(Date.now()), intervalMs);
  return now;
}
