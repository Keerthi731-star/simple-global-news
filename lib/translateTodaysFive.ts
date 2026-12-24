import { generateStructuredJSON } from "@/lib/aiClient";

export type BatchTranslateInput = {
  id: string;
  title: string;
  raw_summary?: string | null;
};

export type BatchTranslateOutput = {
  id: string;
  title_te: string;
  teaser_te: string;
};

type RawTranslatedItem = {
  id?: unknown;
  title_te?: unknown;
  teaser_te?: unknown;
};

export async function translateTodaysFiveBatch(
  items: BatchTranslateInput[]
): Promise<BatchTranslateOutput[]> {
  if (!items.length) return [];

  const payload = items.slice(0, 5).map((item) => ({
    id: item.id,
    title: item.title,
    teaser_source: (item.raw_summary || item.title).slice(0, 260),
  }));

  const prompt = `You are a careful Telugu news editor for Indian students.
Translate ONLY the 5 items inside <items_json> into natural, clear Telugu (తెలుగు).
Rules:
- Keep exact proper names, numbers, percentages, currencies, and dates accurate; do NOT invent facts.
- Keep key English acronyms/terms in brackets only if helpful (e.g., RBI, GDP, AI).
- Return STRICT valid JSON array with exact objects: [{"id":"...","title_te":"...","teaser_te":"..."}].
- teaser_te must be ONE short sentence (max ~18 words).

<items_json>
${JSON.stringify(payload)}
</items_json>`;

  const raw = await generateStructuredJSON<unknown>(prompt);
  if (!Array.isArray(raw)) {
    throw new Error("Batch translation did not return a JSON array.");
  }

  const allowedIds = new Set(payload.map((p) => p.id));
  const results: BatchTranslateOutput[] = [];

  for (const entry of raw as RawTranslatedItem[]) {
    if (!entry || typeof entry !== "object") continue;
    const id = typeof entry.id === "string" ? entry.id.trim() : "";
    const titleTe = typeof entry.title_te === "string" ? entry.title_te.trim() : "";
    const teaserTe = typeof entry.teaser_te === "string" ? entry.teaser_te.trim() : "";

    if (!allowedIds.has(id) || !titleTe || !teaserTe) continue;
    results.push({ id, title_te: titleTe, teaser_te: teaserTe });
  }

  if (results.length === 0) {
    throw new Error("Batch translation returned zero valid items.");
  }

  return results;
}