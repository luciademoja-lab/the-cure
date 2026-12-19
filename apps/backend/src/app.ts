import { parseTrail, trailContext } from './trail';
import { calmReply, CRISIS_CONTEXT, detectCrisis } from './crisis';
import { createHash } from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import { config } from './config';
import { aiService, ChatTurn } from './services/ai.service';
import { checkinEmail, morningEmail, reminderTokenOk } from './reminder';
import { KICKOFF_TURN, todayContext, type TodayMemory } from './today';
import { sendEmail } from './services/email';
import { adminDb, adminStorageRemove, AuthedUser, db, dbErrorText, getUserFromToken, HttpError } from './services/supabase';
import { activeSubscription, cancelSubscriptionNow, createCheckout, createPortal, createReportCheckout, handleWebhook, REPORT_PRICE_CENTS } from './services/billing';
import { isPlanId, PLANS, PlanId, startOfMonthUtc, PLANS_ON_SALE } from './plans';
import { RITUAL_LIGHT_POINTS } from './levels';
import { chatLanguage, currentLocale, localeMiddleware, translateError } from './locale';
import { meteringMiddleware, setMeteredUser, setUsageSink } from './metering';
import { cardsForPrompt, describeCards, drawSpread } from './tarot';
import { DayMessage, localDay, pagePoints, pastDays, safeTimeZone } from './diary';
import { availablePeriods, periodEndExclusive, ReportPeriod, resolvePeriod } from './reports';
import {
  cleanDiscovered,
  DiscoveryFacts,
  discoveryContext,
  FIRST_REPORT_DAYS,
  isPageKey,
  MONTH_REPORT_DAYS,
  PAGE_KEYS,
  type PageKey,
  visiblePages,
  canOpen,
  stripMarks,
  PAGE_RULE,
  levelAllows,
  lockedByLevel,
  loreAllowed,
  type Access,
} from './discovery';
import { buildPath, forgeMissing as forgeIngredientsMissing, INGREDIENT_KEYS, isIngredient, type IngredientKey } from './ingredients';
import { stampNow, stampPast } from './timeline';
import { GUEST_MESSAGES } from './elayra.prompt';
import { BOOK_CATALOG, BOOK_TITLE, chapterBySlug, isLoreFree, LORE_FREE } from './book';
import { ForgeDraft, forgeInvitation, forgeMissing, FORGE_AREAS, FORGE_SKILLS, MAX_FORGE_PROJECTS, sanitizeDraft, shouldCheckForge } from './forge';

type AuthedRequest = Request & { user: AuthedUser };
type Handler = (req: AuthedRequest, res: Response) => Promise<unknown>;

interface MessageRow {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  journaled: boolean;
  created_at: string;
}

interface EntryRow {
  id: string;
  mood: number;
  energy: string;
  sensation: string | null;
  content: string;
  light_points: number;
  created_at: string;
  day?: string | null;
  user_words?: string[] | null;
}

interface RitualRow {
  kind: 'morning' | 'evening';
  day: string;
  response: string;
  light_points: number;
}

interface ForgeProjectRow {
  id: string;
  topic: string;
  summary: string;
  areas: string[];
  project_type: string;
  style: string;
  skills_offered: string[];
  skills_needed: string[];
  audience: string | null;
  first_step: string | null;
  weekly_hours: string | null;
  funding_needed: 'yes' | 'no' | 'unknown' | null;
  funding_has: 'yes' | 'partial' | 'no' | 'unknown' | null;
  funding_plan: string | null;
  status: 'forming' | 'draft' | 'active' | 'declined' | 'archived';
  created_at: string;
}

const PROJECT_COLS =
  'id,topic,summary,areas,project_type,style,skills_offered,skills_needed,audience,first_step,weekly_hours,funding_needed,funding_has,funding_plan,status,created_at';

interface ForgeMatchRow {
  id: string;
  topic: string;
  reason: string | null;
  my_project_id: string | null;
  my_project_topic: string | null;
  other_topic: string | null;
  my_status: string;
  their_status: string;
  is_open: boolean;
  other_nickname: string | null;
  other_summary: string | null;
  created_at: string;
}

interface ForgeMessageRow {
  id: string;
  sender_id: string | null;
  role: 'user' | 'elayra';
  content: string;
  created_at: string;
}

const toEntry = (r: EntryRow) => ({
  id: r.id,
  mood: r.mood,
  energy: r.energy,
  sensation: r.sensation || '',
  bodyFocus: r.sensation || '',
  content: r.content,
  tags: [],
  aiTags: [],
  lightPointsEarned: r.light_points,
  timestamp: r.created_at,
  // Le pagine scritte da sole: il giorno e le parole della persona, così come le ha scritte.
  day: r.day || null,
  userWords: r.user_words || [],
});

