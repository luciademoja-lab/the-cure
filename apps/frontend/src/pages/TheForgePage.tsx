import { useCallback, useEffect, useRef, useState } from 'react';
import { areaLabel, skillLabel } from '../lib/forgeLabels';
import { useTranslation } from '../i18n/I18nProvider';
import { apiGet, apiPatch, apiPost } from '../lib/api';
import { supabase } from '../lib/supabase';
import { PlanId, planOf, useAccount } from '../contexts/AccountContext';
import { LiriaPopup } from '../components/organisms/LiriaPopup';

type ForgeProject = {
  id: string;
  topic: string;
  summary: string;
  areas: string[];
  project_type: string;
  style: string;
  skills_offered: string[];
  skills_needed: string[];
  audience?: string | null;
  first_step?: string | null;
  weekly_hours?: string | null;
  funding_needed?: 'yes' | 'no' | 'unknown' | null;
  funding_has?: 'yes' | 'partial' | 'no' | 'unknown' | null;
  funding_plan?: string | null;
  status: 'draft' | 'active' | 'declined';
};

/** Come stanno i fondi, in una frase: chi si incontra lo deve sapere, ma non averne non esclude nessuno. */
function fundingLine(t: (k: string) => string, needed?: string | null, has?: string | null): string | null {
  if (!needed || needed === 'unknown') return null;
  if (needed === 'no') return t('forge.funding.notNeeded');
  return t(`forge.funding.needed.${has && has !== 'unknown' ? has : 'unknown'}`);
}

type ForgeMatch = {
  id: string;
  topic: string;
  reason: string | null;
  my_project_id: string | null;
  my_project_topic: string | null;
  other_topic: string | null;
  my_status: 'pending' | 'accepted' | 'declined';
  their_status: 'pending' | 'accepted' | 'declined';
  is_open: boolean;
  other_nickname: string | null;
  other_summary: string | null;
  other_funding_needed?: string | null;
  other_funding_has?: string | null;
  other_first_step?: string | null;
  other_weekly_hours?: string | null;
};

type ForgeState = { projects: ForgeProject[]; matches: ForgeMatch[]; areas: string[]; skills: string[]; maxProjects: number };
type RoomMessage = { id: string; from: 'me' | 'them' | 'elayra'; content: string };

/**
 * La Forgia. Elayra propone l'invito, la persona vede e corregge ciò che verrà mostrato,
 * e solo dopo il suo sì si cercano incontri. La stanza privata si apre quando accettano entrambi.
 */
