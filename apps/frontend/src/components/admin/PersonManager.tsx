import { useEffect, useMemo, useState } from 'react';
import { apiDelete, apiGet, apiPost } from '../../lib/api';

export type Grant = { id: string; plan: string; starts_at: string; ends_at: string | null; source: string | null };

export type ManagedPerson = {
  id: string;
  email: string | null;
  nickname: string;
  plan: string;
  status: 'active' | 'disabled' | 'banned';
  is_admin: boolean;
  paid: string | null;
  grants: Grant[];
};

const PLAN_LABEL: Record<string, string> = { free: 'Seme', forgia: 'Forgia', part: 'Part time', full: 'Full time', h24: 'H24' };
export const STATUS_LABEL: Record<ManagedPerson['status'], string> = { active: 'attiva', disabled: 'disattivata', banned: 'bannata' };

const PERIODS = [
  { key: '7', label: '7 giorni', days: 7 },
  { key: '30', label: '1 mese', days: 30 },
  { key: '90', label: '3 mesi', days: 90 },
  { key: '365', label: '1 anno', days: 365 },
  { key: 'forever', label: 'Per sempre', days: 0 },
  { key: 'custom', label: 'Fino al…', days: 0 },
];

const day = (iso: string | null) =>
  !iso || iso === 'infinity' ? 'per sempre' : new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
const todayInput = () => new Date().toISOString().slice(0, 10);

