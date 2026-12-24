"use client";

import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabaseClient";

type Article = {
  id: string;
  url: string;
  title: string;
  title_te?: string | null;
  teaser_te?: string | null;
  source: string;
  category: string;
  raw_summary: string;
  published_at: string;
};

type SummaryData = {
  plain_english: string;
  why_it_matters: string;
  interview_takeaway: string;
  cached?: boolean;
};

type PracticeFeedback = {
  score: string;
  feedback: string;
  upgraded_pitch: string;
  tip: string;
};

type PracticeAttempt = {
  id: string;
  articleId: string;
  articleTitle: string;
  score: string;
  numericScore: number | null;
  tip: string;
  feedback: string;
  upgraded_pitch: string;
  userPitch: string;
  createdAt: string;
};

type DateFilter = "all" | "today" | "7d";
type RetryTarget =
  | { kind: "news" }
  | { kind: "explain"; articleId: string; lang: "en" | "te" }
  | { kind: "practice"; articleId: string };

function getTodayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function getYesterdayISO(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

function getSafeExternalUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function formatPublishDate(publishedAt: string): string | null {
  if (!publishedAt) return null;
  const parsed = new Date(publishedAt);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

function parseNumericScore(scoreValue: string): number | null {
  const match = String(scoreValue || "").match(/(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : null;
}

function matchesDateFilter(publishedAt: string, filter: DateFilter): boolean {
  if (filter === "all") return true;
  if (!publishedAt) return true;

  const parsed = new Date(publishedAt);
  if (Number.isNaN(parsed.getTime())) return true;

  const now = Date.now();
  if (filter === "today") {
    return parsed.toISOString().slice(0, 10) === getTodayISO();
  }
  if (filter === "7d") {
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    return now - parsed.getTime() <= sevenDaysMs;
  }
  return true;
}

function getCategoryLabel(cat: string, lang: "en" | "te"): string {
  if (lang !== "te") return cat;
  const map: Record<string, string> = {
    All: "అన్నీ",
    India: "భారత్",
    Economy: "ఆర్థికం",
    Global: "గ్లోబల్",
    Tech: "టెక్",
  };
  return map[cat] || cat;
}

export default function HomePage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [loadingNews, setLoadingNews] = useState(true);
  const [retryingError, setRetryingError] = useState(false);
  const [selectedTab, setSelectedTab] = useState<string>("Today's 5");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [language, setLanguage] = useState<"en" | "te">("en");
  const [summaries, setSummaries] = useState<Record<string, SummaryData>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryTarget, setRetryTarget] = useState<RetryTarget | null>(null);

  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);

  const [openPracticeId, setOpenPracticeId] = useState<string | null>(null);
  const [pitchInputs, setPitchInputs] = useState<Record<string, string>>({});
  const [practiceResults, setPracticeResults] = useState<Record<string, PracticeFeedback>>({});
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [practiceHistory, setPracticeHistory] = useState<PracticeAttempt[]>([]);
  const [showHistoryPanel, setShowHistoryPanel] = useState<boolean>(false);

  const [user, setUser] = useState<User | null>(null);
  const [streak, setStreak] = useState<number>(0);
  const [completedIds, setCompletedIds] = useState<string[]>([]);

  async function loadNews(isRetry = false) {
    if (!isRetry) {
      setLoadingNews(true);
    }
    setErrorMsg(null);
    setRetryTarget(null);
    try {
      const res = await fetch("/api/news");
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg("Busy right now, try again.");
        setRetryTarget({ kind: "news" });
        return;
      }
      if (Array.isArray(data.articles)) {
        setArticles(data.articles);
      }
    } catch {
      setErrorMsg("Busy right now, try again.");
      setRetryTarget({ kind: "news" });
    } finally {
      setLoadingNews(false);
    }
  }

  useEffect(() => {
    const today = getTodayISO();

    const savedBookmarks = localStorage.getItem("sgb_bookmarked_ids");
    if (savedBookmarks) {
      try {
        const parsed = JSON.parse(savedBookmarks);
        if (Array.isArray(parsed)) {
          setBookmarkedIds(parsed);
        }
      } catch {}
    }

    const savedHistory = localStorage.getItem("sgb_practice_history");
    if (savedHistory) {
      try {
        const parsed = JSON.parse(savedHistory);
        if (Array.isArray(parsed)) {
          setPracticeHistory(parsed);
        }
      } catch {}
    }

    const saved = localStorage.getItem("sgb_completed_today");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.date === today && Array.isArray(parsed.ids)) {
          setCompletedIds(parsed.ids);
        }
      } catch {}
    }

    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setUser(data.user);
        syncCloudProgress(data.user.id);
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      const currentUser = session?.user ?? null;
      setUser(currentUser);
      if (currentUser) {
        syncCloudProgress(currentUser.id);
      } else {
        setStreak(0);
      }
    });

    loadNews(false);

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  function toggleBookmark(articleId: string) {
    setBookmarkedIds((prev) => {
      const updated = prev.includes(articleId)
        ? prev.filter((id) => id !== articleId)
        : [articleId, ...prev];
      localStorage.setItem("sgb_bookmarked_ids", JSON.stringify(updated));
      return updated;
    });
  }

  function clearPracticeHistory() {
    setPracticeHistory([]);
    localStorage.removeItem("sgb_practice_history");
  }

  async function syncCloudProgress(userId: string, newCompletedIds?: string[]) {
    const today = getTodayISO();
    const yesterday = getYesterdayISO();

    const { data: existing } = await supabase
      .from("user_progress")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    const localIds = newCompletedIds ?? completedIds;
    const cloudTodayIds =
      existing?.last_active_date === today && Array.isArray(existing.completed_today)
        ? existing.completed_today
        : [];
    const mergedIds = Array.from(new Set([...cloudTodayIds, ...localIds]));

    let nextStreak = existing?.current_streak || 0;
    let nextLastDate = existing?.last_active_date || null;

    if (mergedIds.length > 0) {
      if (existing?.last_active_date === today) {
        nextStreak = Math.max(existing.current_streak || 1, 1);
      } else if (existing?.last_active_date === yesterday) {
        nextStreak = (existing.current_streak || 0) + 1;
      } else {
        nextStreak = 1;
      }
      nextLastDate = today;
    } else if (
      existing?.last_active_date &&
      existing.last_active_date !== today &&
      existing.last_active_date !== yesterday
    ) {
      nextStreak = 0;
    }

    const longest = Math.max(existing?.longest_streak || 0, nextStreak);

    setCompletedIds(mergedIds);
    setStreak(nextStreak);

    await supabase.from("user_progress").upsert({
      user_id: userId,
      current_streak: nextStreak,
      longest_streak: longest,
      last_active_date: nextLastDate,
      completed_today: mergedIds,
      updated_at: new Date().toISOString(),
    });
  }

  function markCompleted(articleId: string) {
    const today = getTodayISO();
    setCompletedIds((prev) => {
      const updated = prev.includes(articleId) ? prev : [...prev, articleId];
      localStorage.setItem(
        "sgb_completed_today",
        JSON.stringify({ date: today, ids: updated })
      );
      if (user) {
        syncCloudProgress(user.id, updated);
      } else if (updated.length > 0 && streak === 0) {
        setStreak(1);
      }
      return updated;
    });
  }

  async function handleGoogleSignIn() {
    setErrorMsg(null);
    setRetryTarget(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}`,
      },
    });
    if (error) {
      setErrorMsg(`Sign-in error: ${error.message}`);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setUser(null);
    setStreak(0);
  }

  const categories = ["Today's 5", "All", "India", "Economy", "Global", "Tech", "Saved"];

  function matchesTab(article: Article, tab: string): boolean {
    const c = (article.category || "").trim().toLowerCase();
    const t = (article.title || "").trim().toLowerCase();

    if (tab === "India") return c.includes("india");
    if (tab === "Economy") {
      return c.includes("econom") || c.includes("business") || c.includes("market");
    }
    if (tab === "Global") {
      return c.includes("global") || c.includes("world") || c.includes("international");
    }
    if (tab === "Tech") {
      return (
        c.includes("tech") ||
        c.includes("ai") ||
        c.includes("science") ||
        /\b(ai|tech|software|chip|chips|cyber|cloud|openai|google|microsoft|apple|semiconductor|space|robot)\b/.test(
          t
        )
      );
    }
    return c === tab.toLowerCase();
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const tabFilteredArticles =
    selectedTab === "Today's 5"
      ? articles.slice(0, 5)
      : selectedTab === "All"
      ? articles
      : selectedTab === "Saved"
      ? articles.filter((a) => bookmarkedIds.includes(a.id))
      : articles.filter((a) => matchesTab(a, selectedTab));

  const displayedArticles = tabFilteredArticles.filter((article) => {
    const passesDate = matchesDateFilter(article.published_at, dateFilter);
    if (!passesDate) return false;

    if (!normalizedQuery) return true;
    const hay = `${article.title || ""} ${article.title_te || ""} ${article.teaser_te || ""} ${
      article.raw_summary || ""
    } ${article.source || ""} ${article.category || ""}`.toLowerCase();
    return hay.includes(normalizedQuery);
  });

  const hasActiveFilter = normalizedQuery.length > 0 || dateFilter !== "all";

  function resetFilters() {
    setSearchQuery("");
    setDateFilter("all");
  }

  const scoredAttempts = practiceHistory.filter(
    (item): item is PracticeAttempt & { numericScore: number } =>
      typeof item.numericScore === "number"
  );
  const averageScore =
    scoredAttempts.length > 0
      ? (
          scoredAttempts.reduce((sum, item) => sum + item.numericScore, 0) /
          scoredAttempts.length
        ).toFixed(1)
      : null;

  const todayFive = articles.slice(0, 5);
  const completedTodayCount = Math.min(completedIds.length, 5);
  const digestProgressPct = Math.round((completedTodayCount / 5) * 100);
  const nextUnreadArticle =
    todayFive.find((a) => !completedIds.includes(a.id)) ||
    articles.find((a) => !completedIds.includes(a.id)) ||
    null;

  function jumpToArticle(articleId: string) {
    setSelectedTab("Today's 5");
    resetFilters();
    setTimeout(() => {
      const el = document.getElementById(`article-${articleId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 60);
  }

  async function handleExplain(articleId: string, lang: "en" | "te" = language) {
    const cacheKey = `${articleId}_${lang}`;
    if (summaries[cacheKey]) {
      markCompleted(articleId);
      return;
    }

    setLoadingId(cacheKey);
    setErrorMsg(null);
    setRetryTarget(null);
    try {
      const res = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ articleId, language: lang }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg("Busy right now, try again.");
        setRetryTarget({ kind: "explain", articleId, lang });
        return;
      }
      setSummaries((prev) => ({ ...prev, [cacheKey]: data }));
      markCompleted(articleId);
    } catch {
      setErrorMsg("Busy right now, try again.");
      setRetryTarget({ kind: "explain", articleId, lang });
    } finally {
      setLoadingId(null);
    }
  }

  async function handlePracticeSubmit(articleId: string) {
    const userPitch = (pitchInputs[articleId] || "").trim();
    if (userPitch.length < 15) {
      setErrorMsg("Write at least 2 short sentences (15+ characters) to evaluate your pitch.");
      setRetryTarget(null);
      return;
    }

    setEvaluatingId(articleId);
    setErrorMsg(null);
    setRetryTarget(null);
    try {
      const res = await fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          article_id: articleId,
          user_answer: userPitch,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg("Busy right now, try again.");
        setRetryTarget({ kind: "practice", articleId });
        return;
      }

      const fb = data.feedback || {};
      const clarityNum =
        typeof fb.clarity_score === "number"
          ? fb.clarity_score
          : parseNumericScore(String(fb.score || ""));
      const scoreLabel =
        typeof clarityNum === "number"
          ? `${clarityNum}/10`
          : String(fb.score || "Scored");

      const strengthsText = Array.isArray(fb.strengths)
        ? fb.strengths.join(" • ")
        : String(fb.feedback || "");
      const topTip = Array.isArray(fb.improvements)
        ? fb.improvements[0] || ""
        : String(fb.tip || "");
      const upgraded = String(fb.sample_pitch || fb.upgraded_pitch || "");

      const formattedFeedback: PracticeFeedback = {
        score: scoreLabel,
        feedback: strengthsText,
        upgraded_pitch: upgraded,
        tip: topTip,
      };

      setPracticeResults((prev) => ({ ...prev, [articleId]: formattedFeedback }));

      const matchedArticle = articles.find((a) => a.id === articleId);
      const newAttempt: PracticeAttempt = {
        id: `${Date.now()}`,
        articleId,
        articleTitle: matchedArticle?.title || "Briefing Topic",
        score: scoreLabel,
        numericScore: typeof clarityNum === "number" ? clarityNum : null,
        tip: topTip,
        feedback: strengthsText,
        upgraded_pitch: upgraded,
        userPitch,
        createdAt: new Date().toISOString(),
      };
      setPracticeHistory((prev) => {
        const updated = [newAttempt, ...prev].slice(0, 30);
        localStorage.setItem("sgb_practice_history", JSON.stringify(updated));
        return updated;
      });

      markCompleted(articleId);
    } catch {
      setErrorMsg("Busy right now, try again.");
      setRetryTarget({ kind: "practice", articleId });
    } finally {
      setEvaluatingId(null);
    }
  }

  async function handleRetryError() {
    if (!retryTarget || retryingError) return;
    setRetryingError(true);
    try {
      if (retryTarget.kind === "news") {
        await loadNews(true);
      } else if (retryTarget.kind === "explain") {
        await handleExplain(retryTarget.articleId, retryTarget.lang);
      } else if (retryTarget.kind === "practice") {
        await handlePracticeSubmit(retryTarget.articleId);
      }
    } finally {
      setRetryingError(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-3xl px-4 py-8">
        <header className="mb-6 border-b border-slate-800 pb-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-block rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-400">
                  {language === "te"
                    ? "3 నిమిషాల GD & ఇంటర్వ్యూ అలవాటు"
                    : "3-Minute GD & Interview Habit"}
                </span>
                <span className="inline-block rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-xs font-medium text-amber-300">
                  🎯 {completedTodayCount}/5{" "}
                  {language === "te" ? "పూర్తయ్యాయి" : "Briefed Today"}
                </span>
                <span className="inline-block rounded-full border border-orange-500/30 bg-orange-500/10 px-3 py-1 text-xs font-medium text-orange-300">
                  🔥 {streak}{" "}
                  {streak === 1
                    ? language === "te"
                      ? "రోజు"
                      : "Day"
                    : language === "te"
                    ? "రోజులు"
                    : "Days"}
                </span>
                <button
                  type="button"
                  onClick={() => setShowHistoryPanel((prev) => !prev)}
                  className="inline-block rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20"
                >
                  📈 {language === "te" ? "ప్రాక్టీస్" : "Practice"} ({practiceHistory.length})
                </button>
              </div>
              <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                Simple Global Briefing
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                {language === "te"
                  ? "తక్కువ వార్తలు చదవండి — GD, HR, లేదా PSU ఇంటర్వ్యూలలో స్పష్టమైన పాయింట్లతో మాట్లాడండి."
                  : "Read less news. Walk into your GD, HR, or PSU interview with sharp talking points."}
              </p>
            </div>

            <div className="flex flex-col items-end gap-2">
              {user ? (
                <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs">
                  <span className="max-w-[140px] truncate text-slate-300">
                    {user.user_metadata?.full_name || user.email}
                  </span>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="text-slate-400 underline hover:text-white"
                  >
                    {language === "te" ? "సైన్ అవుట్" : "Sign out"}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-white"
                >
                  {language === "te" ? "Google తో సింక్ చేయండి" : "Sync Streak with Google"}
                </button>
              )}

              <div className="flex items-center rounded-lg border border-slate-800 bg-slate-900 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setLanguage("en")}
                  className={`rounded-md px-3 py-1.5 font-medium transition ${
                    language === "en"
                      ? "bg-emerald-500 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage("te")}
                  className={`rounded-md px-3 py-1.5 font-medium transition ${
                    language === "te"
                      ? "bg-emerald-500 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  తెలుగు (Telugu)
                </button>
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                type="button"
                key={cat}
                onClick={() => setSelectedTab(cat)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                  selectedTab === cat
                    ? "bg-slate-100 text-slate-900"
                    : "bg-slate-900 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                }`}
              >
                {cat === "Today's 5"
                  ? language === "te"
                    ? "⚡ నేటి 5"
                    : "⚡ Today's 5"
                  : cat === "Saved"
                  ? language === "te"
                    ? `★ సేవ్ (${bookmarkedIds.length})`
                    : `★ Saved (${bookmarkedIds.length})`
                  : getCategoryLabel(cat, language)}
              </button>
            ))}
          </div>

          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  language === "te"
                    ? "కీవర్డ్ లేదా సోర్స్ ద్వారా వెతకండి..."
                    : "Search headlines, topics, or sources..."
                }
                aria-label="Search articles"
                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3.5 py-2 pr-8 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-white"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 p-1 text-xs">
              {(
                [
                  { id: "all", labelEn: "All Time", labelTe: "అన్నీ" },
                  { id: "today", labelEn: "Today", labelTe: "నేడు" },
                  { id: "7d", labelEn: "7 Days", labelTe: "7 రోజులు" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setDateFilter(item.id)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    dateFilter === item.id
                      ? "bg-slate-700 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {language === "te" ? item.labelTe : item.labelEn}
                </button>
              ))}
            </div>
          </div>
        </header>

        {showHistoryPanel && (
          <section className="mb-6 rounded-xl border border-sky-500/30 bg-slate-900/90 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-sky-300">
                  {language === "te"
                    ? "GD ప్రాక్టీస్ చరిత్ర & పురోగతి"
                    : "Practice History & Progress View"}
                </h2>
                <p className="text-xs text-slate-400">
                  {language === "te"
                    ? "మీ గత ప్రయత్నాలు మరియు కోచ్ ఫీడ్‌బ్యాక్ ఇక్కడ సేవ్ అవుతాయి."
                    : "Track your evaluated pitches, score trends, and coach tips locally."}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {practiceHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={clearPracticeHistory}
                    className="rounded-md border border-slate-700 px-2.5 py-1 text-[11px] text-slate-400 hover:border-red-500/40 hover:text-red-300"
                  >
                    {language === "te" ? "చరిత్ర క్లియర్" : "Clear History"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowHistoryPanel(false)}
                  className="rounded-md bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                >
                  {language === "te" ? "మూసివేయండి" : "Close"}
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                <p className="text-[11px] text-slate-400">
                  {language === "te" ? "ప్రయత్నాలు" : "Attempts"}
                </p>
                <p className="mt-1 text-lg font-bold text-slate-100">
                  {practiceHistory.length}
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                <p className="text-[11px] text-slate-400">
                  {language === "te" ? "సగటు స్కోర్" : "Avg Score"}
                </p>
                <p className="mt-1 text-lg font-bold text-amber-300">
                  {averageScore ? `${averageScore}/10` : "—"}
                </p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                <p className="text-[11px] text-slate-400">
                  {language === "te" ? "తాజా స్కోర్" : "Latest"}
                </p>
                <p className="mt-1 text-lg font-bold text-emerald-300">
                  {practiceHistory[0]?.score || "—"}
                </p>
              </div>
            </div>

            {practiceHistory.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-slate-800 p-4 text-center text-xs text-slate-400">
                {language === "te"
                  ? "ఇంకా ప్రాక్టీస్ ప్రయత్నాలు లేవు. ఏదైనా వార్తను తెరిచి '30-సెకన్ల GD ప్రాక్టీస్' ప్రయత్నించండి!"
                  : "No practice attempts yet. Open any article briefing and click 'Practice 30-Sec GD Pitch' to start tracking your progress."}
              </p>
            ) : (
              <div className="mt-4 max-h-72 space-y-3 overflow-y-auto pr-1">
                {practiceHistory.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="line-clamp-1 font-semibold text-slate-200">
                        {item.articleTitle}
                      </span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-300">
                          {item.score}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {formatPublishDate(item.createdAt) || ""}
                        </span>
                      </div>
                    </div>
                    {item.tip && (
                      <p className="mt-1.5 text-[11px] text-sky-300">
                        {language === "te" ? "మెరుగుదల:" : "Improve:"} {item.tip}
                      </p>
                    )}
                    {item.feedback && (
                      <p className="mt-1 text-slate-400">{item.feedback}</p>
                    )}
                    {item.upgraded_pitch && (
                      <p className="mt-2 rounded border border-emerald-500/20 bg-emerald-500/10 p-2 text-emerald-200">
                        “{item.upgraded_pitch}”
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {!loadingNews && articles.length > 0 && (
          <section className="mb-5 rounded-xl border border-emerald-500/25 bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950/30 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-emerald-300">
                    {language === "te"
                      ? "నేటి డైలీ డైజెస్ట్ రీక్యాప్"
                      : "Daily Digest Recap"}
                  </span>
                  <span className="text-slate-500">•</span>
                  <span className="text-slate-300">
                    {completedTodayCount >= 5
                      ? language === "te"
                        ? "5/5 పూర్తయ్యాయి — నేటి లక్ష్యం పూర్తి!"
                        : "5/5 complete — today's habit locked in!"
                      : language === "te"
                      ? `${5 - completedTodayCount} వార్తలు మిగిలి ఉన్నాయి`
                      : `${5 - completedTodayCount} briefing${5 - completedTodayCount === 1 ? "" : "s"} left for Today's 5`}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {streak > 0
                    ? language === "te"
                      ? `మీరు ${streak} రోజుల స్ట్రీక్ కొనసాగిస్తున్నారు${
                          averageScore ? ` • సగటు స్కోర్ ${averageScore}/10` : ""
                        }.`
                      : `Active ${streak}-day streak${
                          averageScore ? ` • Avg coach score ${averageScore}/10` : ""
                        }.`
                    : language === "te"
                    ? "ఒక్క వార్తను 'వివరణ' లేదా 'ప్రాక్టీస్' చేస్తే మీ స్ట్రీక్ మొదలవుతుంది."
                    : "Explain or practice one briefing to start today's streak."}
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {nextUnreadArticle && completedTodayCount < 5 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => jumpToArticle(nextUnreadArticle.id)}
                      className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                    >
                      {language === "te" ? "తదుపరి వార్తకు వెళ్ళండి" : "Resume Next Briefing"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTab("Saved")}
                      className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
                    >
                      {language === "te"
                        ? `సేవ్ (${bookmarkedIds.length})`
                        : `Saved (${bookmarkedIds.length})`}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedTab("Saved")}
                    className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
                  >
                    {language === "te" ? "సేవ్ చేసినవి చూడండి" : "Review Saved"}
                  </button>
                )}
              </div>
            </div>

            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${digestProgressPct}%` }}
              />
            </div>
          </section>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
          >
            <span>{errorMsg}</span>
            {retryTarget && (
              <button
                type="button"
                disabled={retryingError}
                onClick={handleRetryError}
                className="rounded-md border border-red-400/40 bg-red-500/20 px-3 py-1 text-xs font-semibold text-red-100 transition hover:bg-red-500/30 disabled:opacity-60"
              >
                {retryingError
                  ? language === "te"
                    ? "మళ్ళీ ప్రయత్నిస్తోంది..."
                    : "Retrying..."
                  : language === "te"
                  ? "మళ్ళీ ప్రయత్నించండి"
                  : "Retry"}
              </button>
            )}
          </div>
        )}

        {loadingNews ? (
          <div className="space-y-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-36 animate-pulse rounded-xl bg-slate-900/70" />
            ))}
          </div>
        ) : displayedArticles.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
            <p>
              {selectedTab === "Saved" && bookmarkedIds.length === 0
                ? language === "te"
                  ? "ఇంకా ఏ వార్తలను సేవ్ చేయలేదు. ముఖ్యమైన వార్తల దగ్గర 'సేవ్' బటన్ నొక్కండి."
                  : "No saved briefings yet. Click 'Save' on any article to bookmark it for quick GD/interview revision."
                : language === "te"
                ? "ఈ ఫిల్టర్‌లకు సరిపోయే వార్తలు లేవు."
                : "No articles match your current search or filter."}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  {language === "te" ? "ఫిల్టర్లు రీసెట్ చేయండి" : "Reset Search & Date Filters"}
                </button>
              )}
              {articles.length === 0 && (
                <button
                  type="button"
                  disabled={retryingError}
                  onClick={() => loadNews(true)}
                  className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  {language === "te" ? "మళ్ళీ ప్రయత్నించండి" : "Retry"}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {displayedArticles.map((article, idx) => {
              const isTodaysFiveTelugu =
                language === "te" &&
                selectedTab === "Today's 5" &&
                Boolean(article.title_te);
              const cacheKey = `${article.id}_${language}`;
              const summary = summaries[cacheKey];
              const isLoading = loadingId === cacheKey;
              const isPracticeOpen = openPracticeId === article.id;
              const practiceFeedback = practiceResults[article.id];
              const isDone = completedIds.includes(article.id);
              const isBookmarked = bookmarkedIds.includes(article.id);
              const safeUrl = getSafeExternalUrl(article.url);
              const pubDateLabel = formatPublishDate(article.published_at);

              return (
                <article
                  key={article.id}
                  id={`article-${article.id}`}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 transition hover:border-slate-700"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedTab === "Today's 5" && !hasActiveFilter && (
                        <span className="rounded bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-300">
                          #{idx + 1}
                        </span>
                      )}
                      <span className="font-medium text-emerald-400">
                        {article.source || "Unknown Source"}
                      </span>
                      <span>•</span>
                      <span>{getCategoryLabel(article.category, language)}</span>
                      {pubDateLabel && (
                        <>
                          <span>•</span>
                          <span>{pubDateLabel}</span>
                        </>
                      )}
                      {isDone && (
                        <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          {language === "te" ? "✓ చదివారు" : "✓ Read"}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => toggleBookmark(article.id)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                          isBookmarked
                            ? "border-amber-400/40 bg-amber-500/15 text-amber-300"
                            : "border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                        }`}
                      >
                        {isBookmarked
                          ? language === "te"
                            ? "★ సేవ్ అయింది"
                            : "★ Saved"
                          : language === "te"
                          ? "☆ సేవ్"
                          : "☆ Save"}
                      </button>
                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-slate-300 underline hover:text-white"
                        >
                          {language === "te" ? "మూల కథనం ↗" : "Read original article ↗"}
                        </a>
                      ) : (
                        <span className="text-[11px] text-slate-500">
                          {language === "te" ? "లింక్ అందుబాటులో లేదు" : "Link unavailable"}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Headline: Today's 5 in Telugu mode shows Telugu + small English original */}
                  <h2 className="mt-2 text-base font-semibold leading-snug text-slate-100 sm:text-lg">
                    {isTodaysFiveTelugu ? article.title_te : article.title}
                  </h2>
                  {isTodaysFiveTelugu && (
                    <p className="mt-0.5 text-xs text-slate-500">{article.title}</p>
                  )}

                  {/* Teaser / summary snippet inside Today's 5 Telugu mode */}
                  {isTodaysFiveTelugu && article.teaser_te ? (
                    <p className="mt-1.5 text-xs text-slate-300">{article.teaser_te}</p>
                  ) : (
                    article.raw_summary && (
                      <p className="mt-1.5 line-clamp-2 text-xs text-slate-400">
                        {article.raw_summary}
                      </p>
                    )
                  )}

                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => handleExplain(article.id, language)}
                      className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
                    >
                      {isLoading
                        ? language === "te"
                          ? "వివరిస్తోంది..."
                          : "Explaining..."
                        : language === "te"
                        ? "వివరణ + ఇంటర్వ్యూ పాయింట్"
                        : "Explain + Interview Takeaway"}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setOpenPracticeId((prev) =>
                          prev === article.id ? null : article.id
                        )
                      }
                      className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-sky-500/50 hover:text-sky-300"
                    >
                      {isPracticeOpen
                        ? language === "te"
                          ? "ప్రాక్టీస్ దాచు"
                          : "Hide Practice"
                        : language === "te"
                        ? "30-సెకన్ల GD ప్రాక్టీస్"
                        : "Practice 30-Sec GD Pitch"}
                    </button>
                  </div>

                  {summary && (
                    <div className="mt-4 space-y-2.5 rounded-lg border border-emerald-500/20 bg-slate-950/70 p-4 text-xs">
                      <div>
                        <p className="font-semibold text-emerald-300">
                          {language === "te" ? "సులభంగా అర్థమయ్యేలా" : "Plain English"}
                        </p>
                        <p className="mt-0.5 text-slate-200">{summary.plain_english}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-sky-300">
                          {language === "te" ? "ఇది ఎందుకు ముఖ్యం" : "Why It Matters"}
                        </p>
                        <p className="mt-0.5 text-slate-300">{summary.why_it_matters}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-amber-300">
                          {language === "te" ? "ఇంటర్వ్యూ పాయింట్" : "Interview Takeaway"}
                        </p>
                        <p className="mt-0.5 text-slate-200">{summary.interview_takeaway}</p>
                      </div>
                    </div>
                  )}

                  {isPracticeOpen && (
                    <div className="mt-4 space-y-3 rounded-lg border border-sky-500/25 bg-slate-950/80 p-4 text-xs">
                      <label className="block font-medium text-sky-200">
                        {language === "te"
                          ? "మీ 30-సెకన్ల GD / ఇంటర్వ్యూ సమాధానం"
                          : "Your 30-second GD / interview response"}
                      </label>
                      <textarea
                        rows={3}
                        value={pitchInputs[article.id] || ""}
                        onChange={(e) =>
                          setPitchInputs((prev) => ({
                            ...prev,
                            [article.id]: e.target.value,
                          }))
                        }
                        placeholder={
                          language === "te"
                            ? "మీ అభిప్రాయం, ఒక ఉదాహరణ, ముగింపు రాయండి..."
                            : "State your stance, give one concrete example, and wrap up..."
                        }
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 p-3 text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={evaluatingId === article.id}
                        onClick={() => handlePracticeSubmit(article.id)}
                        className="rounded-lg bg-sky-500 px-3.5 py-2 font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
                      >
                        {evaluatingId === article.id
                          ? language === "te"
                            ? "మూల్యాంకనం చేస్తోంది..."
                            : "Evaluating..."
                          : language === "te"
                          ? "AI కోచ్ ఫీడ్‌బ్యాక్ పొందండి"
                          : "Get AI Coach Feedback"}
                      </button>

                      {practiceFeedback && (
                        <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/90 p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-amber-300">
                              {language === "te" ? "కోచ్ స్కోర్:" : "Coach Score:"}{" "}
                              {practiceFeedback.score}
                            </span>
                            {practiceFeedback.tip && (
                              <span className="text-[11px] text-sky-300">
                                {language === "te" ? "మెరుగుదల:" : "Improve:"}{" "}
                                {practiceFeedback.tip}
                              </span>
                            )}
                          </div>
                          {practiceFeedback.feedback && (
                            <p className="text-slate-300">{practiceFeedback.feedback}</p>
                          )}
                          {practiceFeedback.upgraded_pitch && (
                            <p className="rounded border border-emerald-500/20 bg-emerald-500/10 p-2.5 text-emerald-200">
                              “{practiceFeedback.upgraded_pitch}”
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}