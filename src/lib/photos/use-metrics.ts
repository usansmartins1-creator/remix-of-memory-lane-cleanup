import { useEffect, useState } from "react";
import { applyCleanup, emptyMetrics, loadMetrics, saveMetrics, type Metrics } from "./metrics";

export function useMetrics() {
  const [m, setM] = useState<Metrics>(emptyMetrics);
  useEffect(() => setM(loadMetrics()), []);
  const record = (count: number, bytes: number) => {
    const next = applyCleanup(loadMetrics(), count, bytes);
    saveMetrics(next); setM(next); return next;
  };
  return { metrics: m, record };
}
