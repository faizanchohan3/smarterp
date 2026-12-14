// Vercel serverless function — returns the live international (spot) gold &
// silver price converted to PKR per tola, from metals.dev.
//
// The METALS_DEV_API_KEY stays server-side. The response is public market
// data, so it is cached on Vercel's CDN (s-maxage) — every shop shares one
// upstream call per cache window, which keeps us inside the metals.dev quota.
// The local Sarafa premium is applied in the browser, per business.

const API_KEY = process.env.METALS_DEV_API_KEY as string;
const CACHE_SECONDS = Number(process.env.GOLD_RATE_CACHE_SECONDS) || 3600;
const TOLA_TO_GRAM = 11.664; // keep in sync with src/lib/gold.ts

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!API_KEY) {
    return res.status(500).json({ error: 'Server not configured: missing METALS_DEV_API_KEY env var on Vercel' });
  }

  try {
    const upstream = await fetch(
      `https://api.metals.dev/v1/latest?api_key=${encodeURIComponent(API_KEY)}&currency=PKR&unit=g`
    );
    const body: any = await upstream.json();
    const goldPerGram = Number(body?.metals?.gold);
    const silverPerGram = Number(body?.metals?.silver);

    if (!upstream.ok || body?.status !== 'success' || !(goldPerGram > 0)) {
      return res.status(502).json({ error: body?.error_message || 'Live rate provider returned no gold price' });
    }

    res.setHeader('Cache-Control', `s-maxage=${CACHE_SECONDS}, stale-while-revalidate=600`);
    return res.status(200).json({
      spot_24k_tola: Math.round(goldPerGram * TOLA_TO_GRAM),
      spot_silver_tola: silverPerGram > 0 ? Math.round(silverPerGram * TOLA_TO_GRAM) : 0,
      metal_timestamp: body?.timestamps?.metal || null,
      fetched_at: new Date().toISOString(),
      source: 'metals.dev',
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Unexpected server error' });
  }
}
