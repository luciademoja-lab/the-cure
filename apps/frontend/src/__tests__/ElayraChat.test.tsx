import { recordStep } from '../lib/trail';
import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { FairyStage } from '../components/fairy/FairyLayer';
import { setFairyGate } from '../lib/fairyGate';
import { Account } from '../contexts/AccountContext';
import { fairySignals } from '../components/fairy/fairySignals';
import { fakeSupabase } from '../test/setup';
import { I18nProvider } from '../i18n/I18nProvider';
import { MemoryRouter } from 'react-router-dom';
import { ElayraBubbles, splitElayra } from '../components/molecules/ElayraBubbles';

const PERSON = { nickname: 'Lucia', plan: 'h24' } as unknown as Account;

/** La fata su una pagina qualsiasi: si sveglia toccandola. */
const renderChat = async () => {
  setFairyGate({ uid: 'u', account: PERSON });
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={['/daily-light']}>
      <I18nProvider>
        <FairyStage />
      </I18nProvider>
    </MemoryRouter>
  );
  await user.click(screen.getByRole('button', { name: 'Wake Elayra' }));
  return user;
};

/** Quando Elayra ha finito di parlare, la riga per risponderle si apre da sola (niente pulsante «Rispondi»). */
const reply = async (_user: ReturnType<typeof userEvent.setup>) => {
  await screen.findByLabelText('Write to Elayra', undefined, { timeout: 5000 });
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function sse(events: Array<[string, unknown]>) {
  const text = events.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
  // Spezzato a metà per verificare che il parser regga blocchi incompleti.
  const mid = Math.floor(text.length / 2);
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(enc.encode(text.slice(0, mid)));
      controller.enqueue(enc.encode(text.slice(mid)));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

type Route = (url: string, init?: RequestInit) => Response | Promise<Response> | undefined;

describe('Elayra fata: la conversazione', () => {
  const fetchMock = vi.fn();
  let routes: Route = () => undefined;

  beforeEach(() => {
    fakeSupabase.signInAs();
    fetchMock.mockReset();
    // Niente animazione: la nuvoletta mostra subito tutto il testo.
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => (await routes(url, init)) ?? json({}));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('al primissimo incontro chiede come chiamarti e lo ricorda nella conversazione', async () => {
    routes = (url) => (url.includes('/history') ? json({ messages: [] }) : url.includes('/archive') ? json({ messages: [], hasMore: false }) : undefined);
    await renderChat();
    expect(await screen.findByText("Hi, I'm Elayra.")).toBeInTheDocument();
    expect(await screen.findByText(/with the help of a gentle mirror/, {}, { timeout: 5000 })).toBeInTheDocument();
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => u === '/api/chat/greet')).toBe(true));
  });

  it('a chi torna dice il nome', async () => {
    routes = (url) =>
      url.includes('/history') ? json({ messages: [] }) : url.includes('/archive') ? json({ messages: [{ id: '1', role: 'user', content: 'x' }], hasMore: true }) : undefined;
    await renderChat();
    expect(await screen.findByText("Here I am, Lucia. I'm listening.")).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([u]) => u === '/api/chat/greet')).toBe(false);
  });

  it('riprende da dove si era rimaste oggi', async () => {
    routes = (url) =>
      url.includes('/history')
        ? json({ messages: [{ id: '1', role: 'user', content: 'ieri ero giù' }, { id: '2', role: 'assistant', content: '[[umore:compassionevole]]\nRaccontami.' }] })
        : undefined;
    await renderChat();
    expect(await screen.findByText('Raccontami.')).toBeInTheDocument();
    expect(screen.getByText('ieri ero giù')).toBeInTheDocument();
    expect(screen.queryByText(/umore/)).toBeNull();
  });

  it('la Daily Light si scrive in chat: Elayra la ricorda, "Andiamo" apre la scrittura e il messaggio diventa l\'intenzione', async () => {
    const day = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const today = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
    routes = (url) => {
      if (url.includes('/history')) return json({ messages: [] });
      if (url.includes('/archive')) return json({ messages: [{}], hasMore: false });
      if (url === '/api/nudges') return json({ nudges: [{ kind: 'morning', page: 'daily-light', day: today }] });
      if (url === '/api/chat') return sse([['user', { id: 'u1' }], ['ritual', { kind: 'morning', both: false }], ['delta', { text: 'Bella intenzione.' }], ['done', { id: 'a1', content: 'Bella intenzione.' }]]);
      return undefined;
    };
    window.localStorage.clear();
    const user = await renderChat();
    // Il promemoria lo dice Elayra stessa, dopo il saluto, nella sua nuvoletta.
    expect(await screen.findByText(/An intention for today\?/, undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Later' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: "Let's go" }));
    expect(await screen.findByText(/Morning intention: what you write now will be saved/)).toBeInTheDocument();
    expect(screen.getByText(/It doesn't need to be a beautiful sentence/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Write to Elayra'), 'più calma{Enter}');
    expect(await screen.findByText('Bella intenzione.')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([u]) => u === '/api/chat')!;
    expect(JSON.parse(call[1].body)).toEqual({ ritual: 'morning', day: today, content: 'più calma' });
    expect(screen.queryByText(/Morning intention: what you write now/)).toBeNull();
  });

  it('E17 promemoria: Non mi serve più lo spegne, e il commento facoltativo arriva come nota', async () => {
    const day = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const today = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
    routes = (url) => {
      if (url.includes('/history')) return json({ messages: [] });
      if (url.includes('/archive')) return json({ messages: [{}], hasMore: false });
      if (url === '/api/nudges') return json({ nudges: [{ kind: 'morning', page: 'daily-light', day: today }] });
      if (url === '/api/nudges/feedback') return new Response(null, { status: 204 });
      return undefined;
    };
    window.localStorage.clear();
    const user = await renderChat();
    expect(await screen.findByText(/An intention for today\?/, undefined, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: "I don't need this anymore" }));
    expect(window.localStorage.getItem('elayra.nudge.off.morning')).toBe('1');
    expect(screen.getByText(/I won't remind you of this again\./)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Want to add a comment\?/), 'commento fittizio');
    await user.click(screen.getByRole('button', { name: 'Send comment' }));
    const call = fetchMock.mock.calls.find(([u]) => u === '/api/nudges/feedback');
    expect(JSON.parse(call![1].body)).toEqual({ kind: 'morning', choice: 'off', comment: 'commento fittizio' });
    expect(await screen.findByText('Thank you.')).toBeInTheDocument();
  });

  it('la × in alto nella nuvoletta chiude la chat; non c’è più il pulsante per salutarla', async () => {
    routes = (url) => (url.includes('/history') ? json({ messages: [] }) : url.includes('/archive') ? json({ messages: [{}], hasMore: false }) : undefined);
    const user = await renderChat();
    await screen.findByText("Here I am, Lucia. I'm listening.");
    await reply(user);
    expect(screen.queryByRole('button', { name: 'Say goodbye' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByText("Here I am, Lucia. I'm listening.")).toBeNull(), { timeout: 4000 });
  });

  it('tornando a scriverle, i passi fatti nell\'app partono con il messaggio e poi si dimenticano', async () => {
    routes = (url) => {
      if (url.includes('/history')) return json({ messages: [] });
      if (url.includes('/archive')) return json({ messages: [{}], hasMore: false });
      if (url === '/api/chat') return sse([['user', { id: 'u1' }], ['done', { id: 'a1', content: 'Eccoti.' }]]);
      return undefined;
    };
    const user = await renderChat();
    await screen.findByText("Here I am, Lucia. I'm listening.");
    await reply(user);
    recordStep('page', 'Tarocchi');
    await user.type(screen.getByLabelText('Write to Elayra'), 'eccomi{Enter}');
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => u === '/api/chat')).toBe(true));
    const call = fetchMock.mock.calls.find(([u]) => u === '/api/chat')!;
    const body = JSON.parse(call[1].body);
    expect(body.content).toBe('eccomi');
    expect(body.trail).toEqual([expect.objectContaining({ kind: 'page', what: 'Tarocchi' })]);
    expect(window.sessionStorage.getItem('elayra.trail')).toBeNull();
  });

  it('invia il messaggio e mostra la risposta di Elayra arrivata in streaming', async () => {
    routes = (url) => {
      if (url.includes('/history')) return json({ messages: [] });
      if (url.includes('/archive')) return json({ messages: [{}], hasMore: false });
      if (url === '/api/chat') return sse([['user', { id: 'u1' }], ['delta', { text: '[[umore:felice]]\nSono ' }], ['delta', { text: 'qui.' }], ['done', { id: 'a1', content: 'Sono qui.' }]]);
      return undefined;
    };
    const user = await renderChat();
    await screen.findByText("Here I am, Lucia. I'm listening.");
    await reply(user);
    await user.type(screen.getByLabelText('Write to Elayra'), 'mi sento sola{Enter}');
    expect(await screen.findByText('Sono qui.')).toBeInTheDocument();
    expect(screen.getByText('mi sento sola')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([u]) => u === '/api/chat')!;
    expect(JSON.parse(call[1].body)).toEqual({ content: 'mi sento sola' });
    expect(call[1].headers.Authorization).toBe('Bearer test-token');
    // Quando Elayra ha risposto, la riga per scrivere torna da sola, vuota.
    expect(await screen.findByLabelText('Write to Elayra', undefined, { timeout: 5000 })).toHaveValue('');
  });

  it('mostra l’errore del server invece di una risposta finta', async () => {
    routes = (url) => {
      if (url.includes('/history')) return json({ messages: [] });
      if (url.includes('/archive')) return json({ messages: [{}], hasMore: false });
      if (url === '/api/chat') return json({ error: 'Per oggi ci siamo dette tanto. Torniamo a parlarci domani.' }, 429);
      return undefined;
    };
    const user = await renderChat();
    await screen.findByText("Here I am, Lucia. I'm listening.");
    await reply(user);
    await user.type(screen.getByLabelText('Write to Elayra'), 'ciao');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Per oggi ci siamo dette tanto. Torniamo a parlarci domani.')).toBeInTheDocument();
    // Al limite dei messaggi, e solo lì, compare l'invito ai piani.
    expect(await screen.findByRole('button', { name: 'See the plans' }, { timeout: 5000 })).toBeInTheDocument();
  });

  it('se la connessione cade a metà risposta, recupera la risposta già salvata', async () => {
    let historyCalls = 0;
    routes = (url) => {
      if (url.includes('/history')) {
        historyCalls += 1;
        return historyCalls === 1
          ? json({ messages: [] })
          : json({ messages: [{ id: 'u1', role: 'user', content: 'sto tornando da mia mamma' }, { id: 'a1', role: 'assistant', content: 'Ti ascolto, dopo così tanto tempo.' }] });
      }
      if (url.includes('/archive')) return json({ messages: [{}], hasMore: false });
      if (url === '/api/chat') {
        const enc = new TextEncoder();
        const broken = new ReadableStream({
          start(controller) {
            controller.enqueue(enc.encode('event: user\ndata: {"id":"u1"}\n\nevent: delta\ndata: {"text":"Ti ascolto, dopo così"}\n\n'));
            controller.error(new TypeError('network error'));
          },
        });
        return new Response(broken, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      }
      return undefined;
    };
    const user = await renderChat();
    await screen.findByText("Here I am, Lucia. I'm listening.");
    await reply(user);
    await user.type(screen.getByLabelText('Write to Elayra'), 'sto tornando da mia mamma{Enter}');
    expect(await screen.findByText('Ti ascolto, dopo così tanto tempo.', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText(/network error/i)).toBeNull();
  });

  it('le conversazioni di prima si caricano sopra, nella nuvoletta, 20 alla volta', async () => {
    const line = (i: number) => ({ id: `m${i}`, role: i % 2 ? 'assistant' : 'user', content: `frase ${i}`, created_at: new Date(Date.UTC(2026, 10, 1, 10, i)).toISOString() });
    routes = (url) => {
      if (url.includes('/history')) return json({ messages: [] });
      if (url.includes('/archive?limit=1')) return json({ messages: [{}], hasMore: true });
      if (url.includes('/archive') && url.includes('before=')) return json({ messages: [line(0), line(1)], hasMore: false });
      if (url.includes('/archive')) return json({ messages: Array.from({ length: 20 }, (_, i) => line(i + 2)), hasMore: true });
      return undefined;
    };
    const user = await renderChat();
    await screen.findByText("Here I am, Lucia. I'm listening.");
    expect(screen.queryByRole('button', { name: 'Open the scroll of your conversations' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Earlier conversations' }));
    expect(await screen.findByText('frase 21')).toBeInTheDocument();
    expect(screen.queryByText('frase 0')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Earlier conversations' }));
    expect(await screen.findByText('frase 0')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Earlier conversations' })).toBeNull();
  });

  it('quando ci si saluta, la fata saluta con la mano e torna a dormire', async () => {
    routes = (url) => {
      if (url.includes('/history')) return json({ messages: [] });
      if (url.includes('/archive')) return json({ messages: [{}], hasMore: false });
      if (url === '/api/chat') return sse([['delta', { text: 'Buonanotte, a domani.\n[[saluto]]' }], ['done', { id: 'a1', content: 'x' }]]);
      return undefined;
    };
    const user = await renderChat();
    await screen.findByText("Here I am, Lucia. I'm listening.");
    await reply(user);
    await user.type(screen.getByLabelText('Write to Elayra'), 'buonanotte{Enter}');
    expect(await screen.findByText('Buonanotte, a domani.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Wake Elayra' })).toBeInTheDocument(), { timeout: 7000 });
    expect(screen.queryByLabelText('Write to Elayra')).toBeNull();
  }, 10000);

  it('finito il messaggio, la riga per scrivere si apre da sola, senza pulsante «Rispondi», con l’avviso in piccolo sotto', async () => {
    routes = (url) => (url.includes('/history') ? json({ messages: [] }) : url.includes('/archive') ? json({ messages: [{}] }) : undefined);
    const user = await renderChat();
    await screen.findByText("Here I am, Lucia. I'm listening.");
    expect(screen.queryByRole('button', { name: /Upgrade to H24/ })).toBeNull();
    await reply(user);
    expect(screen.queryByRole('button', { name: 'Reply' })).toBeNull();
    expect(screen.getByLabelText('Write to Elayra')).toBeInTheDocument();
    expect(screen.getByText(/not a therapist/)).toBeInTheDocument();
  });
});

describe('segnali per la fata', () => {
  it('legge l’umore e il saluto, e nella nuvoletta non si vedono', () => {
    const reply = '[[umore:curiosa]]\nE poi?\n[[saluto]]\n[[nome:Lu]]';
    expect(fairySignals(reply)).toEqual({ mood: 'curious', goodbye: true });
    expect(fairySignals('ciao')).toEqual({ mood: null, goodbye: false });
    expect(splitElayra(reply)).toEqual([{ text: 'E poi?', pages: [] }]);
  });
});

describe('consenso a crescere in chat', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fakeSupabase.signInAs();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('il marcatore diventa due pulsanti; scelto “sì”, resta la conferma', async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(json({ consent: null }));
    render(
      <MemoryRouter>
        <I18nProvider>
          <ElayraBubbles content={'Posso chiederti una cosa?\n[[consenso]]'} />
        </I18nProvider>
      </MemoryRouter>
    );
    expect(screen.queryByText(/consenso/)).toBeNull();
    fetchMock.mockResolvedValueOnce(json({ consent: true }));
    await user.click(await screen.findByRole('button', { name: 'Yes, I’ll help Elayra grow' }));
    expect(await screen.findByText(/Choice saved/)).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe('/api/consent/training');
    expect(JSON.parse(init.body)).toEqual({ allow: true, source: 'chat' });
  });

  it('se la scelta è già fatta, niente pulsanti', async () => {
    fetchMock.mockResolvedValueOnce(json({ consent: false }));
    render(
      <MemoryRouter>
        <I18nProvider>
          <ElayraBubbles content={'Ciao.\n[[consenso]]'} />
        </I18nProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText(/nothing changes/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /help Elayra grow/ })).toBeNull();
  });
});

describe('Elayra in più messaggi', () => {
  it('divide il testo in bolle e trasforma il marcatore della pagina in un pulsante', () => {
    const parts = splitElayra('Caspita.\n[[pausa]]\nTi va di provare?\n[[pagina:daily-light]]');
    expect(parts).toEqual([
      { text: 'Caspita.', pages: [] },
      { text: 'Ti va di provare?', pages: ['daily-light'] },
    ]);
    expect(splitElayra('Ciao [[pa')).toEqual([{ text: 'Ciao', pages: [] }]);
    expect(splitElayra('x\n[[pagina:admin]]')).toEqual([{ text: 'x', pages: [] }]);
  });

  it('riconosce il pulsante anche se Elayra scrive il nome della pagina in italiano', () => {
    const parts = splitElayra('Eccolo.\n[[pagina:diario]]\n[[pausa]]\nE qui.\n[[Pagina: Daily Light]]');
    expect(parts).toEqual([
      { text: 'Eccolo.', pages: ['diary'] },
      { text: 'E qui.', pages: ['daily-light'] },
    ]);
  });

  it('mostra tutte le bolle di un messaggio già salvato, con il pulsante', () => {
    render(
      <MemoryRouter>
        <I18nProvider>
          <ElayraBubbles content={'Caspita.\n[[pausa]]\nProva qui.\n[[pagina:daily-light]]'} />
        </I18nProvider>
      </MemoryRouter>
    );
    expect(screen.getByText('Caspita.')).toBeInTheDocument();
    expect(screen.getByText('Prova qui.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go to Daily Light' })).toBeInTheDocument();
  });
});

