import { CantiereView } from '../components/admin/CantiereView';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { apiGet, apiPatch } from '../lib/api';
import { useAccount } from '../contexts/AccountContext';
import { BlacklistView, Grant, ManagedPerson, PersonManager, STATUS_LABEL } from '../components/admin/PersonManager';

/**
 * Il backoffice di Lumira (solo amministratrici): come viene usata l'app e la bacheca dei feedback
 * che Elayra raccoglie in chat. È in italiano perché lo legge solo chi gestisce Elayra.
 */

type Daily = {
  day: string;
  signups: number;
  active: number;
  logins: number;
  peak_online: number;
  messages: number;
  diary: number;
  tarot: number;
  rituals: number;
  page_views: number;
  ai_cost_usd: number;
};

type Person = {
  id: string;
  email: string | null;
  status: ManagedPerson['status'];
  is_admin: boolean;
  paid: string | null;
  grants: Grant[];
  nickname: string;
  provider: string;
  plan: string;
  signed_up: string;
  onboarded: boolean;
  confirmed: boolean;
  last_seen: string | null;
  active_days: number;
  messages: number;
  diary_pages: number;
  pages: string[];
  training_consent: boolean | null;
};

type Stats = {
  generated_at: string;
  days: number;
  totals: Record<string, number>;
  by_provider: Record<string, number>;
  by_plan: Record<string, number>;
  training_consent: { yes: number; no: number; not_asked: number };
  daily: Daily[];
  peak_online_ever: number;
  pages_unlocked: Record<string, number>;
  pages_unlocked_count: Record<string, number>;
  top_paths: { path: string; views: number; people: number }[];
  hours: { hour: number; messages: number }[];
  retention: { active_1_day: number; active_2_6_days: number; active_7_plus_days: number };
  feedback: { by_status: Record<string, number>; by_category: Record<string, number> };
  people: Person[];
};

type Feedback = {
  id: string;
  category: string;
  area: string | null;
  summary: string;
  severity: number;
  status: string;
  admin_note: string | null;
  created_at: string;
};

const PAGE_LABEL: Record<string, string> = {
  journal: 'Elayra (chat)',
  diary: 'Diario',
  'daily-light': 'Daily Light',
  path: 'Percorso',
  tarot: 'Tarocchi',
  synchronicities: 'Sincronicità',
  forge: 'Forgia',
  collective: 'Collettivo',
  plans: 'Piani',
};
const PAGE_ORDER = Object.keys(PAGE_LABEL);

const STATUSES: { key: string; label: string }[] = [
  { key: 'nuovo', label: 'Nuovi' },
  { key: 'in_lavoro', label: 'In lavoro' },
  { key: 'fatto', label: 'Fatti' },
  { key: 'archiviato', label: 'Archiviati' },
];

const CATEGORY_LABEL: Record<string, string> = {
  problema: 'Problema',
  confusione: 'Confusione',
  desiderio: 'Desiderio',
  apprezzamento: 'Apprezzamento',
  altro: 'Altro',
};

const SEVERITY_LABEL = ['', 'idea', 'fastidio', 'blocca'];

const dayLabel = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
const dateTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const usd = (n: number) => `$${Number(n || 0).toFixed(Number(n) < 1 ? 3 : 2)}`;

/** Barre verticali semplici per una serie giornaliera. */
function DayBars({ data, field, title }: { data: Daily[]; field: keyof Daily; title: string }) {
  const values = data.map((d) => Number(d[field]) || 0);
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  const w = 100 / Math.max(1, data.length);
  return (
    <div className="admin-chart">
      <div className="admin-chart-head">
        <span>{title}</span>
        <strong>{field === 'ai_cost_usd' ? usd(total) : field === 'peak_online' ? Math.max(0, ...values) : total}</strong>
      </div>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={title}>
        {values.map((v, i) => {
          const h = (v / max) * 36;
          return (
            <rect key={i} x={i * w + w * 0.15} y={40 - h} width={w * 0.7} height={h} rx={0.6}>
              <title>{`${dayLabel(data[i].day)}: ${field === 'ai_cost_usd' ? usd(v) : v}`}</title>
            </rect>
          );
        })}
      </svg>
      <div className="admin-chart-axis">
        <span>{data[0] ? dayLabel(data[0].day) : ''}</span>
        <span>{data.length ? dayLabel(data[data.length - 1].day) : ''}</span>
      </div>
    </div>
  );
}

