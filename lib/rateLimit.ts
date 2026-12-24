import { supabaseAdmin } from '@/lib/supabaseAdmin';

type Route = 'summarize' | 'practice';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const LIMITS: Record<Route, { ipMax: number; ipWindowMs: number; globalDailyMax: number }> = {
  summarize: { ipMax: 10, ipWindowMs: 10 * 60 * 1000, globalDailyMax: 150 },
  practice:  { ipMax: 5,  ipWindowMs: 10 * 60 * 1000, globalDailyMax: 150 },
};

export type Gate =
  | { ok: true }
  | { ok: false; status: 429 | 503; message: string; retryAfterSec: number };

export function getClientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return req.headers.get('x-real-ip') ?? 'unknown';
}

const ipWindow = (ms: number) => new Date(Math.floor(Date.now() / ms) * ms);

const istDayStart = () => {
  const t = Date.now() + IST_OFFSET_MS;
  return new Date(Math.floor(t / DAY_MS) * DAY_MS - IST_OFFSET_MS);
};

const ipKey = (ip: string, route: Route) => `ip:${ip}:${route}`;
const globalKey = (route: Route) => `global:${route}`;

async function currentCount(key: string, windowStart: Date): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from('rate_limits')
    .select('count')
    .eq('key', key)
    .eq('window_start', windowStart.toISOString())
    .maybeSingle();
  if (error) throw error;
  return data?.count ?? 0;
}

async function consume(key: string, windowStart: Date, limit: number): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc('consume_quota', {
    p_key: key,
    p_window: windowStart.toISOString(),
    p_limit: limit,
  });
  if (error) throw error;
  return data as boolean;
}

export async function checkRateLimit(req: Request, route: Route): Promise<Gate> {
  const cfg = LIMITS[route];
  const ip = getClientIp(req);
  try {
    const ipStart = ipWindow(cfg.ipWindowMs);
    const dayStart = istDayStart();
    const [ipCount, globalCount] = await Promise.all([
      currentCount(ipKey(ip, route), ipStart),
      currentCount(globalKey(route), dayStart),
    ]);

    if (globalCount >= cfg.globalDailyMax) {
      return {
        ok: false,
        status: 429,
        message: "Today's new AI briefings are used up. Saved and cached briefings still work, and new ones open again tomorrow.",
        retryAfterSec: Math.ceil((dayStart.getTime() + DAY_MS - Date.now()) / 1000),
      };
    }
    if (ipCount >= cfg.ipMax) {
      return {
        ok: false,
        status: 429,
        message: 'Too many requests. Please wait a few minutes and try again.',
        retryAfterSec: Math.ceil((ipStart.getTime() + cfg.ipWindowMs - Date.now()) / 1000),
      };
    }
    return { ok: true };
  } catch (e) {
    console.error('[rateLimit] check failed', e);
    return { ok: false, status: 503, message: 'Busy right now, try again.', retryAfterSec: 30 };
  }
}

export async function recordSuccess(req: Request, route: Route): Promise<void> {
  const cfg = LIMITS[route];
  const ip = getClientIp(req);
  try {
    const [a, b] = await Promise.all([
      consume(ipKey(ip, route), ipWindow(cfg.ipWindowMs), cfg.ipMax),
      consume(globalKey(route), istDayStart(), cfg.globalDailyMax),
    ]);
    if (!a || !b) console.warn('[rateLimit] limit reached during concurrent requests', { route });
  } catch (e) {
    console.error('[rateLimit] record failed', e);
  }
}

export async function cleanupRateLimits(): Promise<void> {
  const cutoff = new Date(Date.now() - 2 * DAY_MS).toISOString();
  const { error } = await supabaseAdmin.from('rate_limits').delete().lt('window_start', cutoff);
  if (error) console.error('[rateLimit] cleanup failed', error);
}
export async function checkGlobalDailyCap(
  _key: string,
  limit = 150,
): Promise<{ allowed: boolean; remaining: number; message?: string; retryAfterSec?: number }> {
  const dayStart = istDayStart();
  try {
    const count = await currentCount(`global_cap:${_key}`, dayStart);
    const remaining = Math.max(0, limit - count);
    if (count >= limit) {
      return {
        allowed: false,
        remaining: 0,
        message: "Today's new AI briefings are used up. Saved and cached briefings still work, and new ones open again tomorrow.",
        retryAfterSec: Math.ceil((dayStart.getTime() + DAY_MS - Date.now()) / 1000),
      };
    }
    return { allowed: true, remaining };
  } catch (e) {
    console.error('[rateLimit] checkGlobalDailyCap failed', e);
    return { allowed: true, remaining: limit };
  }
}

export async function canConsumeDailyCap(
  key: string,
  limit = 150,
): Promise<{ allowed: boolean; remaining: number; message?: string; retryAfterSec?: number }> {
  return checkGlobalDailyCap(key, limit);
}

export async function recordGlobalDailyCall(key: string, limit = 150): Promise<void> {
  const dayStart = istDayStart();
  try {
    await consume(`global_cap:${key}`, dayStart, limit);
  } catch (e) {
    console.error('[rateLimit] recordGlobalDailyCall failed', e);
  }
}