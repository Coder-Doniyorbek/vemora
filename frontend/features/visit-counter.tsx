"use client";

import { useEffect } from "react";
import { useMe } from "@/hooks/queries";
import { detectSource } from "@/lib/ad-source";
import { api } from "@/lib/api";

const KEY = "vemora_visit";

/** Counts one visit per browser session and remembers the ad for 30 days, so an order can be matched to it. Staff are not counted. */
export function VisitCounter() {
  const { data: me, isFetched } = useMe();
  const staff = !!me?.permissions.length;
  useEffect(() => {
    if (!isFetched || staff) return;
    const found = detectSource(window.location.search, document.referrer, window.location.hostname);
    const id = found ? `${found.source}|${found.campaign}` : "direct";
    try {
      const seen = sessionStorage.getItem(KEY);
      if (seen && (!found || seen === id)) return;
      sessionStorage.setItem(KEY, id);
    } catch { /* private mode: count it, there is nothing to remember */ }
    if (found) document.cookie = `vimora_src=${encodeURIComponent(id)}; path=/; max-age=2592000; samesite=lax`;
    void api("/visits", { body: found ?? {} }).catch(() => undefined);
  }, [isFetched, staff]);
  return null;
}
