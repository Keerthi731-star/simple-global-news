import { NextResponse } from "next/server";
import Parser from "rss-parser";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { translateTodaysFiveBatch } from "@/lib/translateTodaysFive";

const parser = new Parser({
  timeout: 8000,
  headers: {
    "User-Agent": "SimpleGlobalBriefing/1.0",
  },
});

const FEEDS = [
  { url: "https://feeds.bbci.co.uk/news/world/rss.xml", source: "BBC World", category: "Global" },
  { url: "https://www.thehindu.com/news/national/feeder/default.rss", source: "The Hindu", category: "India" },
  { url: "https://www.thehindu.com/business/Economy/feeder/default.rss", source: "The Hindu Economy", category: "Economy" },
  { url: "https://techcrunch.com/feed/", source: "TechCrunch", category: "Tech" },
];

// Module-level lock to prevent overlapping background translation runs
let isTranslatingTodays5 = false;

function cleanText(html?: string): string {
  if (!html) return "";
  return html
    .replace(/<[^>]*>?/gm, " ")
    .replace(/&nbsp;|&amp;|&quot;|&#39;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
}

export async function GET() {
  try {
    // Check if we already fetched within the last 30 minutes to avoid hammering RSS feeds
    const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { data: recentArticles } = await supabaseAdmin
      .from("articles")
      .select("id, url, title, title_te, teaser_te, te_translated_at, source, category, raw_summary, published_at, created_at")
      .gte("created_at", thirtyMinsAgo)
      .order("created_at", { ascending: false })
      .limit(24);

    if (!recentArticles || recentArticles.length < 8) {
      const results = await Promise.allSettled(
        FEEDS.map(async (feed) => {
          const parsed = await parser.parseURL(feed.url);
          return parsed.items.slice(0, 6).map((item) => ({
            url: (item.link || "").trim(),
            title: cleanText(item.title),
            source: feed.source,
            category: feed.category,
            raw_summary: cleanText(item.contentSnippet || item.content || item.summary),
            published_at: item.pubDate || new Date().toISOString(),
          }));
        })
      );

      const freshRows = results
        .filter((r): r is PromiseFulfilledResult<any[]> => r.status === "fulfilled")
        .flatMap((r) => r.value)
        .filter((item) => item.url && item.title);

      if (freshRows.length > 0) {
        await supabaseAdmin
          .from("articles")
          .upsert(freshRows, { onConflict: "url", ignoreDuplicates: true });
      }
    }

    const { data: articles, error } = await supabaseAdmin
      .from("articles")
      .select("id, url, title, title_te, teaser_te, te_translated_at, source, category, raw_summary, published_at, created_at")
      .order("created_at", { ascending: false })
      .limit(24);

    if (error) throw error;

    const list = articles || [];
    const needsTranslation = list.slice(0, 5).some((a) => !a.title_te || !a.teaser_te);

    if (needsTranslation && !isTranslatingTodays5) {
      isTranslatingTodays5 = true;
      void (async () => {
        try {
          const { data: candidates, error: candErr } = await supabaseAdmin
            .from("articles")
            .select("id, title, raw_summary, title_te, teaser_te, created_at")
            .or("title_te.is.null,teaser_te.is.null")
            .order("created_at", { ascending: false })
            .limit(5);

          if (candErr || !candidates?.length) return;

          const translated = await translateTodaysFiveBatch(candidates);
          const nowIso = new Date().toISOString();

          for (const item of translated) {
            await supabaseAdmin
              .from("articles")
              .update({
                title_te: item.title_te,
                teaser_te: item.teaser_te,
                te_translated_at: nowIso,
              })
              .eq("id", item.id);
          }
        } catch (e) {
          console.error("Background Today's 5 translation failed:", e);
        } finally {
          isTranslatingTodays5 = false;
        }
      })();
    }

    return NextResponse.json({ articles: list });
  } catch (err: any) {
    console.error("Error in /api/news:", err);
    return NextResponse.json(
      {
        error: "Unable to load news right now. Please try again shortly.",
        debug: err?.message || String(err),
      },
      { status: 500 }
    );
  }
}