/** Pannello per gestire una persona dal backoffice: piano regalato, disattivazione, ban, cancellazione. */
export function PersonManager({ person, onClose, onChanged }: { person: ManagedPerson; onClose: () => void; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [plan, setPlan] = useState('h24');
  const [period, setPeriod] = useState('30');
  const [from, setFrom] = useState(todayInput());
  const [until, setUntil] = useState('');
  const [reason, setReason] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const confirmWord = person.nickname && person.nickname !== '—' ? person.nickname : person.email || '';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const endsAt = useMemo(() => {
    if (period === 'forever') return 'forever';
    if (period === 'custom') return until ? new Date(`${until}T23:59:59`).toISOString() : '';
    const start = new Date(`${from}T00:00:00`);
    const days = PERIODS.find((p) => p.key === period)?.days || 30;
    return new Date(start.getTime() + days * 86_400_000).toISOString();
  }, [period, from, until]);

  const run = async (fn: () => Promise<unknown>, message: string, close = false) => {
    setBusy(true);
    setError('');
    setDone('');
    try {
      await fn();
      setDone(message);
      onChanged();
      if (close) onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Non ha funzionato');
    } finally {
      setBusy(false);
    }
  };

  const grant = () =>
    run(
      () =>
        apiPost(`/api/admin/users/${person.id}/grants`, {
          plan,
          startsAt: new Date(`${from}T00:00:00`).toISOString(),
          endsAt,
        }),
      `Piano ${PLAN_LABEL[plan]} regalato (${period === 'forever' ? 'per sempre' : `fino al ${day(endsAt)}`}).`
    );

  return (
    <div className="admin-modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="admin-modal card" role="dialog" aria-modal="true" aria-labelledby="pm-title" onClick={(e) => e.stopPropagation()}>
        <header className="admin-modal-head">
          <div>
            <h2 id="pm-title">{person.nickname}</h2>
            <p className="profile-muted profile-small">
              {person.email} · piano {PLAN_LABEL[person.plan] || person.plan} ·{' '}
              <span className={`admin-status admin-status--${person.status}`}>{STATUS_LABEL[person.status]}</span>
              {person.paid && <> · paga {PLAN_LABEL[person.paid] || person.paid}</>}
            </p>
          </div>
          <button type="button" className="admin-modal-close" onClick={onClose} aria-label="Chiudi" disabled={busy}>
            ×
          </button>
        </header>

        {error && <p className="page-error" role="alert">{error}</p>}
        {done && <p className="admin-done" role="status">{done}</p>}

        <section className="admin-modal-section">
          <h3>Regala un piano</h3>
          <div className="admin-form-row">
            <label>
              Piano
              <select value={plan} onChange={(e) => setPlan(e.target.value)}>
                {['forgia', 'part', 'full', 'h24'].map((p) => (
                  <option key={p} value={p}>
                    {PLAN_LABEL[p]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Dal
              <input type="date" value={from} min={todayInput()} onChange={(e) => setFrom(e.target.value || todayInput())} />
            </label>
          </div>
          <div className="admin-range" role="group" aria-label="Durata">
            {PERIODS.map((p) => (
              <button key={p.key} type="button" className={p.key === period ? 'is-on' : ''} onClick={() => setPeriod(p.key)}>
                {p.label}
              </button>
            ))}
          </div>
          {period === 'custom' && (
            <label className="admin-form-inline">
              Fino al
              <input type="date" value={until} min={from} onChange={(e) => setUntil(e.target.value)} />
            </label>
          )}
          <button type="button" className="cta-button admin-modal-btn" disabled={busy || !endsAt} onClick={grant}>
            Regala {PLAN_LABEL[plan]} {period === 'forever' ? 'per sempre' : endsAt ? `fino al ${day(endsAt)}` : ''}
          </button>

          {person.grants.length > 0 && (
            <>
              <h4>Piani regalati attivi</h4>
              <ul className="admin-grants">
                {person.grants.map((g) => (
                  <li key={g.id}>
                    <span>
                      <strong>{PLAN_LABEL[g.plan] || g.plan}</strong> dal {day(g.starts_at)} {g.ends_at === 'infinity' ? 'per sempre' : `al ${day(g.ends_at)}`}
                    </span>
                    <button
                      type="button"
                      className="admin-link-btn"
                      disabled={busy}
                      onClick={() => run(() => apiDelete(`/api/admin/grants/${g.id}`), 'Piano regalato tolto.')}
                    >
                      Togli
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {person.is_admin ? (
          <p className="profile-muted profile-small">Account amministratore: non si può disattivare, bannare o cancellare da qui.</p>
        ) : (
          <>
            <section className="admin-modal-section">
              <h3>Accesso</h3>
              <label className="admin-form-inline">
                Motivo (resta solo qui)
                <input type="text" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="es. spam, richiesta della persona" />
              </label>
              <div className="admin-actions">
                {person.status === 'active' && (
                  <button
                    type="button"
                    className="cta-button secondary"
                    disabled={busy}
                    onClick={() => run(() => apiPost(`/api/admin/users/${person.id}/disable`, { disabled: true, reason }), 'Account disattivato: non può più entrare.')}
                  >
                    Disattiva
                  </button>
                )}
                {person.status === 'disabled' && (
                  <button
                    type="button"
                    className="cta-button secondary"
                    disabled={busy}
                    onClick={() => run(() => apiPost(`/api/admin/users/${person.id}/disable`, { disabled: false }), 'Account riattivato.')}
                  >
                    Riattiva
                  </button>
                )}
                {person.status !== 'banned' ? (
                  <button
                    type="button"
                    className="cta-button admin-btn-danger"
                    disabled={busy}
                    onClick={() => run(() => apiPost(`/api/admin/users/${person.id}/ban`, { reason }), 'Bannata: account bloccato e email in blacklist.')}
                  >
                    Banna (blacklist)
                  </button>
                ) : (
                  <button
                    type="button"
                    className="cta-button secondary"
                    disabled={busy || !person.email}
                    onClick={() => run(() => apiPost('/api/admin/unban', { email: person.email }), 'Ban tolto: l’account è di nuovo attivo.')}
                  >
                    Togli il ban
                  </button>
                )}
              </div>
              <p className="profile-muted profile-small">
                Disattiva: resta tutto, ma non entra finché non la riattivi. Banna: in più l’email va in blacklist e non può più iscriversi.
              </p>
            </section>

            <section className="admin-modal-section admin-danger">
              <h3>Cancella per sempre</h3>
              <p className="profile-small">
                Toglie account, chat, diario, letture, rituali, Forgia, foto e documenti. Non si può annullare.
                {person.paid && ' Ha un abbonamento attivo: viene chiuso subito su Stripe.'}
              </p>
              <label className="admin-form-inline">
                Per confermare scrivi <strong>{confirmWord}</strong>
                <input type="text" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
              </label>
              <button
                type="button"
                className="cta-button admin-btn-danger"
                disabled={busy || !confirmWord || confirmText.trim() !== confirmWord}
                onClick={() => run(() => apiDelete(`/api/admin/users/${person.id}`), 'Cancellata.', true)}
              >
                Cancella tutto
              </button>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

type Blocked = { email: string; shown_email: string; reason: string | null; created_at: string };

/** Elenco della blacklist, con chi è stato cancellato dopo il ban. */
export function BlacklistView() {
  const [rows, setRows] = useState<Blocked[] | null>(null);
  const [error, setError] = useState('');
  const load = async () => {
    try {
      setRows((await apiGet<{ blocked: Blocked[] }>('/api/admin/blocked')).blocked);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore');
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const unban = async (email: string) => {
    if (!window.confirm(`Togliere ${email} dalla blacklist?`)) return;
    try {
      await apiPost('/api/admin/unban', { email });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore');
    }
  };
  if (error) return <p className="page-error">{error}</p>;
  if (!rows) return <p className="profile-muted">Carico la blacklist…</p>;
  return (
    <section className="card admin-panel">
      <h3>Blacklist ({rows.length})</h3>
      <p className="profile-muted profile-small">Questi indirizzi non possono iscriversi né entrare (per Gmail vale anche con punti o "+").</p>
      {rows.length === 0 ? (
        <p className="profile-muted">Nessuno in blacklist.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Email</th>
                <th>Motivo</th>
                <th>Dal</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.email}>
                  <td>{r.shown_email}</td>
                  <td>{r.reason || '—'}</td>
                  <td>{day(r.created_at)}</td>
                  <td>
                    <button type="button" className="admin-link-btn" onClick={() => unban(r.shown_email)}>
                      Togli
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
