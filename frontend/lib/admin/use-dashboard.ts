"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "@/lib/api/errors";
import { adminDashboardApi } from "./api";
import type { AdminDashboard, DashboardRange } from "./types";

const REFRESH_MS = 60_000;

/**
 * Loads the dashboard for a range and refreshes it every minute while the tab is visible. The previous data
 * stays on screen while a new range loads, and a slower, older response never overwrites a newer one.
 */
export function useDashboard(range: DashboardRange) {
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async (mode: "load" | "refresh") => {
    const request = ++latest.current;
    if (mode === "load") setLoading(true);
    else setRefreshing(true);
    try {
      const result = await adminDashboardApi.dashboard(range);
      if (request !== latest.current) return;
      setData(result);
      setError("");
    } catch (err) {
      if (request === latest.current) setError(errorMessage(err));
    } finally {
      if (request === latest.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [range]);

  useEffect(() => {
    void load("load");
  }, [load]);

  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && void load("refresh");
    const timer = window.setInterval(tick, REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && void load("refresh");
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  return { data, error, loading, refreshing, refresh: () => load("refresh") };
}
