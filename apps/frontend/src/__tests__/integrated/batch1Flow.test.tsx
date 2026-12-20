/**
 * Collaudo integrato del Batch 1 (E01–E20), senza costi: tutta l'app, un server finto in memoria,
 * conversazioni e risposte di Elayra inventate. Desktop e telefono.
 * Percorso: ospite fino al limite → accesso nella stessa scena → ripresa (import una volta) →
 * Diario e cambio di sezione mentre Elayra risponde → ritorno e promemoria.
 */
import '@testing-library/jest-dom';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { I18nProvider } from '../../i18n/I18nProvider';
import { GUEST_STORE } from '../../lib/guestTurns';
import { fakeSupabase } from '../../test/setup';

type Msg = { id: string; role: 'user' | 'assistant'; content: string; created_at: string };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const today = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** Un server Elayra finto: tiene in memoria solo dati inventati. */
function fakeServer() {
  const s = {
    guestLeft: 3,
    messages: [] as Msg[],
    imports: 0,
    feedback: [] as unknown[],
    nudges: [{ kind: 'morning', page: 'daily-light', day: today() }],
    /** Se impostato, la risposta in chat resta in sospeso finché il test non la libera. */
    hold: null as null | ((text: string) => void),
  };
  const sse = (events: Array<[string, unknown]>, waitFor?: Promise<string>) => {
    const enc = new TextEncoder();
    const stream = new ReadableStream({
      async start(c) {
        c.enqueue(enc.encode(`event: user\ndata: ${JSON.stringify({ id: 'u' })}\n\n`));
        const text = waitFor ? await waitFor : '';
        for (const [e, d] of events.length ? events : [['delta', { text }], ['done', { id: 'a', content: text }]] as Array<[string, unknown]>) {
          c.enqueue(enc.encode(`event: ${e}\ndata: ${JSON.stringify(d)}\n\n`));
        }
        c.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  };
  const handle = async (url: string, init?: RequestInit): Promise<Response> => {
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const at = new Date().toISOString();
    if (path === '/api/guest/chat') {
      if (s.guestLeft <= 0) return json({ error: 'basta', code: 'guest_limit' }, 429);
      s.guestLeft -= 1;
      return json({ content: `Risposta ospite fittizia numero ${3 - s.guestLeft}.`, left: s.guestLeft });
    }
    if (path === '/api/me')
      return json({ nickname: 'Prova', onboarded: true, referralCode: null, avatarKind: null, avatarPath: null, elayraNotes: '', plan: 'free', usage: { used: 0, limit: 300 }, subscription: null, grants: [], plans: [] });
    if (path.startsWith('/api/discovery')) return json({ visible: ['journal', 'diary', 'daily-light'], rewards: [], level: 0, locked: [], lore: false });
    if (path.startsWith('/api/chat/history')) return json({ messages: s.messages });
    if (path.startsWith('/api/chat/archive')) return json({ messages: s.messages.slice(-1), hasMore: false });
    if (path === '/api/chat/guest-import') {
      if (s.messages.length) return json({ imported: false });
      s.imports += 1;
      for (const m of [...body.messages, { role: 'assistant', content: body.greeting }]) s.messages.push({ id: String(s.messages.length), role: m.role, content: m.content, created_at: at });
      return json({ imported: true });
    }
    if (path === '/api/chat/greet') {
      s.messages.push({ id: String(s.messages.length), role: 'assistant', content: body.content, created_at: at });
      return json({ ok: true });
    }
    if (path === '/api/chat') {
      s.messages.push({ id: String(s.messages.length), role: 'user', content: body.content, created_at: at });
      if (s.hold) {
        const p = new Promise<string>((resolve) => (s.hold = resolve));
        return sse([], p);
      }
      return sse([['delta', { text: 'Risposta fittizia.' }], ['done', { id: 'a', content: 'Risposta fittizia.' }]]);
    }
    if (path === '/api/nudges') return json({ nudges: s.nudges });
    if (path === '/api/nudges/feedback') {
      s.feedback.push(body);
      return new Response(null, { status: 204 });
    }
    if (path.startsWith('/api/journal')) return json({ entries: [] });
    if (path.startsWith('/api/days')) return json({ days: [], hasMore: false });
    if (path.startsWith('/api/progress')) return json({ commitments: { today: null, recent: [] } });
    return json({});
  };
  return { s, handle };
}

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'telefono', width: 390, height: 844 },
];

const go = (path: string) =>
  act(() => {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });

const renderApp = () =>
  render(
    <I18nProvider>
      <App />
    </I18nProvider>
  );

describe.each(VIEWPORTS)('Batch 1, percorso integrato su $name', ({ width, height }) => {
  let server: ReturnType<typeof fakeServer>;

  beforeEach(() => {
    window.localStorage.clear();
    fakeSupabase.reset();
    // Un account di prova inventato, non ancora entrato.
    fakeSupabase.state.users.set('prova@example.test', {
      id: 'user-prova', email: 'prova@example.test', password: 'password-fittizia', user_metadata: { nickname: 'Prova' },
      created_at: new Date().toISOString(), last_sign_in_at: new Date().toISOString(),
    });
    server = fakeServer();
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => server.handle(String(url), init)));
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
    vi.stubGlobal('matchMedia', (q: string) => {
      const max = /max-width:\s*(\d+)px/.exec(q);
      const matches = q.includes('reduce') || (max ? width <= Number(max[1]) : false);
      return { matches, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} };
    });
    window.scrollTo = () => undefined;
    window.history.pushState({}, '', '/');
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('ospite → limite → accesso nella scena → ripresa → Diario e sezioni → ritorno e promemoria', async () => {
    const user = userEvent.setup();
    renderApp();

    // E02 · «Inizia» resta nella scena: prima la conferma dei 18 anni, poi il campo.
    const start = await screen.findByRole('button', { name: 'Get started' });
    await user.click(start);
    expect(screen.getByLabelText('I am at least 18 years old')).toHaveFocus();
    await user.click(screen.getByLabelText('I am at least 18 years old'));

    // E03 · Tre messaggi da ospite; al terzo il server conferma il limite.
    for (const text of ['primo messaggio fittizio', 'secondo messaggio fittizio', 'terzo messaggio fittizio']) {
      const field = await screen.findByLabelText('Write to Elayra');
      await waitFor(() => expect(field).not.toBeDisabled());
      await user.type(field, `${text}{Enter}`);
      await screen.findByText(new RegExp(`Risposta ospite fittizia numero ${3 - server.s.guestLeft}`));
    }
    expect(screen.getByText('Risposta ospite fittizia numero 3.')).toBeInTheDocument();

    // E04/E05 · Accesso sotto la chat, nella stessa pagina, con la frase della lucina.
    const box = await screen.findByRole('region', { name: 'Log in or create your account' });
    expect(within(box).getByText('To keep talking with me, tell me who you are.')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
    await user.click(within(box).getByRole('tab', { name: 'I already have an account' }));
    await user.type(within(box).getByLabelText('Email'), 'prova@example.test');
    await user.type(within(box).getByLabelText('Password'), 'password-fittizia');
    await user.click(within(box).getByRole('button', { name: 'Sign In' }));

    // E06 · Ripresa: la chat da ospite entra nell'account una sola volta, con il saluto #74.
    await waitFor(() => expect(window.location.pathname).toBe('/journal'));
    await waitFor(() => expect(server.s.imports).toBe(1), { timeout: 6000 });
    expect(server.s.messages.filter((m) => m.role === 'user').map((m) => m.content)).toEqual([
      'primo messaggio fittizio', 'secondo messaggio fittizio', 'terzo messaggio fittizio',
    ]);
    expect(await screen.findByText(/Here you are, Prova\./, {}, { timeout: 6000 })).toBeInTheDocument();
    expect(window.localStorage.getItem(GUEST_STORE)).toBeNull();

    // E11 · Il Diario mostra la conversazione di oggi come non ancora salvata.
    go('/diario');
    expect(await screen.findByText("You've written 3 messages to Elayra today.")).toBeInTheDocument();
    expect(screen.queryByText('primo messaggio fittizio')).toBeNull();

    // E13 · Tornati a casa, si scrive a Elayra e si cambia sezione mentre risponde: la chat non si chiude.
    go('/journal');
    server.s.hold = () => undefined;
    const field = await screen.findByLabelText('Write to Elayra', {}, { timeout: 6000 });
    await user.type(field, 'messaggio fittizio mentre cambio pagina{Enter}');
    go('/diario');
    await act(async () => server.s.hold?.('Risposta arrivata dopo il cambio di pagina.'));
    expect(await screen.findByText('Risposta arrivata dopo il cambio di pagina.', {}, { timeout: 6000 })).toBeInTheDocument();
    server.s.hold = null;

    // Ritorno: nuova visita, l'import non si ripete.
    cleanup();
    window.history.pushState({}, '', '/journal');
    renderApp();
    expect(await screen.findByText(/An intention for today\?/, {}, { timeout: 8000 })).toBeInTheDocument();
    expect(server.s.imports).toBe(1);

    // E17 · Promemoria: «Non mi serve più», commento saltato → niente scritto sul server.
    await user.click(screen.getByRole('button', { name: "I don't need this anymore" }));
    await user.click(screen.getByRole('button', { name: 'No thanks' }));
    expect(server.s.feedback).toEqual([]);
    cleanup();
    window.history.pushState({}, '', '/journal');
    renderApp();
    await screen.findByText(/Here I am, Prova|Raccontami|Risposta/, {}, { timeout: 8000 }).catch(() => undefined);
    await new Promise((r) => setTimeout(r, 1500));
    expect(screen.queryByText(/An intention for today\?/)).toBeNull();
  }, 90000);
});

describe('Batch 1, browser in italiano (E01 + saluto #74)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    fakeSupabase.reset();
    vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['it-IT', 'it']);
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
    window.scrollTo = () => undefined;
    window.history.pushState({}, '', '/');
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('senza scelta salvata l’app parte in italiano e «Inizia ora» resta nella scena', async () => {
    const server = fakeServer();
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => server.handle(String(url), init)));
    const user = userEvent.setup();
    renderApp();
    await user.click(await screen.findByRole('button', { name: 'Inizia ora' }));
    expect(screen.getByLabelText(/Ho almeno 18 anni|Confermo di avere almeno 18 anni/)).toHaveFocus();
    expect(window.location.pathname).toBe('/');
  });
});