export function calculateLightPoints(contentLength: number): number {
  let points = 5;
  if (contentLength > 200) points += 3;
  if (contentLength > 500) points += 5;
  return Math.min(points, 20);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    cors({
      origin(origin, cb) {
        // Le app native (Expo) non mandano Origin; i browser devono essere in lista.
        if (!origin || config.allowedOrigins.includes(origin)) return cb(null, true);
        cb(null, false);
      },
    })
  );
  app.use(localeMiddleware);
  app.use(meteringMiddleware);
  // I conti dei token finiscono nel database, scritti dal server.
  setUsageSink((row) => adminDb('ai_tokens', { method: 'POST', body: row }));
  // Il webhook di Stripe deve ricevere il corpo così com'è per verificarne la firma: va prima di express.json.
  app.post('/api/stripe/webhook', express.raw({ type: 'application/json', limit: '1mb' }), (req, res, next) => {
    handleWebhook(req.body as Buffer, req.headers['stripe-signature'] as string | undefined)
      .then((type) => res.json({ received: true, type }))
      .catch(next);
  });

  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      elayra: config.anthropicApiKey ? 'connected' : 'missing_api_key',
      database: config.supabaseUrl && config.supabaseKey ? 'configured' : 'missing_config',
      serverKey: config.supabaseSecretKey ? 'configured' : 'missing',
      payments: config.stripeSecretKey && config.stripeWebhookSecret ? 'configured' : 'missing_config',
    });
  });

  // Chi ha un'app di autenticazione collegata: la risposta resta in memoria un minuto.
  const totpCache = new Map<string, { value: boolean; at: number }>();
  const userHasTotp = async (uid: string) => {
    const hit = totpCache.get(uid);
    if (hit && Date.now() - hit.at < 60_000) return hit.value;
    const { data } = await adminDb<boolean>('rpc/has_totp', { method: 'POST', body: { uid } });
    const value = data !== false;
    totpCache.set(uid, { value, at: Date.now() });
    return value;
  };

  // Account disattivati o bannati dal backoffice: la risposta resta in memoria un minuto.
  const disabledCache = new Map<string, { value: boolean; at: number }>();
  const userDisabled = async (uid: string) => {
    const hit = disabledCache.get(uid);
    if (hit && Date.now() - hit.at < 60_000) return hit.value;
    const { data } = await adminDb<{ disabled_at: string | null }[]>(`profiles?select=disabled_at&id=eq.${uid}`).catch(() => ({
      data: [] as { disabled_at: string | null }[],
    }));
    const value = Boolean(data?.[0]?.disabled_at);
    disabledCache.set(uid, { value, at: Date.now() });
    return value;
  };

  const requireAuth = async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
      if (!token) throw new HttpError(401, 'Accesso richiesto');
      const user = await getUserFromToken(token);
      // 2FA facoltativa: chi l'ha attivata deve inserire il codice, chi non l'ha attivata entra con la password.
      if (await userDisabled(user.id)) {
        throw Object.assign(new HttpError(403, 'Questo account è sospeso. Scrivici a write@elayra.app.'), { code: 'account_disabled' });
      }
      if (user.aal !== 'aal2' && (await userHasTotp(user.id))) {
        throw new HttpError(403, 'Serve il codice dell’app di autenticazione');
      }
      (req as AuthedRequest).user = user;
      setMeteredUser(user.id);
      next();
    } catch (e) {
      next(e);
    }
  };

  const route = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
    fn(req as AuthedRequest, res).catch(next);
  };

  // ── Account: piano, uso del mese, profilo ──────────────────────────────

  const loadAccount = async (user: AuthedUser) => {
    const [plan, usage, profile] = await Promise.all([
      db<string>(user, 'rpc/effective_plan', { method: 'POST', body: { uid: user.id } }),
      db(user, `ai_usage?select=id&created_at=gte.${encodeURIComponent(startOfMonthUtc())}&limit=1`, {
        prefer: 'count=exact',
      }),
      db<{
        nickname: string | null;
        referral_code: string | null;
        onboarded_at: string | null;
        avatar_kind: string | null;
        avatar_path: string | null;
        elayra_notes: string | null;
        training_consent: boolean | null;
        profile_public?: boolean;
        sky_name?: string | null;
        morning_reminder?: boolean;
        checkin_reminder?: boolean;
      }[]>(user, 'profiles?select=nickname,referral_code,onboarded_at,avatar_kind,avatar_path,elayra_notes,training_consent,profile_public,sky_name,morning_reminder,checkin_reminder'),
    ]);
    const planId: PlanId = isPlanId(plan.data) ? plan.data : 'free';
    const p = profile.data?.[0];
    return {
      plan: PLANS[planId],
      used: usage.count ?? 0,
      nickname: p?.nickname || user.nickname || '',
      referralCode: p?.referral_code || null,
      onboarded: Boolean(p?.onboarded_at),
      avatarKind: p?.avatar_kind || null,
      avatarPath: p?.avatar_path || null,
      elayraNotes: p?.elayra_notes || '',
      trainingConsent: p?.training_consent ?? null,
      profilePublic: p?.profile_public ?? false,
      skyName: p?.sky_name ?? null,
      morningReminder: p?.morning_reminder ?? false,
      checkinReminder: p?.checkin_reminder ?? false,
    };
  };

  /** Il tetto di spesa giornaliero del piano gratuito (vedi config.freeDailyBudgetUsd). */
  const requireFreeBudget = async (account: Awaited<ReturnType<typeof loadAccount>>) => {
    if (account.plan.id !== 'free' || !(config.freeDailyBudgetUsd > 0)) return;
    const { data } = await adminDb<number | string>('rpc/ai_cost_today', { method: 'POST', body: { only_free: true } }).catch(
      () => ({ data: 0 })
    );
    if (Number(data) >= config.freeDailyBudgetUsd) {
      throw new HttpError(
        429,
        'Oggi Elayra ha dato tutte le risposte del piano gratuito. Torna domani, oppure scegli un piano per continuare adesso.'
      );
    }
  };

  const requireQuota = (account: Awaited<ReturnType<typeof loadAccount>>) => {
    if (account.used >= account.plan.monthlyMessages) {
      throw new HttpError(
        429,
        `Questo mese hai usato tutte le ${account.plan.monthlyMessages} risposte di Elayra del piano ${account.plan.name}. ` +
          'Puoi passare a un piano più ampio dalla pagina Piani, oppure ritrovarci il mese prossimo.'
      );
    }
  };

  const recordUsage = (user: AuthedUser, kind: 'chat' | 'forge', model: string) =>
    db(user, 'ai_usage', { method: 'POST', body: { kind, model } }).catch((e) =>
      console.error('Usage record error:', e instanceof Error ? e.message : e)
    );

  // ── Scoperta dell'app: il menu si accende pagina per pagina ─────────────

  /** La giornata di oggi nell'ora della persona: rituali, carte, punti e domande aperte del Percorso. */
  /** Gli ingredienti del Percorso conquistati: quelli con almeno un traguardo confermato. */
  const ingredientsDone = async (user: AuthedUser): Promise<IngredientKey[]> => {
    const { data } = await db<{ ingredient: string }[]>(user, 'milestones?select=ingredient').catch(() => ({ data: [] as { ingredient: string }[] }));
    const set = new Set((data || []).map((r) => r.ingredient));
    return INGREDIENT_KEYS.filter((k) => set.has(k));
  };
  /** Cosa apre le stanze. Chi amministra l'app le vede tutte, per provarle. */
  const levelFor = async (user: AuthedUser): Promise<Access> => {
    const [admin, done, profile] = await Promise.all([
      isAdmin(user.id).catch(() => false),
      ingredientsDone(user),
      db<{ esoteric: boolean | null; lore_open: boolean | null }[]>(user, 'profiles?select=esoteric,lore_open').catch(() => ({
        data: [] as { esoteric: boolean | null; lore_open: boolean | null }[],
      })),
    ]);
    return { done, esoteric: Boolean(profile.data?.[0]?.esoteric), lore: Boolean(profile.data?.[0]?.lore_open), all: admin };
  };
  /** Una stanza ancora chiusa: il server non risponde finché la persona non ci arriva. */
  const levelGate = (page: keyof typeof PAGE_RULE) => async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const access = await levelFor((req as AuthedRequest).user);
      if (!levelAllows(page, access)) {
        next(Object.assign(new HttpError(403, 'Questa stanza si apre più avanti nel Percorso.'), { code: 'level', rule: PAGE_RULE[page] }));
        return;
      }
      next();
    } catch (e) {
      next(e);
    }
  };

  const loadToday = async (user: AuthedUser, timeZone: string): Promise<DiscoveryFacts['today']> => {
    const day = localDay(new Date(), timeZone);
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone }).format(new Date()));
    const [rituals, tarot] = await Promise.all([
      ritualsOfDay(user, day),
      db<{ id: string }[]>(user, `tarot_readings?select=id&day=eq.${day}&reading=neq.&limit=1`),
    ]);
    return {
      hour: Number.isFinite(hour) ? hour : 12,
      morning: Boolean(rituals.morning),
      evening: Boolean(rituals.evening),
      tarot: Boolean(tarot.data?.length),
    };
  };

  /** L'impegno di oggi e l'ultimo dei giorni scorsi ancora senza esito (degli ultimi 7 giorni). */
  const loadCommitments = async (user: AuthedUser, timeZone?: string): Promise<DiscoveryFacts['commitments']> => {
    const today = localDay(new Date(), timeZone || 'Europe/Rome');
    const weekAgo = localDay(new Date(Date.now() - 7 * 86_400_000), timeZone || 'Europe/Rome');
    const { data } = await db<{ text: string; day: string; status: string }[]>(
      user,
      `commitments?select=text,day,status&day=gte.${weekAgo}&order=day.desc&limit=8`
    );
    const rows = data || [];
    const todays = rows.find((r) => r.day === today);
    const pending = rows.find((r) => r.day < today && r.status === 'open');
    return { today: todays?.text ?? null, pending: pending ? { text: pending.text, day: pending.day } : null };
  };

  /**
   * I segni del Percorso nelle parole di Elayra:
   * [[impegno:testo]] l'impegno di oggi; [[esito:fatto]] / [[esito:non fatto]] com'è andato quello precedente;
   * [[esoterico]] la persona ha un lato esoterico.
   */
  const actOnPathMarks = async (user: AuthedUser, reply: string, timeZone: string) => {
    const today = localDay(new Date(), timeZone);
    const commit = /\[\[\s*impegno\s*:\s*([^\]\n]{3,200}?)\s*\]\]/i.exec(reply)?.[1]?.replace(/[<>]/g, '').trim();
    if (commit) {
      await db(user, 'commitments?on_conflict=user_id,day', {
        method: 'POST',
        body: { text: commit, day: today, status: 'open' },
        prefer: 'resolution=merge-duplicates',
      });
    }
    const outcome = /\[\[\s*esito\s*:\s*(fatto|non\s*fatto|done|not\s*done)\s*\]\]/i.exec(reply)?.[1]?.toLowerCase();
    if (outcome) {
      const { data } = await db<{ id: string }[]>(user, `commitments?select=id&status=eq.open&day=lt.${today}&order=day.desc&limit=1`);
      const id = data?.[0]?.id;
      if (id) {
        const done = outcome === 'fatto' || outcome === 'done';
        await db(user, `commitments?id=eq.${id}`, { method: 'PATCH', body: { status: done ? 'done' : 'missed', checked_at: new Date().toISOString() } });
      }
    }
    if (/\[\[\s*esoterico\s*\]\]/i.test(reply)) {
      await db(user, `profiles?id=eq.${user.id}`, { method: 'PATCH', body: { esoteric: true } });
    }
    // Ha mostrato interesse per come è nata l'app: il libro di Lumira entra nel suo menu.
    if (/\[\[\s*libro\s*\]\]/i.test(reply)) {
      await db(user, `profiles?id=eq.${user.id}`, { method: 'PATCH', body: { lore_open: true } });
    }
  };

  /**
   * «Oggi» nel Percorso: ciò che Elayra rilegge per proporre tre azioni (o per capire che deve prima indagare).
   * Le frasi della persona degli ultimi due mesi, il diario, i traguardi, gli impegni, i progetti. Solo per il contesto.
   */
  const loadTodayMemory = async (user: AuthedUser, timeZone: string, notes?: string | null): Promise<TodayMemory> => {
    const today = localDay(new Date(), timeZone);
    const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
    const monthAgo = localDay(new Date(Date.now() - 30 * 86_400_000), timeZone);
    const weekAgo = localDay(new Date(Date.now() - 7 * 86_400_000), timeZone);
    const [said, diary, milestones, commitments, projects, done] = await Promise.all([
      db<{ content: string; created_at: string }[]>(
        user,
        `chat_messages?select=content,created_at&role=eq.user&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc&limit=120`
      ),
      db<{ day: string | null; content: string; created_at: string }[]>(user, 'journal_entries?select=day,content,created_at&order=created_at.desc&limit=8'),
      db<{ ingredient: string; text: string }[]>(user, 'milestones?select=ingredient,text&order=created_at.asc&limit=40'),
      db<{ day: string; text: string; status: string }[]>(user, `commitments?select=day,text,status&day=gte.${monthAgo}&order=day.desc&limit=20`),
      db<{ topic: string; first_step: string | null; status: string }[]>(user, 'forge_projects?select=topic,first_step,status&order=updated_at.desc&limit=5').catch(
        () => ({ data: [] as { topic: string; first_step: string | null; status: string }[] })
      ),
      ingredientsDone(user),
    ]);
    const rows = commitments.data || [];
    const todays = rows.find((r) => r.day === today);
    const pending = rows.find((r) => r.day < today && r.day >= weekAgo && r.status === 'open');
    return {
      notes,
      said: (said.data || []).reverse().map((m) => ({ at: m.created_at, text: stripMarks(m.content) })).filter((m) => m.text.trim()),
      diary: (diary.data || []).map((d) => ({ day: d.day || d.created_at.slice(0, 10), text: d.content })),
      milestones: milestones.data || [],
      commitments: rows.filter((r) => r.day !== today),
      projects: (projects.data || []).filter((p) => p.status !== 'archived').map((p) => ({ topic: p.topic, firstStep: p.first_step })),
      done,
      today: todays ? { text: todays.text, status: todays.status } : null,
      pending: pending ? { text: pending.text, day: pending.day } : null,
    };
  };

  const loadDiscovery = async (user: AuthedUser, timeZone?: string): Promise<DiscoveryFacts> => {
    const today = timeZone ? loadToday(user, timeZone).catch(() => undefined) : Promise.resolve(undefined);
    const access = levelFor(user);
    const commitments = loadCommitments(user, timeZone).catch(() => undefined);
    const [profile, entries, tarot, days, rituals, bookReads, forge] = await Promise.all([
      db<{
        discovered_pages: string[] | null;
        training_consent: boolean | null;
        training_consent_asked_at: string | null;
        feedback_asked_at: string | null;
      }[]>(user, 'profiles?select=discovered_pages,training_consent,training_consent_asked_at,feedback_asked_at'),
      db(user, 'journal_entries?select=id&limit=1', { prefer: 'count=exact' }),
      db<{ id: string }[]>(user, 'tarot_readings?select=id&reading=neq.&limit=1'),
      db<{ day: string }[]>(user, 'rpc/my_active_days', { method: 'POST', body: {} }),
      db(user, 'rituals?select=id&limit=1', { prefer: 'count=exact' }),
      db<{ slug: string }[]>(user, 'book_reads?select=slug').catch(() => ({ data: [] as { slug: string }[] })),
      db<{ id: string; status: string; topic: string; audience: string | null; first_step: string | null; weekly_hours: string | null; funding_needed: string | null; funding_has: string | null; skills_offered: string[]; skills_needed: string[] }[]>(
        user,
        'forge_projects?select=id,status,topic,audience,first_step,weekly_hours,funding_needed,funding_has,skills_offered,skills_needed&order=updated_at.desc'
      ),
    ]);
    return {
      access: await access,
      commitments: await commitments,
      rituals: rituals.count ?? 0,
      discovered: cleanDiscovered(profile.data?.[0]?.discovered_pages),
      journalEntries: entries.count ?? 0,
      hasTarotReading: Boolean(tarot.data?.length),
      activeDays: days.data?.length ?? 0,
      // Un progetto che "prende forma" non apre ancora la Forgia: Elayra sta scoprendo ciò che manca.
      bookRead: (bookReads.data || []).map((r) => r.slug),
      forgeReady: Boolean(forge.data?.some((p) => p.status !== 'forming')),
      forming: (() => {
        const f = forge.data?.find((p) => p.status === 'forming');
        if (!f) return null;
        const missing = forgeMissing({
          ...f,
          summary: '',
          areas: [],
          project_type: '',
          style: '',
          funding_plan: null,
          funding_needed: (f.funding_needed as ForgeDraft['funding_needed']) || 'unknown',
          funding_has: (f.funding_has as ForgeDraft['funding_has']) || 'unknown',
        });
        return { topic: f.topic, missing };
      })(),
      trainingConsent: profile.data?.[0]?.training_consent ?? null,
      consentAskedAt: profile.data?.[0]?.training_consent_asked_at ?? null,
      feedbackAskedAt: profile.data?.[0]?.feedback_asked_at ?? null,
      today: await today,
    };
  };

  app.get(
    '/api/discovery',
    requireAuth,
    route(async (req, res) => {
      const facts = await loadDiscovery(req.user);
      const visible = visiblePages(facts);
      res.json({ pages: PAGE_KEYS, visible, rewards: [], level: facts.access?.done.length ?? 0, locked: lockedByLevel(facts.access), lore: loreAllowed(facts.access) });
    })
  );

  // Visitare una pagina la fa entrare nel menu.
  app.post(
    '/api/discovery',
    requireAuth,
    route(async (req, res) => {
      const page = req.body?.page;
      if (!isPageKey(page)) throw new HttpError(400, 'Pagina non valida');
      // Sincronicità e Forgia entrano nel menu solo quando sono pronte, anche se la persona ci arriva da un link.
      const before = await loadDiscovery(req.user);
      if (!canOpen(page, before)) {
        res.json({ pages: PAGE_KEYS, visible: visiblePages(before), rewards: [], level: before.access?.done.length ?? 0, locked: lockedByLevel(before.access), lore: loreAllowed(before.access) });
        return;
      }
      const { data } = await db<{ discovered_pages: string[] | null }[]>(req.user, 'profiles?select=discovered_pages');
      const current = cleanDiscovered(data?.[0]?.discovered_pages);
      if (!current.includes(page)) {
        const next = PAGE_KEYS.filter((k) => k === page || current.includes(k));
        await adminDb(`profiles?id=eq.${req.user.id}`, { method: 'PATCH', body: { discovered_pages: next } });
      }
      const facts = await loadDiscovery(req.user);
      const visible = visiblePages(facts);
      res.json({ pages: PAGE_KEYS, visible, rewards: [], level: facts.access?.done.length ?? 0, locked: lockedByLevel(facts.access), lore: loreAllowed(facts.access) });
    })
  );

  app.get(
    '/api/me',
    requireAuth,
    route(async (req, res) => {
      const account = await loadAccount(req.user);
      const { data: sub } = await db<{ plan: string; status: string; current_period_end: string | null; sponsored_by: string | null }[]>(
        req.user,
        'subscriptions?select=plan,status,current_period_end,sponsored_by'
      );
      const { data: grants } = await db<{ plan: string; ends_at: string; source: string }[]>(
        req.user,
        `plan_grants?select=plan,ends_at,source&ends_at=gte.${encodeURIComponent(new Date().toISOString())}&order=ends_at.desc`
      );
      res.json({
        nickname: account.nickname,
        onboarded: account.onboarded,
        referralCode: account.referralCode,
        avatarKind: account.avatarKind,
        avatarPath: account.avatarPath,
        elayraNotes: account.elayraNotes,
        trainingConsent: account.trainingConsent,
        profilePublic: account.profilePublic,
        morningReminder: account.morningReminder,
        checkinReminder: account.checkinReminder,
        skyName: account.skyName,
        isAdmin: await isAdmin(req.user.id),
        plan: account.plan.id,
        usage: { used: account.used, limit: account.plan.monthlyMessages },
        subscription: sub?.[0] || null,
        grants: grants || [],
        // Si mostrano solo i piani in vendita, più quello che la persona ha già (anche se non è più in vendita).
        plans: Object.values(PLANS)
          .filter((p) => PLANS_ON_SALE.includes(p.id) || p.id === account.plan.id)
          .map(({ stripeLookupKey: _k, ...p }) => p),
      });
    })
  );

  // Profilo: nome, avatar (punto, cerchio, triangolo) oppure foto già caricata nella propria cartella.
  app.post(
    '/api/profile',
    requireAuth,
    route(async (req, res) => {
      const body = req.body || {};
      const patch: Record<string, string | boolean | null> = {};
      if (body.nickname !== undefined) {
        const nickname = typeof body.nickname === 'string' ? body.nickname.trim() : '';
        if (nickname.length < 2 || nickname.length > 40) throw new HttpError(400, 'Il nome deve avere tra 2 e 40 caratteri');
        patch.nickname = nickname;
      }
      if (body.avatarKind !== undefined) {
        const kind = body.avatarKind;
        if (kind !== null && !['point', 'circle', 'triangle', 'image'].includes(kind)) {
          throw new HttpError(400, 'Avatar non valido');
        }
        patch.avatar_kind = kind;
        if (kind === 'image') {
          const path = typeof body.avatarPath === 'string' ? body.avatarPath : '';
          if (!path.startsWith(`${req.user.id}/`) || path.includes('..') || path.length > 200) {
            throw new HttpError(400, 'Immagine non valida');
          }
          patch.avatar_path = path;
        } else {
          patch.avatar_path = null;
        }
      }
      if (body.elayraNotes !== undefined) {
        if (body.elayraNotes !== null && typeof body.elayraNotes !== 'string') throw new HttpError(400, 'Testo non valido');
        const notes = (body.elayraNotes || '').trim();
        if (notes.length > 6000) throw new HttpError(413, 'Puoi scrivere fino a 6000 caratteri');
        patch.elayra_notes = notes || null;
      }
      // Il nome nel cielo: compare sulle costellazioni reclamate quando il profilo è privato.
      if (body.skyName !== undefined) {
        if (body.skyName !== null && typeof body.skyName !== 'string') throw new HttpError(400, 'Nome non valido');
        const name = (body.skyName || '').trim();
        if (name && (name.length < 2 || name.length > 40)) throw new HttpError(400, 'Il nome deve avere tra 2 e 40 caratteri');
        patch.sky_name = name || null;
      }
      if (body.profilePublic !== undefined) {
        if (typeof body.profilePublic !== 'boolean') throw new HttpError(400, 'Valore non valido');
        patch.profile_public = body.profilePublic;
      }
      if (body.morningReminder !== undefined) {
        if (typeof body.morningReminder !== 'boolean') throw new HttpError(400, 'Valore non valido');
        patch.morning_reminder = body.morningReminder;
      }
      if (body.checkinReminder !== undefined) {
        if (typeof body.checkinReminder !== 'boolean') throw new HttpError(400, 'Valore non valido');
        patch.checkin_reminder = body.checkinReminder;
      }
      // Profilo privato con costellazioni reclamate: serve un nome da mettere sulle bandierine.
      if (patch.profile_public === false || patch.sky_name === null) {
        const [{ data: me }, { data: claims }] = await Promise.all([
          db<{ profile_public: boolean; sky_name: string | null }[]>(req.user, 'profiles?select=profile_public,sky_name'),
          db<{ id: string }[]>(req.user, 'constellation_claims?select=id&limit=1'),
        ]);
        const willBePublic = patch.profile_public ?? me?.[0]?.profile_public ?? false;
        const name = patch.sky_name !== undefined ? patch.sky_name : me?.[0]?.sky_name ?? null;
        if (!willBePublic && !name && (claims?.length ?? 0) > 0) {
          throw new HttpError(428, 'Scegli un nome da mostrare sulle tue costellazioni');
        }
      }
      if (Object.keys(patch).length === 0) throw new HttpError(400, 'Niente da cambiare');
      await db(req.user, `profiles?id=eq.${req.user.id}`, { method: 'PATCH', body: patch });
      res.status(204).end();
    })
  );

  // Consenso ad aiutare Elayra a crescere: facoltativo, si dà e si revoca quando si vuole.
  app.get(
    '/api/consent/training',
    requireAuth,
    route(async (req, res) => {
      const { data } = await db<{ training_consent: boolean | null }[]>(req.user, 'profiles?select=training_consent');
      res.json({ consent: data?.[0]?.training_consent ?? null });
    })
  );

  app.post(
    '/api/consent/training',
    requireAuth,
    route(async (req, res) => {
      const allow = req.body?.allow;
      if (typeof allow !== 'boolean') throw new HttpError(400, 'Scelta non valida');
      const source = req.body?.source === 'chat' ? 'chat' : 'profile';
      await db(req.user, `profiles?id=eq.${req.user.id}`, {
        method: 'PATCH',
        body: { training_consent: allow, training_consent_at: new Date().toISOString() },
      });
      await adminDb('training_consent_log', { method: 'POST', body: { user_id: req.user.id, granted: allow, source } });
      res.json({ consent: allow });
    })
  );

  app.post(
    '/api/onboarding',
    requireAuth,
    route(async (req, res) => {
      const nickname = typeof req.body?.nickname === 'string' ? req.body.nickname.trim() : '';
      const age = Number(req.body?.age);
      const referral = typeof req.body?.referralCode === 'string' ? req.body.referralCode.trim().slice(0, 16) : '';
      if (nickname.length < 2) throw new HttpError(400, 'Scrivi come vuoi essere chiamata o chiamato');
      if (!Number.isInteger(age) || age < 18 || age > 120) throw new HttpError(400, 'Per usare Elayra devi avere almeno 18 anni');
      if (req.body?.consent !== true) {
        throw new HttpError(400, 'Per continuare serve il tuo consenso a termini e privacy');
      }
      await db(req.user, 'rpc/complete_onboarding', {
        method: 'POST',
        body: { p_nickname: nickname, p_age: age, p_referral: referral || null },
      });
      // Il consenso esplicito (art. 9 GDPR) resta registrato con la data.
      await adminDb(`profiles?id=eq.${req.user.id}`, { method: 'PATCH', body: { consented_at: new Date().toISOString() } });
      res.status(204).end();
    })
  );

  app.post(
    '/api/referral/regenerate',
    requireAuth,
    route(async (req, res) => {
      const { data } = await db<string>(req.user, 'rpc/regenerate_referral_code', { method: 'POST', body: {} });
      res.json({ referralCode: data });
    })
  );

  // ── Pagamenti ──────────────────────────────────────────────────────────

  /** Trova l'altra persona di una stanza aperta della Forgia, dopo aver verificato che chi chiede ne fa parte. */
  const roomPartner = async (user: AuthedUser, matchId: string) => {
    const { data: mine } = await db<ForgeMatchRow[]>(user, 'rpc/forge_my_matches', { method: 'POST', body: {} });
    const match = (mine || []).find((m) => m.id === matchId);
    if (!match || !match.is_open) throw new HttpError(404, 'Questa stanza non è aperta');
    const { data } = await adminDb<{ user_a: string; user_b: string; topic: string }[]>(
      `forge_matches?select=user_a,user_b,topic&id=eq.${matchId}`
    );
    const row = data?.[0];
    if (!row) throw new HttpError(404, 'Questa stanza non è aperta');
    return { partnerId: row.user_a === user.id ? row.user_b : row.user_a, match };
  };

  app.post(
    '/api/billing/checkout',
    requireAuth,
    route(async (req, res) => {
      const plan = req.body?.plan;
      if (!isPlanId(plan) || plan === 'free' || !PLANS_ON_SALE.includes(plan)) throw new HttpError(400, 'Piano non valido');
      const sponsorMatchId = typeof req.body?.sponsorMatchId === 'string' ? req.body.sponsorMatchId : '';
      if (await activeSubscription(req.user.id)) {
        throw new HttpError(409, 'Hai già un abbonamento: puoi cambiarlo da “Gestisci abbonamento”.');
      }
      let sponsoredUserId: string | undefined;
      if (sponsorMatchId) {
        if (!UUID.test(sponsorMatchId)) throw new HttpError(400, 'Identificativo non valido');
        sponsoredUserId = (await roomPartner(req.user, sponsorMatchId)).partnerId;
        if (await activeSubscription(sponsoredUserId)) {
          throw new HttpError(409, 'L’altra persona ha già un abbonamento.');
        }
      }
      const url = await createCheckout({ userId: req.user.id, email: req.user.email, plan, sponsoredUserId });
      res.json({ url });
    })
  );

  app.post(
    '/api/billing/portal',
    requireAuth,
    route(async (req, res) => {
      res.json({ url: await createPortal(req.user.id) });
    })
  );

  // ── Forgia: quando proporla ────────────────────────────────────────────

  const loadProjects = async (user: AuthedUser) =>
    (await db<ForgeProjectRow[]>(user, `forge_projects?select=${PROJECT_COLS}&order=created_at.asc`)).data || [];

  /** Elayra cerca nei racconti un progetto nuovo (o quello indicato dalla persona) e lo prepara come bozza. */
  /**
   * Elayra valuta il progetto. Se la persona l'ha chiesto (hint) o se le basi ci sono tutte, prepara l'invito.
   * Altrimenti il progetto "prende forma": nessun invito, ed Elayra sa cosa le resta da scoprire.
   */
  const createForgeDraft = async (user: AuthedUser, turns: ChatTurn[], hint?: string, opts: { auto?: boolean } = {}): Promise<string | null> => {
    const projects = await loadProjects(user);
    if (projects.filter((p) => p.status === 'draft' || p.status === 'active').length >= MAX_FORGE_PROJECTS) {
      throw new HttpError(409, `Puoi avere al massimo ${MAX_FORGE_PROJECTS} progetti nella Forgia: archiviane uno per aggiungerne un altro.`);
    }
    const forming = hint ? undefined : projects.find((p) => p.status === 'forming');
    const draft = await aiService.assessForge(turns, {
      existing: projects.filter((p) => p.status !== 'forming').map((p) => p.topic),
      focus: hint || forming?.topic,
    });
    if (!draft) return null;
    const ready = !opts.auto || forgeMissing(draft).length === 0;
    const body = { ...draft, status: ready ? 'draft' : 'forming' };
    if (forming) await db(user, `forge_projects?id=eq.${forming.id}`, { method: 'PATCH', body });
    else await db(user, 'forge_projects', { method: 'POST', body });
    if (!ready) return null;
    const lang = chatLanguage(turns.filter((t) => t.role === 'user').map((t) => t.content));
    const invite = forgeInvitation(draft.topic, lang);
    await db(user, 'chat_messages', { method: 'POST', body: { role: 'assistant', content: invite, journaled: true } });
    return invite;
  };

  const maybeProposeForge = async (user: AuthedUser, turns: ChatTurn[]): Promise<string | null> => {
    const { count } = await db(user, 'chat_messages?select=id&role=eq.user&limit=1', { prefer: 'count=exact' });
    if (!shouldCheckForge(count ?? 0)) return null;
    // Mai subito dopo una domanda concreta: la persona sta cercando qualcosa, l'invito arriverebbe nel momento sbagliato.
    const last = [...turns].reverse().find((t) => t.role === 'user')?.content || '';
    if (last.includes('?')) return null;
    const projects = await loadProjects(user);
    // Non insiste: se c'è già un invito in attesa, se la persona ha detto di no all'ultimo, o se ha già il massimo.
    if (projects.some((p) => p.status === 'draft')) return null;
    if (projects.length && projects[projects.length - 1].status === 'declined') return null;
    if (projects.filter((p) => p.status === 'active').length >= MAX_FORGE_PROJECTS) return null;
    return createForgeDraft(user, turns, undefined, { auto: true }).catch(() => null);
  };

  // ── Feedback sull'app raccolti da Elayra ──────────────────────────────

  const collectFeedback = async (user: AuthedUser, turns: ChatTurn[]) => {
    try {
      const notes = await aiService.extractFeedback(turns);
      if (!notes.length) return;
      await adminDb('app_feedback', { method: 'POST', body: notes.map((n) => ({ ...n, user_id: user.id })) });
    } catch (e) {
      console.error('Feedback error:', e instanceof Error ? e.message : e);
    }
  };

  // ── Backoffice: solo per le amministratrici ────────────────────────────

  const adminCache = new Map<string, { value: boolean; at: number }>();
  const isAdmin = async (uid: string) => {
    const hit = adminCache.get(uid);
    if (hit && Date.now() - hit.at < 60_000) return hit.value;
    const { data } = await adminDb<{ user_id: string }[]>(`admins?select=user_id&user_id=eq.${uid}`).catch(() => ({ data: [] }));
    const value = Boolean(data?.length);
    adminCache.set(uid, { value, at: Date.now() });
    return value;
  };

  const requireAdmin = async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!(await isAdmin((req as AuthedRequest).user.id))) throw new HttpError(404, 'Pagina non trovata');
      next();
    } catch (e) {
      next(e);
    }
  };

  /** Blocco di 5 minuti per la presenza ("online adesso" e picco del giorno). */
  const presenceBucket = (d = new Date()) => new Date(Math.floor(d.getTime() / 300_000) * 300_000).toISOString();

  // Uso dell'app: accessi, pagine aperte e presenza (solo per chi ha un account).
  app.post(
    '/api/track',
    requireAuth,
    route(async (req, res) => {
      const kind = req.body?.kind;
      const rawPath = typeof req.body?.path === 'string' ? req.body.path : '';
      const path = rawPath.split(/[?#]/)[0].replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 80) || null;
      await adminDb('presence?on_conflict=user_id,bucket', {
        method: 'POST',
        body: { user_id: req.user.id, bucket: presenceBucket() },
        prefer: 'resolution=ignore-duplicates',
      }).catch(() => undefined);
      if (kind === 'login' || kind === 'page_view') {
        await adminDb('usage_events', { method: 'POST', body: { user_id: req.user.id, kind, path } }).catch(() => undefined);
      }
      res.status(204).end();
    })
  );

  app.get(
    '/api/admin/stats',
    requireAuth,
    requireAdmin,
    route(async (req, res) => {
      const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
      const { data } = await adminDb('rpc/admin_stats', { method: 'POST', body: { days } });
      res.json(data);
    })
  );

  const FEEDBACK_STATUSES = ['nuovo', 'in_lavoro', 'fatto', 'archiviato'];

  /** Il cantiere: Lumira parla con Elayra del funzionamento dell'app. La conversazione vive solo sul suo dispositivo. */
  app.post(
    '/api/admin/cantiere',
    requireAuth,
    requireAdmin,
    route(async (req, res) => {
      const raw: unknown[] = Array.isArray(req.body?.messages) ? req.body.messages.slice(-40) : [];
      const turns = raw
        .map((m) => m as { role?: unknown; content?: unknown })
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .map((m) => ({ role: m.role as 'user' | 'assistant', content: String(m.content).slice(0, config.maxMessageChars) }));
      if (!turns.length || turns[turns.length - 1].role !== 'user') throw new HttpError(400, 'Scrivi qualcosa a Elayra');
      const content = await aiService.cantiereReply(turns);
      await recordUsage(req.user, 'chat', config.model).catch(() => undefined);
      res.json({ content });
    })
  );

  app.get(
    '/api/admin/feedback',
    requireAuth,
    requireAdmin,
    route(async (_req, res) => {
      const { data } = await adminDb<Record<string, unknown>[]>(
        'app_feedback?select=id,category,area,summary,severity,status,admin_note,created_at,updated_at&order=created_at.desc&limit=500'
      );
      res.json({ feedback: data || [] });
    })
  );

  app.patch(
    '/api/admin/feedback/:id',
    requireAuth,
    requireAdmin,
    route(async (req, res) => {
      const id = String(req.params.id || '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'Feedback non valido');
      const body: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (req.body?.status !== undefined) {
        if (!FEEDBACK_STATUSES.includes(req.body.status)) throw new HttpError(400, 'Stato non valido');
        body.status = req.body.status;
      }
      if (req.body?.adminNote !== undefined) {
        if (req.body.adminNote !== null && typeof req.body.adminNote !== 'string') throw new HttpError(400, 'Nota non valida');
        body.admin_note = (req.body.adminNote || '').trim().slice(0, 4000) || null;
      }
      await adminDb(`app_feedback?id=eq.${id}`, { method: 'PATCH', body });
      res.status(204).end();
    })
  );

  // ── Backoffice: gestione delle persone ───────────────────────────────

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const targetId = (req: Request) => {
    const id = String(req.params.id || '');
    if (!UUID_RE.test(id)) throw new HttpError(400, 'Persona non valida');
    if (id === (req as AuthedRequest).user.id) throw new HttpError(400, 'Non puoi farlo sul tuo account');
    return id;
  };
  const cleanReason = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 500) || null : null);
  /** Errori delle funzioni del database tradotti in messaggi chiari. */
  const adminRpc = async (fn: string, body: Record<string, unknown>) => {
    try {
      return await adminDb(`rpc/${fn}`, { method: 'POST', body });
    } catch (e) {
      const text = dbErrorText(e);
      if (text.includes('cannot_touch_admin')) throw new HttpError(400, 'Non si può fare su un account amministratore');
      if (text.includes('user_not_found')) throw new HttpError(404, 'Persona non trovata');
      throw e;
    }
  };
  const forgetCaches = (id: string) => {
    disabledCache.delete(id);
    adminCache.delete(id);
  };

  app.post(
    '/api/admin/users/:id/disable',
    requireAuth,
    requireAdmin,
    route(async (req, res) => {
      const id = targetId(req);
      const disabled = req.body?.disabled !== false;
      await adminRpc('admin_set_disabled', { uid: id, disabled, reason: cleanReason(req.body?.reason) });
      forgetCaches(id);
      res.status(204).end();
    })
  );

  app.post(
    '/api/admin/users/:id/ban',
    requireAuth,
    requireAdmin,
    route(async (req, res) => {
      const id = targetId(req);
      await adminRpc('admin_ban', { uid: id, reason: cleanReason(req.body?.reason) });
      forgetCaches(id);
      res.status(204).end();
    })
  );

  app.get(
    '/api/admin/blocked',
    requireAuth,
    requireAdmin,
    route(async (_req, res) => {
      const { data } = await adminDb<Record<string, unknown>[]>(
        'blocked_emails?select=email,shown_email,reason,created_at&order=created_at.desc&limit=500'
      );
      res.json({ blocked: data || [] });
    })
  );

  app.post(
    '/api/admin/unban',
    requireAuth,
    requireAdmin,
    route(async (req, res) => {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 320) : '';
      if (!email.includes('@')) throw new HttpError(400, 'Email non valida');
      await adminRpc('admin_unban', { addr: email });
      disabledCache.clear();
      res.status(204).end();
    })
  );

  app.delete(
    '/api/admin/users/:id',
    requireAuth,
    requireAdmin,
    route(async (req, res) => {
      const id = targetId(req);
      if (await isAdmin(id)) throw new HttpError(400, 'Non si può fare su un account amministratore');
      // Un abbonamento pagato va chiuso su Stripe, altrimenti continuerebbe a essere addebitato.
      const { data: subs } = await adminDb<{ stripe_subscription_id: string; status: string }[]>(
        `subscriptions?select=stripe_subscription_id,status&user_id=eq.${id}`
      );
      for (const sub of subs || []) {
        if (['active', 'trialing', 'past_due', 'unpaid', 'incomplete'].includes(sub.status)) {
          await cancelSubscriptionNow(sub.stripe_subscription_id);
        }
      }
      // Foto e documenti caricati.
      const { data: files } = await adminDb<{ bucket: string; name: string }[]>('rpc/admin_user_files', {
        method: 'POST',
        body: { uid: id },
      });
      const byBucket = new Map<string, string[]>();
      for (const f of files || []) byBucket.set(f.bucket, [...(byBucket.get(f.bucket) || []), f.name]);
      for (const [bucket, names] of byBucket) await adminStorageRemove(bucket, names);
      await adminRpc('admin_delete_user', { uid: id });
      forgetCaches(id);
      res.status(204).end();
    })
  );

  const GRANTABLE: PlanId[] = ['forgia', 'part', 'full', 'h24'];

  app.post(
    '/api/admin/users/:id/grants',
    requireAuth,
    requireAdmin,
    route(async (req, res) => {
      const id = String(req.params.id || '');
      if (!UUID_RE.test(id)) throw new HttpError(400, 'Persona non valida');
      const plan = req.body?.plan;
      if (!GRANTABLE.includes(plan)) throw new HttpError(400, 'Piano non valido');
      const startsAt = req.body?.startsAt ? new Date(req.body.startsAt) : new Date();
      if (Number.isNaN(startsAt.getTime())) throw new HttpError(400, 'Data di inizio non valida');
      let endsAt: string;
      if (req.body?.endsAt === 'forever') {
        endsAt = 'infinity';
      } else {
        const end = new Date(req.body?.endsAt);
        if (Number.isNaN(end.getTime())) throw new HttpError(400, 'Data di fine non valida');
        if (end.getTime() <= Math.max(startsAt.getTime(), Date.now())) throw new HttpError(400, 'La fine deve essere nel futuro');
        endsAt = end.toISOString();
      }
      const { data } = await adminDb<{ id: string }[]>('plan_grants', {
        method: 'POST',
        body: { user_id: id, plan, starts_at: startsAt.toISOString(), ends_at: endsAt, source: 'admin' },
        prefer: 'return=representation',
      });
      res.status(201).json({ id: data?.[0]?.id });
    })
  );

  app.delete(
    '/api/admin/grants/:grantId',
    requireAuth,
    requireAdmin,
    route(async (req, res) => {
      const grantId = String(req.params.grantId || '');
      if (!UUID_RE.test(grantId)) throw new HttpError(400, 'Piano non valido');
      // Si chiude adesso invece di cancellare la riga: resta la storia di cosa era stato regalato.
      await adminDb(`plan_grants?id=eq.${grantId}`, { method: 'PATCH', body: { ends_at: new Date().toISOString() } });
      res.status(204).end();
    })
  );

  // ── Chat con Elayra ────────────────────────────────────────────────────

  app.get(
    '/api/chat/history',
    requireAuth,
    route(async (req, res) => {
      // Ogni giorno la chat riparte: i giorni passati diventano pagine del Diario.
      const timeZone = timeZoneOf(req);
      await closePastDays(req.user, timeZone).catch((e) =>
        console.error('Close days error:', e instanceof Error ? e.message : e)
      );
      const { data } = await db<MessageRow[]>(
        req.user,
        'chat_messages?select=id,role,content,journaled,created_at&order=created_at.desc&limit=60'
      );
      const today = localDay(new Date(), timeZone);
      res.json({ messages: (data || []).filter((m) => localDay(m.created_at, timeZone) === today).reverse() });
    })
  );

  // La pergamena: tutte le conversazioni come una sola, dalla più recente, 20 messaggi alla volta.
  app.get(
    '/api/chat/archive',
    requireAuth,
    route(async (req, res) => {
      const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
      const before = typeof req.query.before === 'string' && !Number.isNaN(Date.parse(req.query.before)) ? req.query.before : '';
      const filter = before ? `&created_at=lt.${encodeURIComponent(new Date(before).toISOString())}` : '';
      const { data } = await db<MessageRow[]>(
        req.user,
        `chat_messages?select=id,role,content,created_at&order=created_at.desc&limit=${limit + 1}${filter}`
      );
      const rows = data || [];
      res.json({
        messages: rows.slice(0, limit).reverse().map((m) => ({ ...m, content: m.role === 'assistant' ? stripMarks(m.content) : m.content })),
        hasMore: rows.length > limit,
      });
    })
  );

  // Il primo incontro con la fata: il suo saluto resta nella conversazione, così Elayra sa cosa ha chiesto.
  app.post(
    '/api/chat/greet',
    requireAuth,
    route(async (req, res) => {
      const text = typeof req.body?.content === 'string' ? req.body.content.trim().slice(0, 300) : '';
      if (!text) throw new HttpError(400, 'Saluto vuoto');
      const { count } = await db(req.user, 'chat_messages?select=id&limit=1', { prefer: 'count=exact' });
      if ((count ?? 0) > 0) return res.json({ saved: false });
      await db(req.user, 'chat_messages', { method: 'POST', body: { role: 'assistant', content: text } });
      res.json({ saved: true });
    })
  );

  /**
   * La conversazione fatta da visitatrice, prima di avere l'account (al massimo qualche messaggio):
   * entra nella chat solo se la chat è ancora vuota, così Elayra se la ricorda. Poi il saluto del ritorno.
   */
  app.post(
    '/api/chat/guest-import',
    requireAuth,
    route(async (req, res) => {
      const raw: unknown[] = Array.isArray(req.body?.messages) ? req.body.messages.slice(-2 * (GUEST_MESSAGES + 3)) : [];
      const turns = raw
        .map((m) => m as { role?: unknown; content?: unknown })
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        .map((m) => ({ role: m.role as 'user' | 'assistant', content: stripMarks(String(m.content)).slice(0, config.maxMessageChars) }))
        .filter((m) => m.content.trim());
      const greeting = typeof req.body?.greeting === 'string' ? req.body.greeting.trim().slice(0, 300) : '';
      if (!turns.some((m) => m.role === 'user')) return res.json({ imported: false });
      const { count } = await db(req.user, 'chat_messages?select=id&limit=1', { prefer: 'count=exact' });
      if ((count ?? 0) > 0) return res.json({ imported: false });
      // Uno alla volta, perché restino nell'ordine in cui sono stati scritti.
      for (const m of [...turns, ...(greeting ? [{ role: 'assistant' as const, content: greeting }] : [])]) {
        await db(req.user, 'chat_messages', { method: 'POST', body: m });
      }
      res.json({ imported: true });
    })
  );

  app.post(
    '/api/chat',
    requireAuth,
    route(async (req, res) => {
      // «Oggi» nel Percorso: la chat si apre lì. Al primo tocco (kickoff) la persona non ha scritto niente: parla Elayra.
      const focusToday = req.body?.focus === 'today';
      const kickoff = focusToday && req.body?.kickoff === true;
      const content = kickoff ? KICKOFF_TURN : typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      if (!content) throw new HttpError(400, 'Il messaggio è vuoto');
      if (content.length > config.maxMessageChars) throw new HttpError(413, 'Il messaggio è troppo lungo');

      const account = await loadAccount(req.user);
      // Chi scrive che sta male davvero riceve sempre una risposta, con il modello migliore, anche a limiti finiti.
      const crisis = kickoff ? null : detectCrisis(content);
      if (!crisis) {
        requireQuota(account);
        await requireFreeBudget(account);
      }
      const model = crisis || account.plan.tier === 'full' ? config.model : config.lightModel;

      // La Daily Light scritta in chat: il messaggio diventa anche l'intenzione del mattino o la chiusura della sera.
      let ritualDone: { kind: 'morning' | 'evening'; both: boolean } | null = null;
      if (req.body?.ritual === 'morning' || req.body?.ritual === 'evening') {
        const kind = req.body.ritual as 'morning' | 'evening';
        const day = parseDay(req.body?.day);
        try {
          await saveRitual(req.user, kind, content, day);
          const today = await ritualsOfDay(req.user, day);
          // Con entrambi i rituali arrivano le tre carte, ma solo da quando i Tarocchi sono aperti (La Fiamma).
          ritualDone = { kind, both: Boolean(today.morning && today.evening) && levelAllows('tarot', await levelFor(req.user)) };
        } catch (e) {
          // Già fatto oggi: il messaggio resta una normale frase della conversazione.
          if (!(e instanceof HttpError && e.status === 409)) throw e;
        }
      }

      // Dove si trova la persona nella scoperta dell'app: se manca, Elayra risponde lo stesso.
      const discoveryText = crisis
        ? CRISIS_CONTEXT
        : await loadDiscovery(req.user, timeZoneOf(req))
            .then(discoveryContext)
            .catch(() => undefined);
      // I passi nell'app da quando ha lasciato la chat: solo nel contesto di questa risposta, mai salvati.
      const trail = crisis ? '' : trailContext(parseTrail(req.body?.trail));
      const todayText =
        focusToday && !crisis
          ? await loadTodayMemory(req.user, timeZoneOf(req), account.elayraNotes)
              .then((m) => todayContext(m, { kickoff }))
              .catch(() => '')
          : '';
      const discovery = [discoveryText, trail, todayText].filter(Boolean).join('\n\n') || undefined;

      const { data: recent } = await db<MessageRow[]>(
        req.user,
        `chat_messages?select=id,role,content,journaled,created_at&order=created_at.desc&limit=${config.historyWindow}`
      );
      // Ogni frase della persona porta il momento in cui è stata scritta, e quella nuova dice che ore sono adesso:
      // così Elayra non chiede "stasera" di una serata di giorni fa.
      const timeZone = timeZoneOf(req);
      const past = (recent || []).reverse();
      const history: ChatTurn[] = past.map((m) => ({
        role: m.role,
        content: m.role === 'user' && m.created_at ? stampPast(m.content, m.created_at, timeZone) : m.content,
      }));
      const lastAt = past.length ? past[past.length - 1].created_at : null;
      const ritualNote = ritualDone
        ? ritualDone.kind === 'morning'
          ? '(La persona ha scritto questo come intenzione del mattino della Daily Light, ed è stata salvata. Accoglila in poche righe, senza correggerla.' +
            (ritualDone.both ? ' Ha completato entrambi i rituali di oggi: dille che le sue tre carte stanno arrivando.)' : ' Ricordale con leggerezza che stasera c’è la chiusura.)')
          : '(La persona ha scritto questo come chiusura della giornata della Daily Light, ed è stata salvata. Accoglila in poche righe, con calore.' +
            (ritualDone.both ? ' Ha completato entrambi i rituali di oggi: dille che le sue tre carte stanno arrivando.)' : ')')
        : '';
      const stampedNow = stampNow(ritualNote ? `${ritualNote}\n${content}` : content, new Date(), timeZone, lastAt);

      // Il primo tocco su «Sceglilo con Elayra» non è una frase della persona: non si salva.
      const { data: saved } = kickoff
        ? { data: null as MessageRow[] | null }
        : await db<MessageRow[]>(req.user, 'chat_messages', {
            method: 'POST',
            body: { role: 'user', content },
            prefer: 'return=representation',
          });

      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      const send = (event: string, payload: unknown) => {
        // Se la connessione è caduta (telefono in movimento) si smette di scrivere, ma la risposta si completa e si salva:
        // riaprendo la chat la persona la trova intera.
        if (res.destroyed || res.writableEnded) return;
        res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
      };
      send('user', { id: saved?.[0]?.id });
      // Il riquadro con i numeri di aiuto compare subito, prima ancora della risposta.
      if (crisis) send('crisis', { kind: crisis });
      if (ritualDone) send('ritual', ritualDone);

      const abort = new AbortController();

      try {
        const raw = await aiService.streamElayraReply([...history, { role: 'user', content: stampedNow }], {
          nickname: account.nickname,
          hasHistory: history.length > 0,
          personalNotes: account.elayraNotes,
          discovery,
          onDelta: (text) => send('delta', { text }),
          onReset: () => send('reset', {}),
          signal: abort.signal,
          model,
        });
        const reply = crisis ? calmReply(raw) : raw;
        await recordUsage(req.user, 'chat', model);
        const { data: assistant } = await db<MessageRow[]>(req.user, 'chat_messages', {
          method: 'POST',
          body: { role: 'assistant', content: reply },
          prefer: 'return=representation',
        });
        send('done', { id: assistant?.[0]?.id, content: reply });
        // Elayra ha chiesto il consenso a crescere o un parere sull'app: si annota, così non lo richiede ogni giorno.
        const asked: Record<string, string> = {};
        if (/\[\[\s*consenso\s*\]\]/i.test(reply)) asked.training_consent_asked_at = new Date().toISOString();
        if (/\[\[\s*ascolto\s*\]\]/i.test(reply)) asked.feedback_asked_at = new Date().toISOString();
        // La persona ha detto come vuole essere chiamata.
        const named = /\[\[\s*nome\s*:\s*([^\]\n]{2,40}?)\s*\]\]/i.exec(reply)?.[1]?.replace(/[<>"]/g, '').trim();
        if (named && named.length >= 2) asked.nickname = named;
        if (Object.keys(asked).length) {
          await db(req.user, `profiles?id=eq.${req.user.id}`, { method: 'PATCH', body: asked }).catch(() => undefined);
        }
        // Il Percorso: impegno di oggi, esito dell'impegno precedente, lato esoterico. Un errore qui non rovina la chat.
        if (!crisis) await actOnPathMarks(req.user, reply, timeZoneOf(req)).catch((e) => console.error('Path marks error:', e instanceof Error ? e.message : e));
        // La persona ha detto qualcosa sull'app: Elayra lo riassume, in forma anonima, nella bacheca di Lumira.
        if (!crisis && /\[\[\s*nota\s*\]\]/i.test(reply)) {
          await collectFeedback(req.user, [...history, { role: 'user', content }, { role: 'assistant', content: reply }]);
        }

        // Ogni tanto Elayra valuta se c'è un progetto da portare nella Forgia. Un errore qui non rovina la chat.
        try {
          const invite = crisis || focusToday ? null : await maybeProposeForge(req.user, [...history, { role: 'user', content }]);
          if (invite) send('elayra', { content: invite });
        } catch (e) {
          console.error('Forge check error:', e instanceof Error ? e.message : e);
        }
      } catch (e) {
        if (!abort.signal.aborted) {
          console.error('Chat error:', e instanceof Error ? e.message : e);
          // Senza risposta il messaggio non resta in sospeso: riprovando non si accumulano doppioni.
          if (saved?.[0]?.id) {
            await db(req.user, `chat_messages?id=eq.${saved[0].id}`, { method: 'DELETE' }).catch(() => undefined);
          }
          const message =
            translateError(e instanceof HttpError ? e.message : 'In questo momento non riesco a risponderti. Riprova tra poco.');
          send('error', { message });
        }
      } finally {
        res.end();
      }
    })
  );

  // ── Diario: una pagina per giorno, scritta da sola ───────────────────────

  const timeZoneOf = (req: express.Request) => safeTimeZone(req.headers['x-timezone']);

  /**
   * Chiude i giorni già finiti: la conversazione di ognuno diventa una pagina di diario
   * con le parole della persona e ciò che è emerso. Al massimo tre giorni per volta.
   */
  const closePastDays = async (user: AuthedUser, timeZone: string) => {
    const { data } = await db<MessageRow[]>(
      user,
      'chat_messages?select=id,role,content,journaled,created_at&journaled=eq.false&order=created_at.asc&limit=400'
    );
    const days = pastDays((data || []) as DayMessage[], timeZone).slice(0, 3);
    for (const { day, messages } of days) {
      const words = messages.filter((m) => m.role === 'user').map((m) => m.content.trim()).filter(Boolean);
      if (words.length) {
        let analysis;
        try {
          analysis = await aiService.analyzeChatToEntry(messages.map((m) => ({ role: m.role, content: m.content })));
        } catch (e) {
          console.error('Diary page error:', e instanceof Error ? e.message : e);
          analysis = { mood: 5, energy: 'moderate' as const, sensation: '', contentSummary: '' };
        }
        await db(user, 'journal_entries?on_conflict=user_id,day', {
          method: 'POST',
          body: {
            day,
            user_words: words,
            mood: analysis.mood,
            energy: analysis.energy,
            sensation: analysis.sensation,
            content: analysis.contentSummary,
            light_points: pagePoints(words.join('\n\n')),
            created_at: messages[messages.length - 1].created_at,
          },
          prefer: 'resolution=ignore-duplicates',
        });
      }
      const ids = messages.map((m) => m.id).join(',');
      await db(user, `chat_messages?id=in.(${ids})`, { method: 'PATCH', body: { journaled: true } });
    }
  };

  // ── Journal ────────────────────────────────────────────────────────────

  app.get(
    '/api/journal',
    requireAuth,
    route(async (req, res) => {
      await closePastDays(req.user, timeZoneOf(req)).catch((e) =>
        console.error('Close days error:', e instanceof Error ? e.message : e)
      );
      const { data } = await db<EntryRow[]>(
        req.user,
        'journal_entries?select=*&order=day.desc.nullslast,created_at.desc&limit=400'
      );
      res.json({ entries: (data || []).map(toEntry) });
    })
  );

  /** "Termina e salva": la conversazione non ancora archiviata diventa una pagina di diario. */
  app.post(
    '/api/journal/from-chat',
    requireAuth,
    route(async (req, res) => {
      const { data: pending } = await db<MessageRow[]>(
        req.user,
        'chat_messages?select=id,role,content,journaled,created_at&journaled=eq.false&order=created_at.asc&limit=200'
      );
      const turns = pending || [];
      const userText = turns.filter((m) => m.role === 'user').map((m) => m.content).join('\n\n');
      if (!userText.trim()) throw new HttpError(400, 'Non c’è ancora niente da salvare');

      let analysis;
      try {
        analysis = await aiService.analyzeChatToEntry(turns.map((m) => ({ role: m.role, content: m.content })));
      } catch (e) {
        console.error('Analyze error:', e instanceof Error ? e.message : e);
        analysis = { mood: 5, energy: 'moderate' as const, sensation: '', contentSummary: userText };
      }

      const { data: created } = await db<EntryRow[]>(req.user, 'journal_entries', {
        method: 'POST',
        body: {
          mood: analysis.mood,
          energy: analysis.energy,
          sensation: analysis.sensation,
          content: analysis.contentSummary,
          light_points: calculateLightPoints(userText.length),
        },
        prefer: 'return=representation',
      });
      const ids = turns.map((m) => m.id).join(',');
      await db(req.user, `chat_messages?id=in.(${ids})`, { method: 'PATCH', body: { journaled: true } });
      res.status(201).json({ entry: toEntry(created[0]) });
    })
  );

  app.delete(
    '/api/journal/:id',
    requireAuth,
    route(async (req, res) => {
      if (!UUID.test(req.params.id)) throw new HttpError(400, 'Identificativo non valido');
      await db(req.user, `journal_entries?id=eq.${req.params.id}`, { method: 'DELETE' });
      res.status(204).end();
    })
  );

  // ── Rituali del mattino e della sera ───────────────────────────────────

  /** Accetta solo una data YYYY-MM-DD vicina a oggi (il "giorno" dipende dal fuso dell'utente). */
  const parseDay = (value: unknown): string => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400, 'Data non valida');
    const diff = Math.abs(Date.parse(`${value}T12:00:00Z`) - Date.now());
    if (Number.isNaN(diff) || diff > 36 * 3600 * 1000) throw new HttpError(400, 'Data non valida');
    return value;
  };

  app.get(
    '/api/rituals',
    requireAuth,
    route(async (req, res) => {
      const day = parseDay(req.query.day);
      const { data } = await db<RitualRow[]>(req.user, `rituals?select=kind,day,response,light_points&day=eq.${day}`);
      const find = (kind: string) => (data || []).find((r) => r.kind === kind) || null;
      res.json({ day, morning: find('morning'), evening: find('evening') });
    })
  );

  /** Salva l'intenzione del mattino o la chiusura della sera: dalla pagina Daily Light o scritta in chat con Elayra. */
  const saveRitual = async (user: AuthedUser, kind: unknown, raw: unknown, day: string): Promise<RitualRow> => {
    if (kind !== 'morning' && kind !== 'evening') throw new HttpError(400, 'Rituale non valido');
    const response = typeof raw === 'string' ? raw.trim() : '';
    if (!response) throw new HttpError(400, 'Scrivi almeno una parola');
    if (response.length > config.maxMessageChars) throw new HttpError(413, 'Il testo è troppo lungo');
    const { data: existing } = await db<RitualRow[]>(user, `rituals?select=kind,day,response,light_points&day=eq.${day}&kind=eq.${kind}`);
    if (existing && existing.length > 0) throw new HttpError(409, 'Per oggi questo rituale è già fatto');
    const { data } = await db<RitualRow[]>(user, 'rituals', {
      method: 'POST',
      body: { kind, day, response, light_points: RITUAL_LIGHT_POINTS },
      prefer: 'return=representation',
    });
    return data[0];
  };

  app.post(
    '/api/rituals',
    requireAuth,
    route(async (req, res) => {
      const ritual = await saveRitual(req.user, req.body?.kind, req.body?.response, parseDay(req.body?.day));
      res.status(201).json({ ritual });
    })
  );

  // ── Avvisi in chat: i momenti fissi della giornata ─────────────────────
  // Piccoli, fuori dai messaggi di Elayra, con "vai" e "ignora". Solo ciò che ha un'ora o un evento preciso:
  // ciò che dipende da come sta la persona (Forgia, Sincronicità, report) lo propone Elayra quando è il momento.

  app.get(
    '/api/nudges',
    requireAuth,
    route(async (req, res) => {
      const timeZone = timeZoneOf(req);
      const day = localDay(new Date(), timeZone);
      const yesterday = localDay(new Date(Date.now() - 24 * 3600 * 1000), timeZone);
      const [facts, latest, optOut] = await Promise.all([
        loadDiscovery(req.user, timeZone),
        db<{ day: string | null }[]>(req.user, 'journal_entries?select=day&order=day.desc.nullslast&limit=1'),
        tarotOptOut(req.user).catch(() => false),
      ]);
      const t = facts.today;
      const nudges: { kind: 'morning' | 'evening' | 'tarot' | 'diary'; page: string; day: string }[] = [];
      if (t && visiblePages(facts).includes('daily-light')) {
        if (!t.morning && t.hour >= 5 && t.hour < 17) nudges.push({ kind: 'morning', page: 'daily-light', day });
        if (!t.evening && (t.hour >= 17 || t.hour < 4)) nudges.push({ kind: 'evening', page: 'daily-light', day });
        if (t.morning && t.evening && !t.tarot && !optOut && levelAllows('tarot', facts.access)) nudges.push({ kind: 'tarot', page: 'tarot', day });
      }
      if (latest.data?.[0]?.day === yesterday) nudges.push({ kind: 'diary', page: 'diary', day: yesterday });
      res.json({ nudges });
    })
  );

  // E17 · Cosa ha scelto la persona su un promemoria (fatto, più tardi, non mi serve più).
  // La scelta vale nel suo browser; si scrive qualcosa solo se lascia un commento, come nota per Lumira.
  app.post(
    '/api/nudges/feedback',
    requireAuth,
    route(async (req, res) => {
      const kind = req.body?.kind;
      const choice = req.body?.choice;
      if (!['morning', 'evening', 'tarot', 'diary'].includes(kind)) throw new HttpError(400, 'Promemoria non valido');
      if (!['done', 'later', 'off'].includes(choice)) throw new HttpError(400, 'Scelta non valida');
      const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, 600) : '';
      if (comment) {
        await adminDb('app_feedback', {
          method: 'POST',
          body: [{ user_id: req.user.id, category: 'altro', area: 'promemoria', summary: `Promemoria ${kind}, scelta ${choice}: ${comment}`, severity: 1 }],
        });
      }
      res.status(204).end();
    })
  );

  // ── Il Percorso: i sette ingredienti, i traguardi, gli impegni ─────────

  type MilestoneRow = { id: string; ingredient: string; text: string; created_at: string };
  type CommitmentRow = { id: string; text: string; day: string; status: 'open' | 'done' | 'missed' };

  /** Il Percorso di una persona: gli ingredienti con i suoi traguardi, gli impegni, i giorni di pratica, la strada per la Forgia. */
  const loadPath = async (user: AuthedUser, timeZone: string) => {
    const today = localDay(new Date(), timeZone);
    const monthAgo = localDay(new Date(Date.now() - 30 * 86_400_000), timeZone);
    const weekAgo = localDay(new Date(Date.now() - 6 * 86_400_000), timeZone);
    const [milestones, commitments, days, access] = await Promise.all([
      db<MilestoneRow[]>(user, 'milestones?select=id,ingredient,text,created_at&order=created_at.asc&limit=500'),
      db<CommitmentRow[]>(user, `commitments?select=id,text,day,status&day=gte.${monthAgo}&order=day.desc&limit=40`),
      db<{ day: string }[]>(user, 'rpc/my_active_days', { method: 'POST', body: {} }),
      levelFor(user),
    ]);
    const done = access.done;
    const rows = commitments.data || [];
    const forge = forgeIngredientsMissing(done);
    return {
      ingredients: buildPath(done, milestones.data || []),
      done: done.length,
      forge: { open: levelAllows('forge', access), must: forge.must, more: forge.more },
      commitments: {
        today: rows.find((r) => r.day === today) ?? null,
        recent: rows.filter((r) => r.day !== today).slice(0, 14),
        kept: rows.filter((r) => r.status === 'done').length,
      },
      practiceDays: (days.data || []).filter((d) => d.day >= weekAgo).length,
    };
  };

  app.get(
    '/api/progress',
    requireAuth,
    route(async (req, res) => {
      res.json(await loadPath(req.user, timeZoneOf(req)));
    })
  );

  /** La persona conferma un traguardo che Elayra ha riconosciuto in chat. */
  app.post(
    '/api/milestones',
    requireAuth,
    route(async (req, res) => {
      const ingredient = req.body?.ingredient;
      const text = typeof req.body?.text === 'string' ? req.body.text.replace(/\s+/g, ' ').trim().slice(0, 280) : '';
      if (!isIngredient(ingredient)) throw new HttpError(400, 'Ingrediente non valido');
      if (text.length < 3) throw new HttpError(400, 'Racconta il traguardo in qualche parola');
      const before = await ingredientsDone(req.user);
      await db(req.user, 'milestones?on_conflict=user_id,ingredient,text', {
        method: 'POST',
        body: { ingredient, text },
        prefer: 'resolution=ignore-duplicates',
      });
      res.status(201).json({ ingredient, text, newIngredient: !before.includes(ingredient), path: await loadPath(req.user, timeZoneOf(req)) });
    })
  );

  /** Un traguardo segnato per errore si può togliere. */
  app.delete(
    '/api/milestones/:id',
    requireAuth,
    route(async (req, res) => {
      if (!UUID_RE.test(req.params.id)) throw new HttpError(400, 'Traguardo non valido');
      await db(req.user, `milestones?id=eq.${req.params.id}`, { method: 'DELETE' });
      res.status(204).end();
    })
  );

  /** L'impegno di oggi scelto toccando una delle proposte di Elayra (una sola al giorno: la nuova sostituisce la vecchia). */
  app.post(
    '/api/commitments',
    requireAuth,
    route(async (req, res) => {
      const text = typeof req.body?.text === 'string' ? req.body.text.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200) : '';
      if (text.length < 3) throw new HttpError(400, 'Scrivi la cosa da fare in qualche parola');
      const day = localDay(new Date(), timeZoneOf(req));
      await db(req.user, 'commitments?on_conflict=user_id,day', {
        method: 'POST',
        body: { text, day, status: 'open' },
        prefer: 'resolution=merge-duplicates',
      });
      res.status(201).json(await loadPath(req.user, timeZoneOf(req)));
    })
  );

  /** Dal Percorso si può segnare com'è andato un impegno, senza passare dalla chat. */
  app.post(
    '/api/commitments/:id',
    requireAuth,
    route(async (req, res) => {
      if (!UUID_RE.test(req.params.id)) throw new HttpError(400, 'Impegno non valido');
      const status = req.body?.status;
      if (status !== 'done' && status !== 'missed' && status !== 'open') throw new HttpError(400, 'Esito non valido');
      await db(req.user, `commitments?id=eq.${req.params.id}`, {
        method: 'PATCH',
        body: { status, checked_at: status === 'open' ? null : new Date().toISOString() },
      });
      res.status(204).end();
    })
  );

  // ── Forgia ─────────────────────────────────────────────────────────────

  const forgeState = async (user: AuthedUser) => {
    const [projects, matches] = await Promise.all([
      loadProjects(user),
      db<ForgeMatchRow[]>(user, 'rpc/forge_my_matches', { method: 'POST', body: {} }),
    ]);
    return {
      projects: projects.filter((p) => p.status !== 'archived' && p.status !== 'forming'),
      matches: matches.data || [],
      areas: FORGE_AREAS,
      skills: FORGE_SKILLS,
      maxProjects: MAX_FORGE_PROJECTS,
    };
  };

  /** Le ultime cose che la persona ha raccontato a Elayra. */
  const recentWords = async (user: AuthedUser, limit = 60): Promise<ChatTurn[]> => {
    const { data } = await db<MessageRow[]>(
      user,
      `chat_messages?select=id,role,content,journaled,created_at&role=eq.user&order=created_at.desc&limit=${limit}`
    );
    return (data || []).reverse().map((m) => ({ role: m.role, content: m.content }));
  };

  const projectOf = async (user: AuthedUser, id: string) => {
    if (!UUID.test(id)) throw new HttpError(400, 'Identificativo non valido');
    const { data } = await db<ForgeProjectRow[]>(user, `forge_projects?select=${PROJECT_COLS}&id=eq.${id}`);
    const row = data?.[0];
    if (!row) throw new HttpError(404, 'Progetto non trovato');
    return row;
  };

  const limitError = (e: unknown) => {
    if (dbErrorText(e).includes('forge_projects_limit')) {
      throw new HttpError(409, `Puoi avere al massimo ${MAX_FORGE_PROJECTS} progetti nella Forgia: archiviane uno per aggiungerne un altro.`);
    }
    throw e;
  };

  app.get(
    '/api/forge',
    requireAuth,
    levelGate('forge'),
    route(async (req, res) => {
      res.json(await forgeState(req.user));
    })
  );

  /**
   * Un nuovo progetto: Elayra lo cerca nei racconti (diverso da quelli che ci sono già).
   * Se la persona scrive di quale progetto si tratta, Elayra parte da lì.
   */
  app.post(
    '/api/forge/draft',
    requireAuth,
    levelGate('forge'),
    route(async (req, res) => {
      const hint = typeof req.body?.hint === 'string' ? req.body.hint.trim().slice(0, 600) : '';
      const turns = await recentWords(req.user, 40);
      if (turns.length < 3 && hint.length < 20) {
        throw new HttpError(400, 'Parla ancora un po’ con Elayra, o raccontami qui in qualche riga di quale progetto si tratta.');
      }
      const invite = await createForgeDraft(req.user, turns, hint || undefined).catch(limitError);
      if (!invite) throw new HttpError(404, 'Nelle nostre conversazioni non ho trovato un progetto nuovo. Raccontamelo in chat, o scrivilo qui.');
      res.status(201).json(await forgeState(req.user));
    })
  );

  /** Accettare (con correzioni), salvare modifiche, dire di no, archiviare o riprendere un progetto. */
  app.patch(
    '/api/forge/projects/:id',
    requireAuth,
    levelGate('forge'),
    route(async (req, res) => {
      const current = await projectOf(req.user, String(req.params.id));
      const action = req.body?.action;
      const now = new Date().toISOString();
      const edited = () => {
        const draft = sanitizeDraft({
          ...current,
          topic: typeof req.body?.topic === 'string' ? req.body.topic : current.topic,
          summary: typeof req.body?.summary === 'string' ? req.body.summary : current.summary,
          areas: Array.isArray(req.body?.areas) ? req.body.areas : current.areas,
          skills_offered: Array.isArray(req.body?.skillsOffered) ? req.body.skillsOffered : current.skills_offered,
          skills_needed: Array.isArray(req.body?.skillsNeeded) ? req.body.skillsNeeded : current.skills_needed,
        });
        if (!draft) throw new HttpError(400, 'Servono un titolo, una descrizione e almeno un’area');
        return draft;
      };
      const patch = (body: Record<string, unknown>) =>
        db(req.user, `forge_projects?id=eq.${current.id}`, { method: 'PATCH', body: { ...body, updated_at: now } }).catch(limitError);

      if (action === 'accept') {
        await patch({ ...edited(), status: 'active' });
        await db(req.user, 'rpc/forge_find_matches', { method: 'POST', body: { p_project: current.id } });
      } else if (action === 'save') {
        await patch({ ...edited() });
      } else if (action === 'decline') {
        await patch({ status: 'declined' });
      } else if (action === 'archive') {
        await patch({ status: 'archived' });
      } else if (action === 'reopen') {
        await patch({ status: 'draft' });
      } else {
        throw new HttpError(400, 'Azione non valida');
      }
      res.json(await forgeState(req.user));
    })
  );

  /** Elayra riscrive la descrizione di un progetto da ciò che la persona ne ha raccontato (proposta, non salvata). */
  app.post(
    '/api/forge/projects/:id/rewrite',
    requireAuth,
    levelGate('forge'),
    route(async (req, res) => {
      const current = await projectOf(req.user, String(req.params.id));
      const turns = await recentWords(req.user, 60);
      const draft = await aiService.assessForge(turns, { focus: `${current.topic}. ${current.summary}` });
      await recordUsage(req.user, 'forge', config.lightModel);
      if (!draft) throw new HttpError(404, 'Non ho trovato abbastanza nei tuoi racconti su questo progetto. Parlamene un po’ in chat.');
      res.json({ suggestion: draft });
    })
  );

  app.post(
    '/api/forge/matches/search',
    requireAuth,
    levelGate('forge'),
    route(async (req, res) => {
      const project = typeof req.body?.projectId === 'string' && UUID.test(req.body.projectId) ? req.body.projectId : null;
      const { data: found } = await db<number>(req.user, 'rpc/forge_find_matches', { method: 'POST', body: { p_project: project } });
      res.json({ ...(await forgeState(req.user)), found: typeof found === 'number' ? found : 0 });
    })
  );

  app.post(
    '/api/forge/matches/:id/respond',
    requireAuth,
    levelGate('forge'),
    route(async (req, res) => {
      if (!UUID.test(req.params.id)) throw new HttpError(400, 'Identificativo non valido');
      if (typeof req.body?.accept !== 'boolean') throw new HttpError(400, 'Risposta non valida');
      await db(req.user, 'rpc/forge_respond', { method: 'POST', body: { p_match: req.params.id, p_accept: req.body.accept } });
      res.json(await forgeState(req.user));
    })
  );

  app.get(
    '/api/forge/matches/:id/messages',
    requireAuth,
    levelGate('forge'),
    route(async (req, res) => {
      if (!UUID.test(req.params.id)) throw new HttpError(400, 'Identificativo non valido');
      const { data } = await db<ForgeMessageRow[]>(
        req.user,
        `forge_messages?select=id,sender_id,role,content,created_at&match_id=eq.${req.params.id}&order=created_at.desc&limit=200`
      );
      res.json({
        messages: (data || []).reverse().map((m) => ({
          id: m.id,
          from: m.role === 'elayra' ? 'elayra' : m.sender_id === req.user.id ? 'me' : 'them',
          content: m.content,
          createdAt: m.created_at,
        })),
      });
    })
  );

  app.post(
    '/api/forge/matches/:id/messages',
    requireAuth,
    levelGate('forge'),
    route(async (req, res) => {
      if (!UUID.test(req.params.id)) throw new HttpError(400, 'Identificativo non valido');
      const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
      if (!content) throw new HttpError(400, 'Il messaggio è vuoto');
      if (content.length > config.maxMessageChars) throw new HttpError(413, 'Il messaggio è troppo lungo');
      const account = await loadAccount(req.user);
      if (!account.plan.forgeRooms) {
        throw new HttpError(402, 'Per scrivere nelle stanze della Forgia serve almeno il piano Forgia (2,99 €/mese).');
      }
      // Se la stanza non è aperta per entrambi, le regole del database rifiutano la scrittura.
      const { data } = await db<ForgeMessageRow[]>(req.user, 'forge_messages', {
        method: 'POST',
        body: { match_id: req.params.id, sender_id: req.user.id, role: 'user', content },
        prefer: 'return=representation',
      }).catch(() => {
        throw new HttpError(403, 'Questa stanza non è aperta');
      });
      res.status(201).json({ message: { id: data[0].id, from: 'me', content, createdAt: data[0].created_at } });
    })
  );

  /** Elayra entra nella stanza: legge gli ultimi messaggi e risponde a chi l'ha chiamata. */
  app.post(
    '/api/forge/matches/:id/elayra',
    requireAuth,
    levelGate('forge'),
    route(async (req, res) => {
      if (!UUID.test(req.params.id)) throw new HttpError(400, 'Identificativo non valido');
      const request = typeof req.body?.request === 'string' ? req.body.request.trim() : '';
      if (!request) throw new HttpError(400, 'Scrivi cosa chiedere a Elayra');
      if (request.length > config.maxMessageChars) throw new HttpError(413, 'La richiesta è troppo lunga');

      const account = await loadAccount(req.user);
      if (!account.plan.forgeElayra) {
        throw new HttpError(402, 'Per avere Elayra nelle stanze serve il piano Part time o superiore.');
      }
      requireQuota(account);
      const { match } = await roomPartner(req.user, req.params.id);

      const { data: recent } = await db<ForgeMessageRow[]>(
        req.user,
        `forge_messages?select=id,sender_id,role,content,created_at&match_id=eq.${req.params.id}&order=created_at.desc&limit=60`
      );
      const me = account.nickname || 'Io';
      const other = match.other_nickname || 'L’altra persona';
      const transcript = (recent || []).reverse().map((m) => ({
        from: m.role === 'elayra' ? 'Elayra' : m.sender_id === req.user.id ? me : other,
        content: m.content,
      }));

      // La domanda resta nella stanza, visibile a entrambi, poi arriva la risposta di Elayra.
      await adminDb('forge_messages', {
        method: 'POST',
        body: { match_id: req.params.id, sender_id: req.user.id, role: 'user', content: `@Elayra ${request}` },
      });
      const reply = await aiService.forgeRoomAssist({ topic: match.topic, transcript, request, caller: me });
      await recordUsage(req.user, 'forge', config.model);
      const { data } = await adminDb<ForgeMessageRow[]>('forge_messages', {
        method: 'POST',
        body: { match_id: req.params.id, sender_id: null, role: 'elayra', content: reply || '…' },
        prefer: 'return=representation',
      });
      res.status(201).json({ message: { id: data[0].id, from: 'elayra', content: data[0].content, createdAt: data[0].created_at } });
    })
  );

  // ── Secretary Liria: la softwarehouse della Forgia ─────────────────────

  app.get(
    '/api/forge/liria',
    requireAuth,
    levelGate('forge'),
    route(async (req, res) => {
      const account = await loadAccount(req.user);
      const eligible = Boolean(account.plan.forgeElayra);
      res.json({
        eligible,
        email: config.liriaEmail,
        // Il codice sconto si vede solo dal piano Part time in su.
        discountCode: eligible ? config.liriaDiscountCode || null : null,
      });
    })
  );

  // Elayra mette in ordine la stanza in un brief per Liria; la persona lo legge e lo corregge prima di inviarlo.
  app.post(
    '/api/forge/matches/:id/liria/brief',
    requireAuth,
    levelGate('forge'),
    route(async (req, res) => {
      if (!UUID.test(req.params.id)) throw new HttpError(400, 'Identificativo non valido');
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 2000) : '';
      const account = await loadAccount(req.user);
      if (!account.plan.forgeElayra) {
        throw new HttpError(402, 'Il brief per Liria è incluso dal piano Part time in su.');
      }
      requireQuota(account);
      const { match } = await roomPartner(req.user, req.params.id);
      const { data: recent } = await db<ForgeMessageRow[]>(
        req.user,
        `forge_messages?select=id,sender_id,role,content,created_at&match_id=eq.${req.params.id}&order=created_at.desc&limit=120`
      );
      const me = account.nickname || 'Io';
      const other = match.other_nickname || 'L’altra persona';
      const transcript = (recent || []).reverse().map((m) => ({
        from: m.role === 'elayra' ? 'Elayra' : m.sender_id === req.user.id ? me : other,
        content: m.content,
      }));
      const brief = await aiService.liriaBrief({ topic: match.topic, transcript, notes });
      await recordUsage(req.user, 'forge', config.model);
      res.json({ brief, email: config.liriaEmail, subject: `Elayra · ${match.topic}`.slice(0, 120) });
    })
  );

  // Il brief confermato resta nella stanza, così anche l'altra persona sa cosa è stato chiesto a Liria.
  app.post(
    '/api/forge/matches/:id/liria/confirm',
    requireAuth,
    levelGate('forge'),
    route(async (req, res) => {
      if (!UUID.test(req.params.id)) throw new HttpError(400, 'Identificativo non valido');
      const brief = typeof req.body?.brief === 'string' ? req.body.brief.trim() : '';
      if (!brief) throw new HttpError(400, 'Il brief è vuoto');
      if (brief.length > 8000) throw new HttpError(413, 'Il brief è troppo lungo');
      const account = await loadAccount(req.user);
      if (!account.plan.forgeElayra) throw new HttpError(402, 'Il brief per Liria è incluso dal piano Part time in su.');
      await roomPartner(req.user, req.params.id);
      const who = account.nickname || 'Una di voi';
      await adminDb('forge_messages', {
        method: 'POST',
        body: {
          match_id: req.params.id,
          sender_id: null,
          role: 'elayra',
          content: `${who} ha confermato questo brief per Secretary Liria:\n\n${brief}`,
        },
      });
      res.status(201).json({ ok: true });
    })
  );

  // ── Collettivo: il cielo delle costellazioni ───────────────────────────

  app.get(
    '/api/sky',
    requireAuth,
    levelGate('collective'),
    route(async (req, res) => {
      const { data } = await db(req.user, 'rpc/sky_state', { method: 'POST', body: {} });
      res.json(data);
    })
  );

  app.post(
    '/api/sky/claim',
    requireAuth,
    levelGate('collective'),
    route(async (req, res) => {
      const id = typeof req.body?.constellation === 'string' ? req.body.constellation : '';
      if (!/^[A-Za-z]{2,4}$/.test(id)) throw new HttpError(400, 'Costellazione non valida');
      const skyName = typeof req.body?.skyName === 'string' ? req.body.skyName.trim() : '';
      try {
        const { data } = await db(req.user, 'rpc/claim_constellation', {
          method: 'POST',
          body: { p_id: id, p_sky_name: skyName || null },
        });
        res.status(201).json(data);
      } catch (e) {
        const detail = dbErrorText(e);
        if (detail.includes('not enough stars')) throw new HttpError(409, 'Non hai ancora abbastanza stelle per questa costellazione');
        if (detail.includes('already claimed')) throw new HttpError(409, 'Questa costellazione l’hai già reclamata');
        if (detail.includes('unknown constellation')) throw new HttpError(400, 'Costellazione non valida');
        if (detail.includes('sky name required')) throw new HttpError(428, 'Il tuo profilo è privato: scegli un nome da mostrare sulla costellazione');
        if (detail.includes('sky name invalid')) throw new HttpError(400, 'Il nome deve avere tra 2 e 40 caratteri');
        throw e;
      }
    })
  );

  // ── Tarocchi: una lettura in regalo per chi completa le due pratiche del giorno ─

  /** Apre una risposta in streaming (Server-Sent Events) e la chiude se il browser se ne va. */
  const openStream = (res: Response) => {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) abort.abort();
    });
    const send = (event: string, payload: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    return { send, signal: abort.signal, aborted: () => abort.signal.aborted };
  };

  type TarotRow = { id: string; day: string; cards: unknown; reading: string; created_at: string };
  const tarotView = (r: TarotRow) => ({ day: r.day, cards: describeCards(r.cards), reading: r.reading, createdAt: r.created_at });

  const tarotOptOut = async (user: AuthedUser) => {
    const { data } = await db<{ tarot_opt_out: boolean | null }[]>(user, 'profiles?select=tarot_opt_out');
    return Boolean(data?.[0]?.tarot_opt_out);
  };

  const ritualsOfDay = async (user: AuthedUser, day: string) => {
    const { data } = await db<RitualRow[]>(user, `rituals?select=kind,day,response,light_points&day=eq.${day}`);
    const find = (kind: string) => (data || []).find((r) => r.kind === kind) || null;
    return { morning: find('morning'), evening: find('evening') };
  };

  app.get(
    '/api/tarot',
    requireAuth,
    route(async (req, res) => {
      const day = parseDay(req.query.day);
      const [optOut, rituals, readings] = await Promise.all([
        tarotOptOut(req.user),
        ritualsOfDay(req.user, day),
        db<TarotRow[]>(req.user, `tarot_readings?select=id,day,cards,reading,created_at&day=eq.${day}`),
      ]);
      const row = readings.data?.[0];
      res.json({
        day,
        optOut,
        // Le carte arrivano solo da La Fiamma in poi: prima i rituali bastano a sé stessi.
        eligible: Boolean(rituals.morning && rituals.evening) && levelAllows('tarot', await levelFor(req.user)),
        reading: row && row.reading ? tarotView(row) : null,
      });
    })
  );

  /**
   * I giorni passati, dal più recente: intenzione, chiusura e carte di ciascuno.
   * Serve al riquadro accanto alla fontana per sfogliare i giorni senza aprire pagine.
   */
  app.get(
    '/api/days',
    requireAuth,
    route(async (req, res) => {
      const before = typeof req.query.before === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.before) ? req.query.before : null;
      const filter = before ? `&day=lt.${before}` : '';
      const [rituals, readings, books] = await Promise.all([
        db<RitualRow[]>(req.user, `rituals?select=kind,day,response&order=day.desc&limit=40${filter}`),
        db<TarotRow[]>(req.user, `tarot_readings?select=id,day,cards,reading,created_at&reading=neq.&order=day.desc&limit=20${filter}`),
        db<{ day: string }[]>(req.user, `book_reads?select=day&order=day.desc&limit=20${filter}`).catch(() => ({ data: [] as { day: string }[] })),
      ]);
      type Day = { day: string; morning: string | null; evening: string | null; tarot: ReturnType<typeof tarotView> | null };
      const days = new Map<string, Day>();
      const at = (day: string) => days.get(day) ?? days.set(day, { day, morning: null, evening: null, tarot: null }).get(day)!;
      for (const r of rituals.data || []) at(r.day)[r.kind === 'morning' ? 'morning' : 'evening'] = r.response;
      for (const t of readings.data || []) at(t.day).tarot = tarotView(t);
      // Un giorno in cui si è letto solo un capitolo è comunque un giorno da ritrovare.
      for (const b of books.data || []) at(b.day);
      const list = [...days.values()].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 14);
      const hasMore = (rituals.data?.length ?? 0) >= 40 || (readings.data?.length ?? 0) >= 20 || days.size > 14;
      res.json({ days: list, hasMore });
    })
  );

  // ── Specchio Quantico: un capitolo alla volta, quando Elayra lo propone ──

  const loadChapter = async (slug: string) => {
    const { data } = await adminDb<{ slug: string; title: string; body: string }[]>(
      `book_chapters?select=slug,title,body&slug=eq.${encodeURIComponent(slug)}`
    );
    if (!data?.[0]) throw new HttpError(404, 'Capitolo non trovato');
    return data[0];
  };

  /** I capitoli letti, con il giorno: per il diario e per "Il tuo giorno". */
  app.get(
    '/api/book/reads',
    requireAuth,
    route(async (req, res) => {
      const { data } = await db<{ slug: string; day: string }[]>(req.user, 'book_reads?select=slug,day&order=day.desc');
      res.json({
        book: BOOK_TITLE,
        reads: (data || []).map((r) => ({ ...r, title: chapterBySlug(r.slug)?.title || r.slug })),
      });
    })
  );

  /** La nota dell'autrice: la cornice di lettura, sempre accessibile a chi ha un account. */
  app.get(
    '/api/book/nota',
    requireAuth,
    route(async (_req, res) => {
      res.json({ chapter: await loadChapter('nota'), book: BOOK_TITLE });
    })
  );

  /** Apre un capitolo che Elayra ha proposto: diventa l'appendice del diario di quel giorno. */
  app.post(
    '/api/book/:slug/open',
    requireAuth,
    route(async (req, res) => {
      const slug = String(req.params.slug);
      const meta = chapterBySlug(slug);
      if (!meta) throw new HttpError(404, 'Capitolo non trovato');
      const day = parseDay(req.body?.day);
      const { data: already } = await db<{ slug: string; day: string }[]>(req.user, `book_reads?select=slug,day&slug=eq.${slug}`);
      if (!already?.length) {
        const mark = encodeURIComponent(`*[[capitolo:${slug}]]*`);
        const { data: offered } = await db<{ id: string }[]>(
          req.user,
          `chat_messages?select=id&role=eq.assistant&content=like.${mark}&limit=1`
        );
        if (!offered?.length) throw new HttpError(403, 'Questo capitolo si apre quando Elayra te lo propone.');
        await db(req.user, 'book_reads', { method: 'POST', body: { slug, day } });
      }
      const chapter = await loadChapter(slug);
      res.json({ chapter: { ...chapter, title: meta.title }, day: already?.[0]?.day || day });
    })
  );

  /** Rileggere un capitolo già ricevuto. */
  app.get(
    '/api/book/:slug',
    requireAuth,
    route(async (req, res) => {
      const slug = String(req.params.slug);
      const meta = chapterBySlug(slug);
      if (!meta) throw new HttpError(404, 'Capitolo non trovato');
      const { data } = await db<{ day: string }[]>(req.user, `book_reads?select=day&slug=eq.${slug}`);
      if (!data?.length) throw new HttpError(403, 'Questo capitolo si apre quando Elayra te lo propone.');
      res.json({ chapter: { ...(await loadChapter(slug)), title: meta.title }, day: data[0].day });
    })
  );

  // ── Lore: Specchio Quantico da sfogliare. Tre capitoli per tutti, il libro intero dal piano Part time ──

  /** Chi chiama, se ha fatto l'accesso; altrimenti null (la pagina Lore è aperta anche a chi visita). */
  const optionalUser = async (req: Request): Promise<AuthedUser | null> => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) return null;
    try {
      const user = await getUserFromToken(token);
      if (await userDisabled(user.id)) return null;
      if (user.aal !== 'aal2' && (await userHasTotp(user.id))) return null;
      return user;
    } catch {
      return null;
    }
  };
  const hasWholeBook = async (user: AuthedUser | null) => {
    if (!user) return false;
    const account = await loadAccount(user).catch(() => null);
    return account?.plan.tier === 'full';
  };

  app.get(
    '/api/lore',
    route(async (req, res) => {
      const user = await optionalUser(req);
      const whole = await hasWholeBook(user);
      const read = user
        ? new Set(((await db<{ slug: string }[]>(user, 'book_reads?select=slug').catch(() => ({ data: [] }))).data || []).map((r) => r.slug))
        : new Set<string>();
      res.json({
        book: BOOK_TITLE,
        whole,
        signedIn: Boolean(user),
        free: LORE_FREE,
        chapters: BOOK_CATALOG.map((c) => ({
          slug: c.slug,
          title: c.title,
          open: whole || isLoreFree(c.slug) || read.has(c.slug),
          free: isLoreFree(c.slug),
        })),
      });
    })
  );

  app.get(
    '/api/lore/:slug',
    route(async (req, res) => {
      const slug = String(req.params.slug);
      const meta = slug === 'nota' ? { title: "Nota dell'autrice" } : chapterBySlug(slug);
      if (!meta) throw new HttpError(404, 'Capitolo non trovato');
      if (!isLoreFree(slug)) {
        const user = await optionalUser(req);
        const whole = await hasWholeBook(user);
        const read = user && !whole ? (await db<{ slug: string }[]>(user, `book_reads?select=slug&slug=eq.${slug}`)).data || [] : [];
        if (!whole && !read.length) {
          throw Object.assign(new HttpError(user ? 403 : 401, 'Il libro intero si legge dal piano Part time.'), { code: 'plan' });
        }
      }
      res.json({ chapter: { ...(await loadChapter(slug)), title: meta.title }, book: BOOK_TITLE });
    })
  );

  // ── Chi visita senza account può scambiare tre messaggi con Elayra ──

  /** Messaggi al giorno per tutti gli ospiti insieme. */
  const GUEST_DAILY_CAP = 300;

  const visitorOf = (req: Request) => {
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const ip = String(req.headers['x-real-ip'] || '') || fwd || req.socket.remoteAddress || '';
    const day = new Date().toISOString().slice(0, 10);
    return createHash('sha256').update(`${config.supabaseSecretKey}|guest|${day}|${ip}`).digest('hex');
  };

  // Il promemoria del mattino. Lo chiama Supabase ogni mattina (pg_cron), con la chiave che solo il database conosce.
  app.post(
    '/api/cron/morning-reminders',
    route(async (req, res) => {
      const key = String(req.get('x-cron-key') || '');
      const { data: ok } = key.length >= 32 ? await adminDb<boolean>('rpc/check_cron_key', { method: 'POST', body: { p_key: key } }) : { data: false };
      if (ok !== true) throw new HttpError(401, 'Chiave non valida');
      if (!config.resendApiKey) {
        res.json({ sent: 0, skipped: 'no-email-key' });
        return;
      }
      const { data: people } = await adminDb<{ user_id: string; email: string; nickname: string | null }[]>('rpc/morning_reminder_recipients', {
        method: 'POST',
        body: {},
      });
      const proto = String(req.get('x-forwarded-proto') || req.protocol).split(',')[0];
      const apiUrl = `${proto}://${req.get('host')}`;
      const done: string[] = [];
      let failed = 0;
      for (const p of people ?? []) {
        try {
          const mail = morningEmail({ nickname: p.nickname, userId: p.user_id, apiUrl });
          if (await sendEmail({ to: p.email, ...mail })) done.push(p.user_id);
        } catch (e) {
          failed += 1;
          console.error('promemoria non inviato', (e as Error).message);
        }
      }
      if (done.length) await adminDb('rpc/mark_morning_reminded', { method: 'POST', body: { p_ids: done } });
      res.json({ sent: done.length, failed });
    })
  );

  // Il "com'è andata?" della sera: a chi ha scelto un impegno oggi e ha chiesto di riceverlo.
  app.post(
    '/api/cron/checkin-reminders',
    route(async (req, res) => {
      const key = String(req.get('x-cron-key') || '');
      const { data: ok } = key.length >= 32 ? await adminDb<boolean>('rpc/check_cron_key', { method: 'POST', body: { p_key: key } }) : { data: false };
      if (ok !== true) throw new HttpError(401, 'Chiave non valida');
      if (!config.resendApiKey) {
        res.json({ sent: 0, skipped: 'no-email-key' });
        return;
      }
      const { data: people } = await adminDb<{ user_id: string; email: string; nickname: string | null; commitment: string }[]>(
        'rpc/checkin_reminder_recipients',
        { method: 'POST', body: {} }
      );
      const proto = String(req.get('x-forwarded-proto') || req.protocol).split(',')[0];
      const apiUrl = `${proto}://${req.get('host')}`;
      const done: string[] = [];
      let failed = 0;
      for (const p of people ?? []) {
        try {
          const mail = checkinEmail({ nickname: p.nickname, userId: p.user_id, apiUrl, commitment: p.commitment });
          if (await sendEmail({ to: p.email, ...mail })) done.push(p.user_id);
        } catch (e) {
          failed += 1;
          console.error('promemoria della sera non inviato', (e as Error).message);
        }
      }
      if (done.length) await adminDb('rpc/mark_checkin_reminded', { method: 'POST', body: { p_ids: done } });
      res.json({ sent: done.length, failed });
    })
  );

  // "Non riceverla più": un clic dall'email, senza dover entrare.
  const unsubscribe = route(async (req, res) => {
    const u = String(req.query.u || '');
    const t = String(req.query.t || '');
    const kind = req.query.k === 'checkin' ? 'checkin' : 'morning';
    if (!UUID_RE.test(u) || !reminderTokenOk(u, t, kind)) throw new HttpError(400, 'Link non valido');
    await adminDb(`profiles?id=eq.${u}`, { method: 'PATCH', body: kind === 'checkin' ? { checkin_reminder: false } : { morning_reminder: false } });
    if (req.method === 'POST') {
      res.status(204).end();
      return;
    }
    res
      .type('html')
      .send(
        `<!doctype html><html lang="it"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Elayra</title><body style="margin:0;background:#f6efe2;font-family:Georgia,serif;color:#2b2723;"><div style="max-width:460px;margin:12vh auto;padding:24px;"><p style="font-size:20px;line-height:1.5;">Fatto: non riceverai più ${kind === 'checkin' ? "l'email della sera" : 'il promemoria del mattino'}.</p><p style="font-size:16px;line-height:1.6;">Se cambi idea, lo riaccendi dal tuo profilo.</p><p><a href="${config.appUrl}/profile" style="color:#5a3a10;">Vai al profilo</a></p></div></body></html>`
      );
  });
  app.get('/api/reminders/unsubscribe', unsubscribe);
  app.post('/api/reminders/unsubscribe', unsubscribe);

  app.post(
    '/api/guest/chat',
    route(async (req, res) => {
      const raw: unknown[] = Array.isArray(req.body?.messages) ? req.body.messages : [];
      const turns: ChatTurn[] = raw
        .filter((m): m is { role: string; content: string } => !!m && typeof m === 'object' && typeof (m as { content?: unknown }).content === 'string')
        .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content).trim() } as ChatTurn))
        .filter((m) => m.content);
      const mine = turns.filter((t) => t.role === 'user');
      if (!mine.length || turns[turns.length - 1].role !== 'user') throw new HttpError(400, 'Il messaggio è vuoto');
      if (mine.length > GUEST_MESSAGES && !detectCrisis(mine[mine.length - 1].content)) {
        throw Object.assign(new HttpError(429, 'Per continuare a parlare con Elayra crea il tuo spazio.'), { code: 'guest_limit' });
      }
      if (mine.some((t) => t.content.length > 800) || turns.some((t) => t.content.length > 4000)) {
        throw new HttpError(413, 'Il messaggio è troppo lungo');
      }
      // Chi scrive che sta male riceve sempre una risposta, anche oltre i tre messaggi.
      const crisis = detectCrisis(mine[mine.length - 1].content);
      const { data: ok } = await adminDb<boolean>('rpc/guest_chat_take', {
        method: 'POST',
        // Un piccolo margine per chi ricarica la pagina; e un tetto per tutti, per i costi:
        // 300 messaggi al giorno restano sotto i 30 $ al mese anche nel caso peggiore (budget: 50 $).
        body: { p_visitor: visitorOf(req), p_per_visitor: GUEST_MESSAGES + 3, p_per_day: GUEST_DAILY_CAP },
      });
      if (ok !== true && !crisis) {
        throw Object.assign(new HttpError(429, 'Per continuare a parlare con Elayra crea il tuo spazio.'), { code: 'guest_limit' });
      }
      const reply = await aiService.guestReply(turns.slice(-2 * GUEST_MESSAGES), {
        crisis: Boolean(crisis),
        trail: crisis ? '' : trailContext(parseTrail(req.body?.trail)),
      });
      res.json({ content: crisis ? calmReply(reply) : reply, left: Math.max(0, GUEST_MESSAGES - mine.length), ...(crisis ? { crisis } : {}) });
    })
  );

  app.get(
    '/api/tarot/readings',
    requireAuth,
    levelGate('tarot'),
    route(async (req, res) => {
      const { data } = await db<TarotRow[]>(
        req.user,
        "tarot_readings?select=id,day,cards,reading,created_at&reading=neq.&order=day.desc&limit=60"
      );
      res.json({ readings: (data || []).map(tarotView), optOut: await tarotOptOut(req.user) });
    })
  );

  app.post(
    '/api/tarot/settings',
    requireAuth,
    route(async (req, res) => {
      if (typeof req.body?.optOut !== 'boolean') throw new HttpError(400, 'Azione non valida');
      await db(req.user, `profiles?id=eq.${req.user.id}`, { method: 'PATCH', body: { tarot_opt_out: req.body.optOut } });
      res.json({ optOut: req.body.optOut });
    })
  );

  app.post(
    '/api/tarot/reading',
    requireAuth,
    levelGate('tarot'),
    route(async (req, res) => {
      const day = parseDay(req.body?.day);
      const rituals = await ritualsOfDay(req.user, day);
      if (!rituals.morning || !rituals.evening) {
        throw new HttpError(403, 'La lettura si apre quando completi entrambe le pratiche del giorno');
      }
      const { data: existing } = await db<TarotRow[]>(
        req.user,
        `tarot_readings?select=id,day,cards,reading,created_at&day=eq.${day}`
      );
      let row = existing?.[0];
      const stream = openStream(res);

      // Già letta: la si rimostra così com'è.
      if (row && row.reading) {
        const view = tarotView(row);
        stream.send('cards', { cards: view.cards });
        stream.send('done', view);
        return res.end();
      }

      try {
        // Le carte si estraggono una volta sola e restano quelle, anche se la lettura va ripetuta.
        if (!row) {
          const { data: inserted } = await adminDb<TarotRow[]>('tarot_readings?on_conflict=user_id,day', {
            method: 'POST',
            body: { user_id: req.user.id, day, cards: drawSpread(), reading: '', locale: currentLocale() },
            prefer: 'return=representation,resolution=merge-duplicates',
          });
          row = inserted[0];
        }
        const cards = describeCards(row.cards);
        stream.send('cards', { cards });

        const account = await loadAccount(req.user);
        const reading = await aiService.streamTarotReading({
          cards: cardsForPrompt(cards),
          nickname: account.nickname,
          morning: rituals.morning.response,
          evening: rituals.evening.response,
          onDelta: (text) => stream.send('delta', { text }),
          onReset: () => stream.send('reset', {}),
          signal: stream.signal,
          model: account.plan.tier === 'full' ? config.model : config.lightModel,
        });
        const { data: saved } = await adminDb<TarotRow[]>(`tarot_readings?id=eq.${row.id}`, {
          method: 'PATCH',
          body: { reading },
          prefer: 'return=representation',
        });
        stream.send('done', tarotView(saved?.[0] || { ...row, reading }));
      } catch (e) {
        if (!stream.aborted()) {
          console.error('Tarot error:', e instanceof Error ? e.message : e);
          stream.send('error', {
            message: translateError(e instanceof HttpError ? e.message : 'In questo momento non riesco a risponderti. Riprova tra poco.'),
          });
        }
      } finally {
        res.end();
      }
    })
  );

  // ── Report mensile di Elayra ───────────────────────────────────────────

  type ReportRow = { month: string; period: string; content: string; created_at: string };

  /** Chiave di un report salvato: 'first30' oppure 'AAAA-MM'. */
  const reportKey = (r: { month: string; period: string }) => (r.period === 'first30' ? 'first30' : r.month.slice(0, 7));

  const reportBasics = async (user: AuthedUser) => {
    const [days, reports] = await Promise.all([
      db<{ day: string }[]>(user, 'rpc/my_active_days', { method: 'POST', body: {} }),
      db<ReportRow[]>(user, 'monthly_reports?select=month,period,content,created_at&order=month.desc'),
    ]);
    const activeDays = (days.data || []).map((d) => String(d.day).slice(0, 10));
    const byKey = new Map((reports.data || []).map((r) => [reportKey(r), r]));
    const withReport = new Set([...byKey.keys()].filter((k) => k !== 'first30'));
    return { activeDays, byKey, withReport };
  };

  /** Il report è incluso nei piani a pagamento; con il piano gratuito si compra uno per uno. */
  const reportAccess = async (user: AuthedUser, period: ReportPeriod) => {
    const account = await loadAccount(user);
    if (account.plan.id !== 'free') return { allowed: true, included: true, account };
    const { data } = await db<{ id: string }[]>(
      user,
      `report_purchases?select=id&month=eq.${period.monthStart}&period=eq.${period.kind}&limit=1`
    );
    return { allowed: Boolean(data?.length), included: false, account };
  };

  const periodFromBody = async (user: AuthedUser, body: { period?: unknown; month?: unknown }) => {
    const basics = await reportBasics(user);
    const id = body?.period ?? body?.month;
    const period = resolvePeriod(id, basics.activeDays, basics.withReport);
    if (!period) throw new HttpError(404, 'Questo report non è ancora disponibile');
    return { period, basics };
  };

  app.get(
    '/api/reports',
    requireAuth,
    levelGate('tarot'),
    route(async (req, res) => {
      const [account, basics] = await Promise.all([loadAccount(req.user), reportBasics(req.user)]);
      const included = account.plan.id !== 'free';
      const { data: purchases } = await db<{ month: string; period: string }[]>(req.user, 'report_purchases?select=month,period');
      const paid = new Set((purchases || []).map((p) => reportKey(p)));
      const periods = availablePeriods(basics.activeDays, basics.withReport);
      res.json({
        included,
        priceCents: REPORT_PRICE_CENTS,
        activeDays: basics.activeDays.length,
        firstNeeded: FIRST_REPORT_DAYS,
        monthNeeded: MONTH_REPORT_DAYS,
        periods: periods.map((p) => {
          const r = basics.byKey.get(p.id);
          return {
            id: p.id,
            kind: p.kind,
            from: p.from,
            to: p.to,
            unlocked: included || paid.has(p.id),
            report: r ? { content: r.content, createdAt: r.created_at } : null,
          };
        }),
      });
    })
  );

  app.post(
    '/api/reports/checkout',
    requireAuth,
    levelGate('tarot'),
    route(async (req, res) => {
      const { period } = await periodFromBody(req.user, req.body);
      const access = await reportAccess(req.user, period);
      if (access.allowed) throw new HttpError(409, 'Questo report è già tuo');
      res.json({
        url: await createReportCheckout({ userId: req.user.id, email: req.user.email, month: period.monthStart, period: period.kind }),
      });
    })
  );

  app.post(
    '/api/reports/generate',
    requireAuth,
    levelGate('tarot'),
    route(async (req, res) => {
      const { period, basics } = await periodFromBody(req.user, req.body);
      const existing = basics.byKey.get(period.id);
      if (existing) {
        const stream = openStream(res);
        stream.send('done', { content: existing.content, createdAt: existing.created_at });
        return res.end();
      }
      const access = await reportAccess(req.user, period);
      if (!access.allowed) throw new HttpError(402, 'Questo report si sblocca con 0,99 € o con un piano a pagamento');

      const monthStart = period.from;
      const end = periodEndExclusive(period);
      const [entries, rituals, readings] = await Promise.all([
        db<{ mood: number; energy: string; sensation: string | null; content: string; created_at: string }[]>(
          req.user,
          `journal_entries?select=mood,energy,sensation,content,created_at&created_at=gte.${monthStart}&created_at=lt.${end}&order=created_at.asc&limit=300`
        ),
        db<RitualRow[]>(req.user, `rituals?select=kind,day,response,light_points&day=gte.${monthStart}&day=lt.${end}&order=day.asc&limit=300`),
        db<TarotRow[]>(
          req.user,
          `tarot_readings?select=id,day,cards,reading,created_at&day=gte.${monthStart}&day=lt.${end}&reading=neq.&order=day.asc&limit=90`
        ),
      ]);
      const clip = (text: string, n: number) => (text.length > n ? `${text.slice(0, n)}…` : text);
      const entriesText = (entries.data || [])
        .map((e) => `[${e.created_at.slice(0, 10)}] umore ${e.mood}/10, energia ${e.energy}${e.sensation ? `, corpo: ${e.sensation}` : ''}: ${clip(e.content, 700)}`)
        .join('\n')
        .slice(0, 30000);
      const ritualsText = (rituals.data || [])
        .map((r) => `[${r.day}] ${r.kind === 'morning' ? 'mattino' : 'sera'}: ${clip(r.response, 400)}`)
        .join('\n')
        .slice(0, 12000);
      const readingsText = (readings.data || [])
        .map((r) => {
          const cards = describeCards(r.cards)
            .map((c) => `${c.name.it}${c.reversed ? ' (capovolta)' : ''}`)
            .join(', ');
          return `[${r.day}] carte: ${cards}. Lettura: ${clip(r.reading, 900)}`;
        })
        .join('\n')
        .slice(0, 20000);
      if (!entriesText && !ritualsText && !readingsText) {
        throw new HttpError(404, 'In questo mese non c’è ancora niente da raccontare: scrivi nel diario o fai le pratiche, poi torna qui');
      }

      const tagLocale = currentLocale() === 'en' ? 'en-GB' : 'it-IT';
      const fmt = (d: string, opts: Intl.DateTimeFormatOptions) =>
        new Date(`${d}T12:00:00Z`).toLocaleDateString(tagLocale, { ...opts, timeZone: 'UTC' });
      const monthLabel =
        period.kind === 'first30'
          ? `i primi 30 giorni di uso, dal ${fmt(period.from, { day: 'numeric', month: 'long', year: 'numeric' })} al ${fmt(period.to, {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}`
          : fmt(period.from, { month: 'long', year: 'numeric' });
      const stream = openStream(res);
      try {
        const content = await aiService.streamMonthlyReport({
          monthLabel,
          period: period.kind,
          nickname: access.account.nickname,
          entries: entriesText,
          rituals: ritualsText,
          readings: readingsText,
          onDelta: (text) => stream.send('delta', { text }),
          onReset: () => stream.send('reset', {}),
          signal: stream.signal,
        });
        const { data: saved } = await adminDb<ReportRow[]>('monthly_reports?on_conflict=user_id,period,month', {
          method: 'POST',
          body: { user_id: req.user.id, month: period.monthStart, period: period.kind, content, locale: currentLocale() },
          prefer: 'return=representation,resolution=merge-duplicates',
        });
        stream.send('done', { content, createdAt: saved?.[0]?.created_at || new Date().toISOString() });
      } catch (e) {
        if (!stream.aborted()) {
          console.error('Report error:', e instanceof Error ? e.message : e);
          stream.send('error', {
            message: translateError(e instanceof HttpError ? e.message : 'In questo momento non riesco a risponderti. Riprova tra poco.'),
          });
        }
      } finally {
        res.end();
      }
    })
  );

  // ── Dati personali (GDPR): cancellazione della conversazione ───────────

  app.delete(
    '/api/chat/history',
    requireAuth,
    route(async (req, res) => {
      await db(req.user, `chat_messages?user_id=eq.${req.user.id}`, { method: 'DELETE' });
      res.status(204).end();
    })
  );

  app.use((_req, res) => res.status(404).json({ error: 'Non trovato' }));

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return res.end();
    if (err instanceof HttpError) {
      const { code, level, rule } = err as HttpError & { code?: string; level?: number; rule?: string };
      return res
        .status(err.status)
        .json(code ? { error: err.message, code, ...(level ? { level } : {}), ...(rule ? { rule } : {}) } : { error: err.message });
    }
    console.error('Unhandled error:', err instanceof Error ? err.message : err);
    // Gli errori di Stripe hanno un tipo che inizia con "Stripe": si dice che il pagamento non è partito.
    const type = (err as { type?: unknown })?.type;
    if (typeof type === 'string' && type.startsWith('Stripe')) {
      return res.status(502).json({ error: 'Il pagamento non è partito. Riprova tra poco o scrivici a write@elayra.app.' });
    }
    res.status(500).json({ error: 'Errore interno' });
  });

  return app;
}