export function TheForge() {
  const { t } = useTranslation();
  const [state, setState] = useState<ForgeState | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [searchNote, setSearchNote] = useState<{ project: string; text: string } | null>(null);
  const [hint, setHint] = useState('');
  const [askOpen, setAskOpen] = useState(false);

  const run = useCallback(
    async (action: () => Promise<ForgeState>) => {
      setBusy(true);
      setError('');
      try {
        setState(await action());
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : t('chat.error.generic'));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [t]
  );

  useEffect(() => {
    void run(() => apiGet<ForgeState>('/api/forge'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const search = async (projectId: string) => {
    setSearchNote(null);
    let found = 0;
    await run(async () => {
      const next = await apiPost<ForgeState & { found?: number }>('/api/forge/matches/search', { projectId });
      found = next.found || 0;
      return next;
    });
    setSearchNote({ project: projectId, text: found > 0 ? t('forge.search.found', { count: found }) : t('forge.search.none') });
  };

  const act = (id: string, body: Record<string, unknown>) =>
    run(async () => {
      await apiPatch(`/api/forge/projects/${id}`, body);
      return apiGet<ForgeState>('/api/forge');
    });

  const askDraft = async () => {
    const ok = await run(() => apiPost<ForgeState>('/api/forge/draft', hint.trim() ? { hint } : {}));
    if (ok) {
      setHint('');
      setAskOpen(false);
    }
  };

  const respond = (id: string, accept: boolean) =>
    run(() => apiPost<ForgeState>(`/api/forge/matches/${id}/respond`, { accept }));

  const { account } = useAccount();
  const hasForge = Boolean(planOf(account)?.forgeRooms);
  const room = state?.matches.find((m) => m.id === roomId && m.is_open) || null;
  const projects = state?.projects || [];
  const live = projects.filter((p) => p.status !== 'declined').length;
  const canAdd = state ? live < state.maxProjects : false;

  if (room) {
    return (
      <main className="page-shell forge-page">
        <ForgeRoom
          match={room}
          onBack={() => setRoomId(null)}
          onLeave={async () => {
            await respond(room.id, false);
            setRoomId(null);
          }}
        />
      </main>
    );
  }

  return (
    <main className="page-shell forge-page">
      <LiriaPopup />
      <h1>{t('forge.title')}</h1>
      {!hasForge && <ForgeMission />}
      {hasForge && <ProjectFolderGuide />}
      <p className="forge-lead">{t('forge.intro')}</p>

      {error && (
        <p className="page-error" role="alert">
          {error}
        </p>
      )}

      {state && (
        <>
          <div className="forge-projects-head">
            <h2 className="forge-section-title">{t('forge.projects.title')}</h2>
            <span className="forge-tags">{t('forge.projects.count', { n: live, max: state.maxProjects })}</span>
          </div>
          {projects.length === 0 && <p className="forge-lead">{t('forge.none')}</p>}

          {projects.map((p) => (
            <ProjectCard
              key={p.id}
              project={p}
              areas={state.areas}
              skills={state.skills}
              busy={busy}
              matches={state.matches.filter((m) => m.my_project_id === p.id)}
              searchNote={searchNote?.project === p.id ? searchNote.text : ''}
              onAct={(body) => act(p.id, body)}
              onSearch={() => void search(p.id)}
              onRespond={respond}
              onOpenRoom={setRoomId}
            />
          ))}

          <section className="card forge-card forge-new">
            {!askOpen ? (
              <button type="button" className="cta-button primary" disabled={busy || !canAdd} onClick={() => setAskOpen(true)}>
                {projects.length ? t('forge.projects.add') : t('forge.askDraft')}
              </button>
            ) : (
              <>
                <h3>{t('forge.projects.newTitle')}</h3>
                <p className="profile-muted">{t('forge.projects.newLead')}</p>
                <textarea
                  className="journal-textarea"
                  rows={3}
                  maxLength={600}
                  value={hint}
                  placeholder={t('forge.projects.hintPlaceholder')}
                  aria-label={t('forge.projects.hintPlaceholder')}
                  onChange={(e) => setHint(e.target.value)}
                />
                <div className="forge-actions">
                  <button type="button" className="cta-button primary" disabled={busy} onClick={() => void askDraft()}>
                    {busy ? t('forge.preparing') : t('forge.projects.prepare')}
                  </button>
                  <button type="button" className="forge-link" disabled={busy} onClick={() => setAskOpen(false)}>
                    {t('forge.projects.cancel')}
                  </button>
                </div>
              </>
            )}
            {!canAdd && <p className="profile-muted profile-small">{t('forge.projects.full', { max: state.maxProjects })}</p>}
          </section>

          {/* Incontri rimasti senza progetto (dalla Forgia di prima) */}
          {state.matches.some((m) => !m.my_project_id) && (
            <>
              <h2 className="forge-section-title">{t('forge.matchesTitle')}</h2>
              <MatchList
                matches={state.matches.filter((m) => !m.my_project_id)}
                busy={busy}
                onRespond={respond}
                onOpenRoom={setRoomId}
              />
            </>
          )}
        </>
      )}
    </main>
  );
}

function Chips({ all, chosen, max, label, onChange, render }: {
  all: string[];
  chosen: string[];
  max: number;
  label: string;
  onChange: (next: string[]) => void;
  render: (v: string) => string;
}) {
  const toggle = (v: string) =>
    onChange(chosen.includes(v) ? chosen.filter((x) => x !== v) : chosen.length < max ? [...chosen, v] : chosen);
  return (
    <fieldset className="forge-areas">
      <legend>{label}</legend>
      {all.map((v) => (
        <button key={v} type="button" className={`forge-chip ${chosen.includes(v) ? 'selected' : ''}`} aria-pressed={chosen.includes(v)} onClick={() => toggle(v)}>
          {render(v)}
        </button>
      ))}
    </fieldset>
  );
}

type Suggestion = { topic: string; summary: string; areas: string[]; skills_offered: string[]; skills_needed: string[] };

/** Un progetto: bozza da confermare, oppure attivo con i suoi incontri. */
function ProjectCard({ project, areas, skills, busy, matches, searchNote, onAct, onSearch, onRespond, onOpenRoom }: {
  project: ForgeProject;
  areas: string[];
  skills: string[];
  busy: boolean;
  matches: ForgeMatch[];
  searchNote: string;
  onAct: (body: Record<string, unknown>) => Promise<boolean>;
  onSearch: () => void;
  onRespond: (id: string, accept: boolean) => Promise<boolean>;
  onOpenRoom: (id: string) => void;
}) {
  const { t, locale } = useTranslation();
  const [editing, setEditing] = useState(project.status === 'draft');
  const [topic, setTopic] = useState(project.topic);
  const [summary, setSummary] = useState(project.summary);
  const [chosenAreas, setChosenAreas] = useState(project.areas);
  const [offered, setOffered] = useState(project.skills_offered || []);
  const [needed, setNeeded] = useState(project.skills_needed || []);
  const [rewriting, setRewriting] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    setTopic(project.topic);
    setSummary(project.summary);
    setChosenAreas(project.areas);
    setOffered(project.skills_offered || []);
    setNeeded(project.skills_needed || []);
    setEditing(project.status === 'draft');
  }, [project]);

  const fields = { topic, summary, areas: chosenAreas, skillsOffered: offered, skillsNeeded: needed };
  const valid = topic.trim() && summary.trim() && chosenAreas.length > 0;

  const rewrite = async () => {
    setRewriting(true);
    setNote('');
    try {
      const { suggestion } = await apiPost<{ suggestion: Suggestion }>(`/api/forge/projects/${project.id}/rewrite`);
      setSummary(suggestion.summary);
      setChosenAreas(suggestion.areas);
      if (suggestion.skills_offered.length) setOffered(suggestion.skills_offered);
      if (suggestion.skills_needed.length) setNeeded(suggestion.skills_needed);
      setEditing(true);
      setNote(t('forge.projects.rewritten'));
    } catch (e) {
      setNote(e instanceof Error ? e.message : t('chat.error.generic'));
    } finally {
      setRewriting(false);
    }
  };

  if (project.status === 'declined') {
    return (
      <section className="card forge-card forge-project is-declined">
        <h3>{project.topic}</h3>
        <p className="profile-muted">{t('forge.declined')}</p>
        <div className="forge-actions">
          <button type="button" className="cta-button secondary" disabled={busy} onClick={() => void onAct({ action: 'reopen' })}>
            {t('forge.projects.reopen')}
          </button>
          <button type="button" className="forge-link" disabled={busy} onClick={() => void onAct({ action: 'archive' })}>
            {t('forge.projects.archive')}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className={`card forge-card forge-project is-${project.status}`}>
      {project.status === 'draft' && (
        <>
          <h2>{t('forge.draftTitle')}</h2>
          <p>{t('forge.draftLead')}</p>
        </>
      )}
      {editing ? (
        <>
          <div className="form-group">
            <label htmlFor={`ft-${project.id}`}>{t('forge.field.topic')}</label>
            <input id={`ft-${project.id}`} type="text" maxLength={160} value={topic} onChange={(e) => setTopic(e.target.value)} />
          </div>
          <div className="form-group">
            <label htmlFor={`fs-${project.id}`}>{t('forge.field.summary')}</label>
            <textarea id={`fs-${project.id}`} className="journal-textarea" rows={4} maxLength={1200} value={summary} onChange={(e) => setSummary(e.target.value)} />
          </div>
          <Chips all={areas} chosen={chosenAreas} max={4} label={t('forge.field.areas')} onChange={setChosenAreas} render={(a) => areaLabel(locale, a)} />
          <Chips all={skills} chosen={offered} max={6} label={t('forge.field.offered')} onChange={setOffered} render={(a) => skillLabel(locale, a)} />
          <Chips all={skills} chosen={needed} max={6} label={t('forge.field.needed')} onChange={setNeeded} render={(a) => skillLabel(locale, a)} />
          <p className="forge-privacy">{t('forge.privacy')}</p>
        </>
      ) : (
        <>
          <h3>{project.topic}</h3>
          <p>{project.summary}</p>
          <p className="forge-tags">{project.areas.map((a) => areaLabel(locale, a)).join(' · ')}</p>
          {project.skills_offered?.length > 0 && (
            <p className="forge-skills">
              <strong>{t('forge.field.offeredShort')}</strong> {project.skills_offered.map((a) => skillLabel(locale, a)).join(', ')}
            </p>
          )}
          {project.skills_needed?.length > 0 && (
            <p className="forge-skills">
              <strong>{t('forge.field.neededShort')}</strong> {project.skills_needed.map((a) => skillLabel(locale, a)).join(', ')}
            </p>
          )}
          {project.audience && (
            <p className="forge-skills">
              <strong>{t('forge.field.audience')}</strong> {project.audience}
            </p>
          )}
          {project.first_step && (
            <p className="forge-skills">
              <strong>{t('forge.field.firstStep')}</strong> {project.first_step}
            </p>
          )}
          {project.weekly_hours && (
            <p className="forge-skills">
              <strong>{t('forge.field.hours')}</strong> {project.weekly_hours}
            </p>
          )}
          {fundingLine(t, project.funding_needed, project.funding_has) && (
            <p className="forge-skills">
              <strong>{t('forge.field.funding')}</strong> {fundingLine(t, project.funding_needed, project.funding_has)}
              {project.funding_plan ? ` · ${project.funding_plan}` : ''}
            </p>
          )}
        </>
      )}
      {note && <p className="forge-search-note" role="status">{note}</p>}

      <div className="forge-actions">
        {project.status === 'draft' && (
          <>
            <button type="button" className="cta-button primary" disabled={busy || !valid} onClick={() => void onAct({ action: 'accept', ...fields })}>
              {t('forge.accept')}
            </button>
            <button type="button" className="cta-button secondary" disabled={busy} onClick={() => void onAct({ action: 'decline' })}>
              {t('forge.decline')}
            </button>
          </>
        )}
        {project.status === 'active' && editing && (
          <>
            <button
              type="button"
              className="cta-button primary"
              disabled={busy || !valid}
              onClick={async () => {
                if (await onAct({ action: 'save', ...fields })) setEditing(false);
              }}
            >
              {t('forge.projects.save')}
            </button>
            <button type="button" className="forge-link" disabled={busy} onClick={() => setEditing(false)}>
              {t('forge.projects.cancel')}
            </button>
          </>
        )}
        {project.status === 'active' && !editing && (
          <>
            <button type="button" className="cta-button secondary" disabled={busy} onClick={onSearch}>
              {t('forge.search')}
            </button>
            <button type="button" className="forge-link" disabled={busy} onClick={() => setEditing(true)}>
              {t('forge.projects.edit')}
            </button>
          </>
        )}
        <button type="button" className="forge-link" disabled={busy || rewriting} onClick={() => void rewrite()}>
          {rewriting ? t('forge.preparing') : t('forge.projects.rewrite')}
        </button>
        {project.status === 'active' && (
          <button type="button" className="forge-link" disabled={busy} onClick={() => void onAct({ action: 'archive' })}>
            {t('forge.projects.archive')}
          </button>
        )}
      </div>
      {searchNote && <p className="forge-search-note" role="status">{searchNote}</p>}

      {project.status === 'active' && (
        <>
          <h4 className="forge-project-matches">{t('forge.matchesTitle')}</h4>
          {matches.length === 0 ? (
            <p className="profile-muted profile-small">{t('forge.noMatches')}</p>
          ) : (
            <MatchList matches={matches} busy={busy} onRespond={onRespond} onOpenRoom={onOpenRoom} />
          )}
        </>
      )}
    </section>
  );
}

function MatchList({ matches, busy, onRespond, onOpenRoom }: {
  matches: ForgeMatch[];
  busy: boolean;
  onRespond: (id: string, accept: boolean) => Promise<boolean>;
  onOpenRoom: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <ul className="forge-matches">
      {matches.map((m) => {
        const closed = m.my_status === 'declined' || m.their_status === 'declined';
        return (
          <li key={m.id} className={`forge-match ${closed ? 'closed' : ''}`}>
            <p className="forge-tags">{m.reason ? t('forge.match.reason', { reason: m.reason }) : t('forge.match.common', { topic: m.topic })}</p>
            {closed && <p>{t('forge.match.closed')}</p>}
            {!closed && fundingLine(t, m.other_funding_needed, m.other_funding_has) && (
              <p className="forge-skills">
                <strong>{t('forge.field.funding')}</strong> {fundingLine(t, m.other_funding_needed, m.other_funding_has)}
              </p>
            )}
            {!closed && m.my_status === 'pending' && (
              <>
                <p>{t('forge.match.question')}</p>
                <div className="forge-actions">
                  <button type="button" className="cta-button primary" disabled={busy} onClick={() => void onRespond(m.id, true)}>
                    {t('forge.match.yes')}
                  </button>
                  <button type="button" className="cta-button secondary" disabled={busy} onClick={() => void onRespond(m.id, false)}>
                    {t('forge.match.no')}
                  </button>
                </div>
              </>
            )}
            {!closed && m.my_status === 'accepted' && !m.is_open && <p>{t('forge.match.waiting')}</p>}
            {m.is_open && (
              <>
                <h3>{t('forge.match.with', { name: m.other_nickname || '…' })}</h3>
                {m.other_topic && <p className="forge-tags">{m.other_topic}</p>}
                {m.other_summary && <p>{m.other_summary}</p>}
                {m.other_first_step && (
                  <p className="forge-skills">
                    <strong>{t('forge.field.firstStep')}</strong> {m.other_first_step}
                  </p>
                )}
                {m.other_weekly_hours && (
                  <p className="forge-skills">
                    <strong>{t('forge.field.hours')}</strong> {m.other_weekly_hours}
                  </p>
                )}
                <button type="button" className="cta-button primary" onClick={() => onOpenRoom(m.id)}>
                  {t('forge.match.open')}
                </button>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ForgeRoom({ match, onBack, onLeave }: { match: ForgeMatch; onBack: () => void; onLeave: () => Promise<void> }) {
  const { t } = useTranslation();
  const { account, refresh } = useAccount();
  const plan = planOf(account);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState<'none' | 'message' | 'elayra'>('none');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    const load = () =>
      apiGet<{ messages: RoomMessage[] }>(`/api/forge/matches/${match.id}/messages`)
        .then((data) => {
          if (active) setMessages(data.messages);
        })
        .catch((e) => {
          if (active) setError(e instanceof Error ? e.message : t('chat.error.generic'));
        });
    void load();
    // La stanza si aggiorna da sola ogni pochi secondi.
    const timer = window.setInterval(load, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.id]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const send = async (toElayra: boolean) => {
    const content = text.trim();
    if (!content || sending !== 'none') return;
    setSending(toElayra ? 'elayra' : 'message');
    setError('');
    try {
      if (toElayra) {
        await apiPost(`/api/forge/matches/${match.id}/elayra`, { request: content });
        const data = await apiGet<{ messages: RoomMessage[] }>(`/api/forge/matches/${match.id}/messages`);
        setMessages(data.messages);
        void refresh();
      } else {
        const { message } = await apiPost<{ message: RoomMessage }>(`/api/forge/matches/${match.id}/messages`, { content });
        setMessages((prev) => [...prev, message]);
      }
      setText('');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('chat.error.generic'));
    } finally {
      setSending('none');
    }
  };

  const label = (from: RoomMessage['from']) =>
    from === 'elayra' ? t('forge.room.elayra') : from === 'me' ? t('forge.room.you') : match.other_nickname || '…';

  const canWrite = Boolean(plan?.forgeRooms);

  return (
    <>
      <button type="button" className="forge-link" onClick={onBack}>
        ← {t('forge.room.back')}
      </button>
      <h1>{t('forge.match.with', { name: match.other_nickname || '…' })}</h1>
      <p className="forge-tags forge-center">{t('forge.match.common', { topic: match.topic })}</p>
      {error && (
        <p className="page-error" role="alert">
          {error}
        </p>
      )}

      {!canWrite && <RoomPaywall matchId={match.id} partner={match.other_nickname || '…'} />}
      <ProjectFolderGuide />

      <div className="entry-editor chat-editor">
        <div className="chat-window" ref={listRef} role="log" aria-live="polite">
          {messages.map((m) => (
            <div key={m.id} className={`chat-message ${m.from === 'me' ? 'user' : 'assistant'} ${m.from === 'elayra' ? 'room-elayra' : ''}`}>
              <span className="forge-author">{label(m.from)}</span>
              <p>{m.content}</p>
            </div>
          ))}
          {sending === 'elayra' && (
            <div className="chat-message assistant thinking">
              <div className="typing-indicator" aria-label={t('journal.chat.thinking')}>
                <span />
                <span />
                <span />
              </div>
            </div>
          )}
        </div>
        {canWrite && (
          <div className="chat-input">
            <textarea
              className="journal-textarea"
              rows={3}
              maxLength={4000}
              aria-label={t('forge.room.placeholder')}
              placeholder={t('forge.room.placeholder')}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send(false);
                }
              }}
            />
            <div className="chat-actions">
              <button type="button" className="cta-button primary" disabled={sending !== 'none' || !text.trim()} onClick={() => send(false)}>
                {t('forge.room.send')}
              </button>
              <button
                type="button"
                className="cta-button secondary"
                disabled={sending !== 'none' || !text.trim() || !plan?.forgeElayra}
                title={plan?.forgeElayra ? undefined : t('forge.room.elayraLocked')}
                onClick={() => send(true)}
              >
                {t('forge.room.askElayra')}
              </button>
              <button type="button" className="forge-link" onClick={() => void onLeave()}>
                {t('forge.room.close')}
              </button>
            </div>
            {!plan?.forgeElayra && <p className="chat-disclaimer">{t('forge.room.elayraLocked')}</p>}
          </div>
        )}
      </div>

      <RoomArchive matchId={match.id} canUpload={canWrite} />
      <LiriaPanel matchId={match.id} />
    </>
  );
}

/** Cosa si può fare nella cartella del progetto: spiegazione che si apre e si chiude. */
function ProjectFolderGuide({ open = false }: { open?: boolean }) {
  const { t } = useTranslation();
  return (
    <details className="card forge-folder-guide" open={open}>
      <summary>{t('forge.folder.title')}</summary>
      <ul>
        <li>{t('forge.folder.room')}</li>
        <li>{t('forge.folder.archive')}</li>
        <li>{t('forge.folder.elayra')}</li>
        <li>{t('forge.folder.liria')}</li>
        <li>{t('forge.folder.sponsor')}</li>
      </ul>
    </details>
  );
}

type LiriaInfo = { eligible: boolean; email: string; discountCode: string | null };

/**
 * Secretary Liria, la softwarehouse della Forgia: Elayra mette in ordine la stanza in un brief,
 * la persona lo legge e lo corregge, poi lo conferma e lo manda a Liria per email.
 */
function LiriaPanel({ matchId }: { matchId: string }) {
  const { t } = useTranslation();
  const { refresh } = useAccount();
  const [info, setInfo] = useState<LiriaInfo | null>(null);
  const [notes, setNotes] = useState('');
  const [brief, setBrief] = useState('');
  const [subject, setSubject] = useState('');
  const [busy, setBusy] = useState<'none' | 'brief' | 'send'>('none');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    apiGet<LiriaInfo>('/api/forge/liria')
      .then(setInfo)
      .catch(() => setInfo(null));
  }, []);

  if (!info) return null;

  const prepare = async () => {
    setBusy('brief');
    setError('');
    setSent(false);
    try {
      const data = await apiPost<{ brief: string; subject: string }>(`/api/forge/matches/${matchId}/liria/brief`, { notes });
      setBrief(data.brief);
      setSubject(data.subject);
      void refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('chat.error.generic'));
    } finally {
      setBusy('none');
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(brief);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* il testo resta selezionabile nel riquadro */
    }
  };

  const confirmAndSend = async () => {
    if (!brief.trim()) return;
    setBusy('send');
    setError('');
    try {
      await apiPost(`/api/forge/matches/${matchId}/liria/confirm`, { brief });
      const intro = t('forge.liria.mailIntro');
      const signoff = info.discountCode ? `\n\n${t('forge.liria.mailCode', { code: info.discountCode })}` : '';
      let body = `${intro}\n\n${brief}${signoff}`;
      // Alcuni programmi di posta tagliano i link troppo lunghi: in quel caso il brief si incolla a mano.
      if (body.length > 1800) {
        await copy();
        body = `${intro}\n\n${t('forge.liria.pasteHere')}${signoff}`;
      }
      window.location.href = `mailto:${info.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('chat.error.generic'));
    } finally {
      setBusy('none');
    }
  };

  return (
    <section className="card liria-panel" aria-labelledby="liria-title">
      <p className="forge-mission-kicker">Secretary Liria</p>
      <h2 id="liria-title">{t('forge.liria.title')}</h2>
      <p>{t('forge.liria.lead')}</p>
      <ol className="liria-steps">
        <li>{t('forge.liria.step1')}</li>
        <li>{t('forge.liria.step2')}</li>
        <li>{t('forge.liria.step3')}</li>
      </ol>

      {!info.eligible ? (
        <p className="liria-locked">
          {t('forge.liria.locked')}{' '}
          <a href="/plans">{t('profile.changePlan')}</a>
        </p>
      ) : (
        <>
          <p className="liria-discount">
            {info.discountCode ? t('forge.liria.discount', { code: info.discountCode }) : t('forge.liria.discountSoon')}
          </p>
          {!brief && (
            <div className="form-group">
              <label htmlFor="liria-notes">{t('forge.liria.notesLabel')}</label>
              <textarea
                id="liria-notes"
                className="journal-textarea"
                rows={3}
                maxLength={2000}
                placeholder={t('forge.liria.notesPlaceholder')}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          )}
          {brief && (
            <div className="form-group">
              <label htmlFor="liria-brief">{t('forge.liria.reviewLabel')}</label>
              <textarea
                id="liria-brief"
                className="journal-textarea liria-brief"
                rows={14}
                maxLength={8000}
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
              />
            </div>
          )}
          <div className="profile-actions">
            <button type="button" className={`cta-button ${brief ? 'secondary' : 'primary'}`} disabled={busy !== 'none'} onClick={() => void prepare()}>
              {busy === 'brief' ? t('forge.liria.preparing') : brief ? t('forge.liria.redo') : t('forge.liria.prepare')}
            </button>
            {brief && (
              <>
                <button type="button" className="cta-button primary" disabled={busy !== 'none' || !brief.trim()} onClick={() => void confirmAndSend()}>
                  {t('forge.liria.send')}
                </button>
                <button type="button" className="forge-link" onClick={() => void copy()}>
                  {copied ? t('forge.liria.copied') : t('forge.liria.copy')}
                </button>
              </>
            )}
          </div>
          {sent && (
            <p className="profile-ok" role="status">
              {t('forge.liria.sent', { email: info.email })}
            </p>
          )}
        </>
      )}
      {error && (
        <p className="page-error" role="alert">
          {error}
        </p>
      )}
      <p className="profile-muted profile-small">
        {t('forge.liria.more')}{' '}
        <a href="https://secretaryliria.com/" target="_blank" rel="noreferrer">
          secretaryliria.com
        </a>
      </p>
    </section>
  );
}

/** Chi non ha ancora il piano Forgia può leggere ma non scrivere: può attivarlo per sé o per entrambi con lo sconto. */
/** Per chi non ha ancora un piano con la Forgia: la sua missione, e come aiutarsi a vicenda. */
function ForgeMission() {
  const { t } = useTranslation();
  return (
    <section className="card forge-mission" aria-labelledby="forge-mission-title">
      <p className="forge-mission-kicker">{t('forge.mission.kicker')}</p>
      <h2 id="forge-mission-title">{t('forge.mission.title')}</h2>
      <p>{t('forge.mission.p1')}</p>
      <p>{t('forge.mission.p2')}</p>
      <p className="forge-mission-gift">{t('forge.mission.p3')}</p>
      <p>{t('forge.mission.p4')}</p>
      <a className="cta-button primary" href="/plans">
        {t('forge.mission.cta')}
      </a>
    </section>
  );
}

function RoomPaywall({ matchId, partner }: { matchId: string; partner: string }) {
  const { t, locale } = useTranslation();
  const { account } = useAccount();
  const [duoPlan, setDuoPlan] = useState<PlanId>('part');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const paid = (account?.plans || []).filter((p) => p.priceCents > 0);

  const checkout = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError('');
    try {
      const { url } = await apiPost<{ url: string }>('/api/billing/checkout', body);
      window.location.assign(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('chat.error.generic'));
      setBusy(false);
    }
  };

  const chosen = paid.find((p) => p.id === duoPlan);
  const duoTotal = chosen ? (chosen.priceCents * 2 * 0.8) / 100 : 0;

  return (
    <section className="card forge-card room-paywall">
      <p>{t('forge.paywall.lead')}</p>
      <div className="forge-actions">
        <button type="button" className="cta-button primary" disabled={busy} onClick={() => checkout({ plan: paid[0]?.id ?? 'part' })}>
          {t('forge.paywall.self')}
        </button>
      </div>
      <div className="room-duo">
        <label htmlFor="duo-plan">{t('forge.paywall.duoLabel', { name: partner })}</label>
        <div className="constellation-link">
          <select id="duo-plan" value={duoPlan} onChange={(e) => setDuoPlan(e.target.value as PlanId)}>
            {paid.map((p) => (
              <option key={p.id} value={p.id}>
                {t(`plan.name.${p.id}`)} — {(p.priceCents / 100).toLocaleString(locale === 'it' ? 'it-IT' : 'en-GB', { style: 'currency', currency: 'EUR' })}
              </option>
            ))}
          </select>
          <button type="button" className="cta-button secondary" disabled={busy} onClick={() => checkout({ plan: duoPlan, sponsorMatchId: matchId })}>
            {t('forge.paywall.duo', { total: duoTotal.toLocaleString(locale === 'it' ? 'it-IT' : 'en-GB', { style: 'currency', currency: 'EUR' }) })}
          </button>
        </div>
      </div>
      {error && (
        <p className="page-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

type StoredFile = { name: string; size: number };

/** Archivio dei documenti della stanza (max 10 MB a file), visibile solo alle due persone. */
function RoomArchive({ matchId, canUpload }: { matchId: string; canUpload: boolean }) {
  const { t } = useTranslation();
  const [files, setFiles] = useState<StoredFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bucket = supabase.storage.from('forge-docs');

  const load = useCallback(async () => {
    const { data, error: listError } = await bucket.list(matchId, { limit: 100, sortBy: { column: 'created_at', order: 'desc' } });
    if (listError) {
      setError(listError.message);
      return;
    }
    setFiles((data || []).filter((f) => f.id).map((f) => ({ name: f.name, size: Number(f.metadata?.size || 0) })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  useEffect(() => {
    void load();
  }, [load]);

  const upload = async (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      setError(t('forge.archive.tooBig'));
      return;
    }
    setBusy(true);
    setError('');
    const safe = file.name.normalize('NFKD').replace(/[^\w.\-]+/g, '_').slice(-80) || 'file';
    const { error: upError } = await bucket.upload(`${matchId}/${Date.now()}-${safe}`, file, { upsert: false });
    if (upError) setError(upError.message);
    await load();
    setBusy(false);
  };

  const open = async (name: string) => {
    const { data, error: urlError } = await bucket.createSignedUrl(`${matchId}/${name}`, 60);
    if (urlError || !data) return setError(urlError?.message || t('chat.error.generic'));
    window.open(data.signedUrl, '_blank', 'noopener');
  };

  const remove = async (name: string) => {
    const { data, error: delError } = await bucket.remove([`${matchId}/${name}`]);
    if (delError || !data?.length) setError(t('forge.archive.cannotDelete'));
    await load();
  };

  const display = (name: string) => name.replace(/^\d+-/, '');

  return (
    <section className="card forge-card room-archive">
      <h2>{t('forge.archive.title')}</h2>
      {files.length === 0 && <p className="forge-lead">{t('forge.archive.empty')}</p>}
      <ul className="archive-list">
        {files.map((f) => (
          <li key={f.name}>
            <button type="button" className="forge-link" onClick={() => open(f.name)}>
              {display(f.name)}
            </button>
            <span className="archive-size">{Math.max(1, Math.round(f.size / 1024))} KB</span>
            <button type="button" className="forge-link" onClick={() => remove(f.name)} aria-label={t('forge.archive.delete', { name: display(f.name) })}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      {canUpload ? (
        <label className="cta-button secondary archive-upload">
          {busy ? t('forge.archive.uploading') : t('forge.archive.upload')}
          <input
            type="file"
            hidden
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload(file);
            }}
          />
        </label>
      ) : (
        <p className="chat-disclaimer">{t('forge.archive.locked')}</p>
      )}
      {error && (
        <p className="page-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
