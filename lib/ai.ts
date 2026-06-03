/**
 * AI feature helpers — calls the Savify API server (Express + Replit AI Integration).
 *
 * Routes (all POST, require Clerk JWT in Authorization header):
 *   /api/coach              → { insights: CoachInsight[] }
 *   /api/insights/generate  → { insights: Insight[] }
 *   /api/receipt/scan       → ScannedData
 *
 * For production: set EXPO_PUBLIC_API_URL to your deployed API server URL.
 */

const API_BASE =
  (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "") ||
  "https://95c4c265-4b6e-4583-8302-085faedf531c-00-bm3scz9ixo5u.sisko.replit.dev";

type CoachInsight = { icon: string; headline: string; detail: string; saving?: string };
type InsightTrend = "up" | "down" | "neutral";
type Insight = { type: string; icon: string; title: string; message: string; trend: InsightTrend };
type ScannedData = { merchant: string; amount: number; date: string; category: string; confidence: number };

async function invoke<T>(path: string, body: object, token?: string | null): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("AI service is unreachable. Please check your connection and try again.");
  }

  if (!res.ok) {
    let msg = `AI service unavailable (${res.status}). Please try again later.`;
    try {
      const j = await res.json() as { error?: string; message?: string };
      if (j.error) msg = j.error;
      else if (j.message) msg = j.message;
    } catch {}
    throw new Error(msg);
  }

  return res.json() as Promise<T>;
}

export async function callCoach(
  summary: object,
  language: string,
  token?: string | null,
): Promise<{ insights: CoachInsight[] }> {
  return invoke("coach", { summary, language }, token);
}

export async function callInsights(
  summary: object,
  token?: string | null,
): Promise<{ insights: Insight[] }> {
  return invoke("insights/generate", { summary }, token);
}

export async function callReceiptScan(
  imageBase64: string,
  mimeType: string,
  token?: string | null,
): Promise<ScannedData> {
  return invoke("receipt/scan", { imageBase64, mimeType }, token);
}