/** Barre orizzontali per conteggi con etichetta. */
function HBars({ rows, total }: { rows: { label: string; value: number }[]; total?: number }) {
  const max = Math.max(1, total ?? 0, ...rows.map((r) => r.value));
  return (
    <ul className="admin-hbars">
      {rows.map((r) => (
        <li key={r.label}>
          <span className="admin-hbars-label">{r.label}</span>
          <span className="admin-hbars-track">
            <span className="admin-hbars-fill" style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="admin-hbars-value">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="admin-kpi">
      <span className="admin-kpi-value">{value}</span>
      <span className="admin-kpi-label">{label}</span>
      {hint && <span className="admin-kpi-hint">{hint}</span>}
    </div>
  );
}

function StatsView() {
  const [days, setDays] = useState(30);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  const [managing, setManaging] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setStats(await apiGet<Stats>(`/api/admin/stats?days=${days}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore');
    }
  }, [days]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(id);
  }, [load]);

  if (error) return <p className="page-error">{error}</p>;
  if (!stats) return <p className="profile-muted">Carico le statistiche…</p>;

  const T = stats.totals;
  const managed = managing ? stats.people.find((p) => p.id === managing) : undefined;
  const q = filter.trim().toLowerCase();
  const people = q
    ? stats.people.filter((p) => p.nickname.toLowerCase().includes(q) || (p.email || '').toLowerCase().includes(q))
    : stats.people;
  const onboarded = T.onboarded || 0;
  return (
    <>
      <div className="admin-toolbar">
        <div className="admin-range" role="group" aria-label="Periodo">
          {[7, 30, 90].map((d) => (
            <button key={d} type="button" className={d === days ? 'is-on' : ''} onClick={() => setDays(d)}>
              {d} giorni
            </button>
          ))}
        </div>
        <span className="profile-muted profile-small">Aggiornato {dateTime(stats.generated_at)} · si aggiorna ogni minuto</span>
      </div>

      <section className="admin-kpis">
        <Kpi label="Online adesso" value={T.online_now} hint={`picco di sempre ${stats.peak_online_ever}`} />
        <Kpi label="Attive oggi" value={T.active_today} />
        <Kpi label="Attive 7 giorni" value={T.active_7d} />
        <Kpi label="Attive 30 giorni" value={T.active_30d} />
        <Kpi label="Account" value={T.users} hint={`${T.confirmed} confermati · ${onboarded} entrati`} />
        <Kpi label="Messaggi a Elayra" value={T.messages_total} />
        <Kpi label="Pagine di diario" value={T.diary_pages} />
        <Kpi label="Letture tarocchi" value={T.tarot_readings} />
        <Kpi label="Pratiche Daily Light" value={T.rituals} />
        <Kpi label="Abbonamenti attivi" value={T.paid_subscriptions} />
        <Kpi label="Costo AI nel periodo" value={usd(T.ai_cost_usd_window)} />
        <Kpi label="Con 2FA" value={T.with_2fa} />
      </section>

      <section className="admin-grid">
        <DayBars data={stats.daily} field="active" title="Persone attive al giorno" />
        <DayBars data={stats.daily} field="logins" title="Accessi (sessioni) al giorno" />
        <DayBars data={stats.daily} field="peak_online" title="Picco online contemporaneo" />
        <DayBars data={stats.daily} field="signups" title="Iscrizioni" />
        <DayBars data={stats.daily} field="messages" title="Messaggi a Elayra" />
        <DayBars data={stats.daily} field="page_views" title="Pagine aperte" />
        <DayBars data={stats.daily} field="diary" title="Pagine di diario" />
        <DayBars data={stats.daily} field="ai_cost_usd" title="Costo AI" />
      </section>

      <section className="admin-grid admin-grid--wide">
        <div className="card admin-panel">
          <h3>Pagine sbloccate</h3>
          <p className="profile-muted profile-small">Su {onboarded} persone entrate nell'app.</p>
          <HBars
            total={onboarded}
            rows={PAGE_ORDER.map((k) => ({ label: PAGE_LABEL[k], value: stats.pages_unlocked[k] || 0 }))}
          />
          <h4>Quante pagine ha ognuno</h4>
          <HBars
            rows={Object.entries(stats.pages_unlocked_count)
              .sort((a, b) => Number(a[0]) - Number(b[0]))
              .map(([n, v]) => ({ label: `${n} di 9`, value: v }))}
          />
        </div>

        <div className="card admin-panel">
          <h3>Pagine più aperte ({stats.days} giorni)</h3>
          {stats.top_paths.length ? (
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Pagina</th>
                  <th>Aperture</th>
                  <th>Persone</th>
                </tr>
              </thead>
              <tbody>
                {stats.top_paths.map((p) => (
                  <tr key={p.path}>
                    <td>{p.path}</td>
                    <td>{p.views}</td>
                    <td>{p.people}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="profile-muted">Ancora nessun dato: il conteggio delle pagine è partito ora.</p>
          )}
          <p className="profile-muted profile-small">
            Le visite di chi non ha un account (sito pubblico, provenienza, paesi) sono su{' '}
            <a href="https://vercel.com/luciabella/elayra/analytics" target="_blank" rel="noreferrer">
              Vercel Analytics
            </a>
            .
          </p>
        </div>

        <div className="card admin-panel">
          <h3>A che ora scrivono a Elayra</h3>
          <HBars
            rows={Array.from({ length: 24 }, (_, h) => ({
              label: `${String(h).padStart(2, '0')}:00`,
              value: stats.hours.find((x) => x.hour === h)?.messages || 0,
            }))}
          />
        </div>

        <div className="card admin-panel">
          <h3>Quanto tornano</h3>
          <HBars
            rows={[
              { label: '1 giorno', value: stats.retention.active_1_day },
              { label: '2–6 giorni', value: stats.retention.active_2_6_days },
              { label: '7+ giorni', value: stats.retention.active_7_plus_days },
            ]}
          />
          <h4>Piani</h4>
          <HBars rows={Object.entries(stats.by_plan).map(([k, v]) => ({ label: k, value: v }))} />
          <h4>Accesso con</h4>
          <HBars rows={Object.entries(stats.by_provider).map(([k, v]) => ({ label: k, value: v }))} />
          <h4>Consenso a far crescere Elayra</h4>
          <HBars
            rows={[
              { label: 'sì', value: stats.training_consent.yes },
              { label: 'no', value: stats.training_consent.no },
              { label: 'non ancora', value: stats.training_consent.not_asked },
            ]}
          />
        </div>
      </section>

      <section className="card admin-panel">
        <div className="admin-panel-head">
          <h3>Persone ({stats.people.length})</h3>
          <input type="search" className="admin-search" placeholder="Cerca nome o email" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        <p className="profile-muted profile-small">Solo dati d'uso: nessun contenuto delle conversazioni o del diario. Clicca “Gestisci” per piani, disattivazione, ban o cancellazione.</p>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>Iscritta</th>
                <th>Ultima volta</th>
                <th>Giorni</th>
                <th>Messaggi</th>
                <th>Diario</th>
                <th>Pagine</th>
                <th>Piano</th>
                <th>Accesso</th>
                <th>Stato</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id || p.signed_up} className={p.onboarded && (p.status || 'active') === 'active' ? '' : 'is-muted'}>
                  <td title={p.email || ''}>
                    {p.nickname}
                    {p.is_admin && <span className="admin-tag">admin</span>}
                    {!p.confirmed && <span className="admin-tag">da confermare</span>}
                    {p.confirmed && !p.onboarded && <span className="admin-tag">non entrata</span>}
                  </td>
                  <td>{dateTime(p.signed_up)}</td>
                  <td>{dateTime(p.last_seen)}</td>
                  <td>{p.active_days}</td>
                  <td>{p.messages}</td>
                  <td>{p.diary_pages}</td>
                  <td title={p.pages.map((k) => PAGE_LABEL[k] || k).join(', ')}>{p.pages.length}/9</td>
                  <td>
                    {p.plan}
                    {(p.grants || []).length > 0 && <span className="admin-tag">regalo</span>}
                  </td>
                  <td>{p.provider}</td>
                  <td>
                    <span className={`admin-status admin-status--${p.status || 'active'}`}>{STATUS_LABEL[p.status || 'active']}</span>
                  </td>
                  <td>
                    <button disabled={!p.id} type="button" className="admin-link-btn" onClick={() => setManaging(p.id)}>
                      Gestisci
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {managed && <PersonManager person={{ ...managed, grants: managed.grants || [] }} onClose={() => setManaging(null)} onChanged={() => void load()} />}
    </>
  );
}

function FeedbackCard({ item, onChange }: { item: Feedback; onChange: (patch: Partial<Feedback>) => Promise<void> }) {
  const [note, setNote] = useState(item.admin_note || '');
  const [saving, setSaving] = useState(false);
  const dirty = note !== (item.admin_note || '');
  return (
    <article className={`admin-fb admin-fb--sev${item.severity}`}>
      <header>
        <span className={`admin-fb-cat admin-fb-cat--${item.category}`}>{CATEGORY_LABEL[item.category] || item.category}</span>
        {item.area && <span className="admin-fb-area">{item.area}</span>}
        <span className="admin-fb-sev">{SEVERITY_LABEL[item.severity]}</span>
      </header>
      <p>{item.summary}</p>
      <textarea
        value={note}
        maxLength={4000}
        placeholder="Nota per te (o per Claude)…"
        onChange={(e) => setNote(e.target.value)}
        aria-label="Nota"
      />
      <footer>
        <span className="profile-muted profile-small">{dateTime(item.created_at)}</span>
        {dirty && (
          <button
            type="button"
            className="forge-link"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              await onChange({ admin_note: note });
              setSaving(false);
            }}
          >
            Salva nota
          </button>
        )}
        <select value={item.status} onChange={(e) => void onChange({ status: e.target.value })} aria-label="Stato">
          {STATUSES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </footer>
    </article>
  );
}

function BoardView() {
  const [items, setItems] = useState<Feedback[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('tutte');

  const load = useCallback(async () => {
    try {
      const data = await apiGet<{ feedback: Feedback[] }>('/api/admin/feedback');
      setItems(data.feedback);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const change = async (id: string, patch: Partial<Feedback>) => {
    setItems((list) => (list || []).map((f) => (f.id === id ? { ...f, ...patch } : f)));
    await apiPatch(`/api/admin/feedback/${id}`, {
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.admin_note !== undefined ? { adminNote: patch.admin_note } : {}),
    }).catch(() => void load());
  };

  const shown = useMemo(
    () => (items || []).filter((f) => filter === 'tutte' || f.category === filter),
    [items, filter]
  );

  if (error) return <p className="page-error">{error}</p>;
  if (!items) return <p className="profile-muted">Carico la bacheca…</p>;

  return (
    <>
      <div className="admin-toolbar">
        <div className="admin-range" role="group" aria-label="Tipo">
          {['tutte', ...Object.keys(CATEGORY_LABEL)].map((c) => (
            <button key={c} type="button" className={c === filter ? 'is-on' : ''} onClick={() => setFilter(c)}>
              {c === 'tutte' ? 'Tutte' : CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
        <span className="profile-muted profile-small">
          Elayra raccoglie qui, senza dettagli personali, ciò che le persone dicono dell'app.
        </span>
      </div>
      {items.length === 0 && (
        <p className="profile-muted">
          Ancora nessun feedback. Arriveranno quando le persone parleranno a Elayra di come si trovano nell'app.
        </p>
      )}
      <div className="admin-board">
        {STATUSES.map((s) => {
          const col = shown.filter((f) => f.status === s.key);
          return (
            <section key={s.key} className="admin-col">
              <h3>
                {s.label} <span className="admin-count">{col.length}</span>
              </h3>
              {col.map((f) => (
                <FeedbackCard key={f.id} item={f} onChange={(patch) => change(f.id, patch)} />
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}

export function AdminPage() {
  const { account } = useAccount();
  const [tab, setTab] = useState<'stats' | 'board' | 'blacklist' | 'cantiere'>('stats');
  if (account && !account.isAdmin) return <Navigate to="/journal" replace />;
  if (!account) return null;
  return (
    <main className="page-shell admin-page">
      <header className="admin-head">
        <h1>Backoffice</h1>
        <div className="admin-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'stats'} className={tab === 'stats' ? 'is-on' : ''} onClick={() => setTab('stats')}>
            Statistiche
          </button>
          <button type="button" role="tab" aria-selected={tab === 'board'} className={tab === 'board' ? 'is-on' : ''} onClick={() => setTab('board')}>
            Bacheca feedback
          </button>
          <button type="button" role="tab" aria-selected={tab === 'blacklist'} className={tab === 'blacklist' ? 'is-on' : ''} onClick={() => setTab('blacklist')}>
            Blacklist
          </button>
          <button type="button" role="tab" aria-selected={tab === 'cantiere'} className={tab === 'cantiere' ? 'is-on' : ''} onClick={() => setTab('cantiere')}>
            Cantiere
          </button>
        </div>
      </header>
      {tab === 'stats' ? <StatsView /> : tab === 'board' ? <BoardView /> : tab === 'cantiere' ? <CantiereView /> : <BlacklistView />}
    </main>
  );
}
