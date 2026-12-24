import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { translateTodaysFiveBatch } from "@/lib/translateTodaysFive";

const CRON_KEY = "cron:todays5-batch";
const CRON_DAILY_LIMIT = 60;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function istDayStart(): Date {
  const t = Date.now() + IST_OFFSET_MS;
  return new Date(Math.floor(t / DAY_MS) * DAY_MS - IST_OFFSET_MS);
}

export async function POST(req: NextRequest) {
  try {
    const secret = process.env.CRON_SECRET;
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : req.headers.get("x-cron-secret")?.trim() || "";

    if (secret && token !== secret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const dayStartIso = istDayStart().toISOString();

    // Check daily cron budget WITHOUT consuming yet
    const { data: existing, error: readErr } = await supabaseAdmin
      .from("rate_limits")
      .select("count")
      .eq("key", CRON_KEY)
      .eq("window_start", dayStartIso)
      .maybeSingle();

    if (readErr) {
      throw readErr;
    }

    if ((existing?.count ?? 0) >= CRON_DAILY_LIMIT) {
      return NextResponse.json(
        { error: "Daily Today's 5 batch budget reached. Try again later." },
        { status: 429 }
      );
    }

    // Pick top 5 newest articles that still need Telugu title/teaser
    const { data: candidates, error: fetchErr } = await supabaseAdmin
      .from("articles")
      .select("id, title, raw_summary, title_te, teaser_te, created_at")
      .or("title_te.is.null,teaser_te.is.null")
      .order("created_at", { ascending: false })
      .limit(5);

    if (fetchErr) {
      throw fetchErr;
    }

    if (!candidates || candidates.length === 0) {
      return NextResponse.json({
        ok: true,
        translated: 0,
        message: "Today's 5 already cached in Telugu.",
      });
    }

    const translated = await translateTodaysFiveBatch(candidates);
    const nowIso = new Date().toISOString();

    for (const item of translated) {
      const { error: updateErr } = await supabaseAdmin
        .from("articles")
        .update({
          title_te: item.title_te,
          teaser_te: item.teaser_te,
          te_translated_at: nowIso,
        })
        .eq("id", item.id);

      if (updateErr) {
        throw updateErr;
      }
    }

    // Count budget ONLY after successful translation + DB save
    const { error: rpcErr } = await supabaseAdmin.rpc("consume_quota", {
      p_key: CRON_KEY,
      p_window: dayStartIso,
      p_limit: CRON_DAILY_LIMIT,
    });

    if (rpcErr) {
      console.error("[cron/translate-todays-5] quota record failed:", rpcErr);
    }

    return NextResponse.json({
      ok: true,
      translated: translated.length,
      ids: translated.map((t) => t.id),
    });
  } catch (err) {
    console.error("Error in /api/cron/translate-todays-5:", err);
    return NextResponse.json(
      { error: "Busy right now, please try again shortly." },
      { status: 500 }
    );
  }
}