import { DiaryPage } from '../pages/DiaryPage';
import { AuthProvider } from '../contexts/AuthContext';

describe('Diario', () => {
  it('mostra la pagina più recente con le parole della persona e ciò che è emerso', async () => {
    fakeSupabase.signInAs();
    vi.stubGlobal(
      'fetch',
      // Una risposta nuova per ogni richiesta: il Diario legge anche la chat di oggi (E11).
      vi.fn().mockImplementation(async () =>
        json({
          entries: [
            { id: 'b', day: '2026-11-22', userWords: ['ho litigato con mia sorella'], content: 'È emerso il bisogno di essere capita.', mood: 5, energy: 'low', lightPointsEarned: 5, timestamp: '2026-11-22T20:00:00Z' },
            { id: 'a', day: '2026-11-21', userWords: ['giornata tranquilla'], content: 'Calma.', mood: 7, energy: 'moderate', lightPointsEarned: 5, timestamp: '2026-11-21T20:00:00Z' },
          ],
        })
      )
    );
    render(
      <MemoryRouter>
        <I18nProvider>
          <AuthProvider>
            <DiaryPage />
          </AuthProvider>
        </I18nProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText('ho litigato con mia sorella')).toBeInTheDocument();
    expect(screen.getByText('È emerso il bisogno di essere capita.')).toBeInTheDocument();
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

import { canDictate } from '../components/atoms/UpgradeVoiceButton';

describe('voce e piani', () => {
  it('le note vocali sono incluse da Part time in su', () => {
    expect(canDictate('free')).toBe(false);
    expect(canDictate('forgia')).toBe(false);
    expect(canDictate('part')).toBe(true);
    expect(canDictate('h24')).toBe(true);
  });


});

import { FairyLayer } from '../components/fairy/FairyLayer';

describe('la lucciola c’è in tutte le pagine', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setFairyGate({ uid: null, account: null });
  });

  it('anche sulla home, per chi è entrato, si può svegliarla', async () => {
    fakeSupabase.signInAs();
    setFairyGate({ uid: null, account: null });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url === '/api/me' ? json({ nickname: 'Lucia', onboarded: true, plan: 'h24' }) : json({ messages: [] }))));
    render(
      <MemoryRouter initialEntries={['/']}>
        <I18nProvider>
          <AuthProvider>
            <FairyLayer />
          </AuthProvider>
        </I18nProvider>
      </MemoryRouter>
    );
    expect(await screen.findByRole('button', { name: 'Wake Elayra' })).toBeInTheDocument();
  });

  it('non c’è nelle pagine di accesso', async () => {
    fakeSupabase.signInAs();
    setFairyGate({ uid: null, account: null });
    vi.stubGlobal('fetch', vi.fn(async () => json({ nickname: 'Lucia', onboarded: true })));
    render(
      <MemoryRouter initialEntries={['/login']}>
        <I18nProvider>
          <AuthProvider>
            <FairyLayer />
          </AuthProvider>
        </I18nProvider>
      </MemoryRouter>
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: 'Wake Elayra' })).toBeNull();
  });
});

