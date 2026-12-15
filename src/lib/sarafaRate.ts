// Live Sarafa gold rate from SarafaRate (https://sarafarate.com/rate.json).
// Free, keyless, CORS-open JSON. `board` is the Karachi Sarafa bazaar board
// (updates a few times a day); `gold24Tola` is the All Pakistan Sarafa
// Association rate (once a day). Their conditions: show a visible
// "Rate: SarafaRate" credit link wherever the number appears, and fetch at
// most every couple of minutes — hence the shared module-level cache.

import { supabase } from "@/integrations/supabase/client";
import { tolaRateForKarat, TOLA_TO_GRAM } from "@/lib/gold";

export interface SarafaRate {
  date: string;
  gold24Tola: number;
  silverTola?: number;
  updatedAt?: string;
  change?: number;
  board?: { date: string; time?: string; rate: number };
}

export type SarafaSource = "board" | "association";

// Saved rates carry this prefix in `notes` — used for the credit link and to
// avoid saving the same feed reading twice.
export const SARAFA_NOTE_PREFIX = "Rate: SarafaRate";

const CACHE_MS = 2 * 60 * 1000;
let cache: { at: number; data: SarafaRate } | null = null;

export const getCachedSarafaRate = () => cache?.data ?? null;

export async function fetchSarafaRate(force = false): Promise<SarafaRate> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.data;
  const res = await fetch("https://sarafarate.com/rate.json", { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json: SarafaRate = await res.json();
  if (!(Number(json.gold24Tola) > 0)) throw new Error("Rate missing in response");
  cache = { at: Date.now(), data: json };
  return json;
}

export const hasBoardRate = (r: SarafaRate | null) => Number(r?.board?.rate) > 0;

// Karachi board when available (closest to the bazaar), else the association rate.
export function pickSarafaReading(r: SarafaRate, preferred: SarafaSource = "board") {
  const source: SarafaSource = preferred === "board" && hasBoardRate(r) ? "board" : "association";
  const rate24k = source === "board" ? Number(r.board!.rate) : Number(r.gold24Tola);
  const date = source === "board" ? r.board!.date : r.date;
  const time = source === "board" ? r.board!.time || null : null;
  const label = source === "board"
    ? `Karachi Sarafa board ${date}${time ? ` ${time}` : ""}`
    : `Sarafa Association ${date}`;
  return { source, rate24k, date, time, label, note: `${SARAFA_NOTE_PREFIX} — ${label}` };
}

// Same time-of-day buckets as the Rate Type dropdown on the Gold Rates page.
export function rateTypeForTime(hhmm?: string | null) {
  const h = hhmm ? Number(hhmm.split(":")[0]) : new Date().getHours();
  if (h < 6) return "night";
  if (h < 12) return "morning";
  if (h < 18) return "afternoon";
  return "evening";
}

// ── Local silver ──
// The feed's silver is the national association rate; the shop's own bazaar
// (e.g. Rawalpindi Sarafa) runs a few % above it. That % lives on the
// business row (businesses.silver_premium_pct) so every device applies the same one.
export const localSilver = (r: SarafaRate, silverPct: number) =>
  Number(r.silverTola) > 0 ? Math.round(Number(r.silverTola) * (1 + silverPct / 100)) : 0;

export async function getSilverPremium(businessId: string): Promise<number> {
  const { data, error } = await (supabase.from("businesses") as any)
    .select("silver_premium_pct")
    .eq("id", businessId)
    .maybeSingle();
  if (error) return 0; // column not added yet — fall back to the feed's silver
  return Number(data?.silver_premium_pct) || 0;
}

// Calibrate from today's local board silver: store the %, and fix the silver on
// the already-saved row for the current feed reading so it shows right away.
export async function setSilverFromLocalRate(businessId: string, localSilverTola: number): Promise<{ pct?: number; error?: string }> {
  const r = await fetchSarafaRate();
  if (!(Number(r.silverTola) > 0)) return { error: "Feed has no silver rate right now" };
  const pct = Number(((localSilverTola / Number(r.silverTola) - 1) * 100).toFixed(2));
  const { data: updated, error } = await (supabase.from("businesses") as any)
    .update({ silver_premium_pct: pct })
    .eq("id", businessId)
    .select("id");
  if (error) return { error: error.message };
  // RLS lets only the shop owner update the business row; others get 0 rows back.
  if (!updated?.length) return { error: "Sirf shop owner ye rate set kar sakta hai." };
  await (supabase.from("gold_rates" as any) as any)
    .update({ silver_tola: localSilver(r, pct) })
    .eq("business_id", businessId)
    .eq("notes", pickSarafaReading(r).note);
  window.dispatchEvent(new Event("gold-rate-updated"));
  return { pct };
}

export function sarafaRateRow(r: SarafaRate, preferred: SarafaSource = "board", silverPct = 0) {
  const p = pickSarafaReading(r, preferred);
  return {
    rate_date: p.date,
    rate_time: p.time,
    rate_type: rateTypeForTime(p.time),
    tola_rate: p.rate24k,
    gram_rate: p.rate24k / TOLA_TO_GRAM,
    tola_24k: p.rate24k,
    tola_22k: tolaRateForKarat(p.rate24k, 22),
    tola_21k: tolaRateForKarat(p.rate24k, 21),
    tola_18k: tolaRateForKarat(p.rate24k, 18),
    silver_tola: localSilver(r, silverPct),
    notes: p.note,
  };
}

// ── Auto-update ──
// On by default; a shop can switch it off per browser from the Gold Rates page.
const AUTO_KEY = "sarafa-auto-update";
export function isSarafaAutoOn() {
  try { return localStorage.getItem(AUTO_KEY) !== "0"; } catch { return true; }
}
export function setSarafaAutoOn(on: boolean) {
  try { localStorage.setItem(AUTO_KEY, on ? "1" : "0"); } catch { /* storage unavailable */ }
}

let syncing = false;

// Saves the current feed reading as a gold_rates row for this business unless
// that exact reading is already saved. Returns true when a new row was added.
export async function autoSyncSarafaRate(businessId: string): Promise<boolean> {
  if (syncing || !isSarafaAutoOn()) return false;
  syncing = true;
  try {
    const r = await fetchSarafaRate();
    const row = sarafaRateRow(r, "board", await getSilverPremium(businessId));
    const { data: existing } = await (supabase.from("gold_rates" as any) as any)
      .select("id")
      .eq("business_id", businessId)
      .eq("notes", row.notes)
      .limit(1);
    if (existing && existing.length) return false;
    const { error } = await (supabase.from("gold_rates" as any) as any).insert({ business_id: businessId, ...row });
    if (error) return false;
    window.dispatchEvent(new Event("gold-rate-updated"));
    return true;
  } catch {
    return false;
  } finally {
    syncing = false;
  }
}
