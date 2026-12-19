import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../contexts/AuthContext';
import { I18nProvider } from '../i18n/I18nProvider';
import { LandingPage } from '../pages/LandingPage';
import { LorePage } from '../pages/LorePage';
import { fakeSupabase } from '../test/setup';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/lore" element={<LorePage />} />
            <Route path="/register" element={<p>Pagina di registrazione</p>} />
          </Routes>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );

describe('la home di chi visita senza account', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('Elayra si presenta come guida, e le stanze sono stelle', async () => {
    renderAt('/');
    expect(await screen.findByText(/I'll be your guide on a path designed for your personal growth/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Write how you feel. Elayra helps you find the answer within yourself.' })).toBeInTheDocument();
    const stars = screen.getByRole('navigation', { name: 'The rooms of Elayra' });
    // Tarocchi e Sincronicità non sono nel cielo di chi arriva: li apre Elayra, a chi ha un lato esoterico.
    expect(stars.querySelectorAll('button')).toHaveLength(6);
    expect(within(stars).queryByRole('button', { name: 'Tarot' })).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'The Forge' }));
    expect(await screen.findByText(/It opens with three ingredients of your Path/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Diary' }));
    expect(await screen.findByText("It opens once you're inside.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Diary' }));
    expect(await screen.findByText("It opens once you're inside.")).toBeInTheDocument();
  });

  it('si scambiano tre messaggi, poi l’invito a creare il proprio spazio', async () => {
    let n = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toContain('/api/guest/chat');
      const body = JSON.parse(String(init?.body));
      n += 1;
      expect(body.messages.filter((m: { role: string }) => m.role === 'user')).toHaveLength(n);
      expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
      return json({ content: `[[umore:curiosa]]\nRisposta ${n}`, left: 3 - n });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderAt('/');
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText('I am at least 18 years old'));
    const field = await screen.findByLabelText('Write to Elayra');
    for (const word of ['ciao', 'sto bene', 'e tu?']) {
      await user.type(field, `${word}{Enter}`);
      expect(await screen.findByText(`Risposta ${fetchMock.mock.calls.length}`)).toBeInTheDocument();
    }
    expect(screen.queryByText('[[umore:curiosa]]')).toBeNull();
    expect(await screen.findByText(/To keep talking with me, create your space/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Write to Elayra')).toBeNull();
    expect(screen.getByRole('link', { name: 'Create your space' })).toHaveAttribute('href', '/register');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('se un messaggio fa pensare a un pericolo, compaiono i numeri di aiuto', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ content: 'Sono qui con te. Sei al sicuro adesso?', left: 2, crisis: 'self' })));
    renderAt('/');
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText('I am at least 18 years old'));
    await user.type(await screen.findByLabelText('Write to Elayra'), 'non voglio più vivere{Enter}');
    const card = await screen.findByRole('alert', { name: 'Help now' });
    expect(within(card).getByRole('link', { name: '112' })).toHaveAttribute('href', 'tel:112');
    expect(within(card).getByRole('link', { name: '02 2327 2327' })).toHaveAttribute('href', 'tel:+390223272327');
  });

  it('prima di scrivere: avviso che è un’IA e conferma dei 18 anni; la conversazione si può cancellare', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ content: 'Risposta uno', left: 2 })));
    renderAt('/');
    const user = userEvent.setup();
    expect(await screen.findByText(/Elayra is an AI, not a person or a therapist/)).toBeInTheDocument();
    const field = await screen.findByLabelText('Write to Elayra');
    expect(field).toBeDisabled();
    await user.click(screen.getByLabelText('I am at least 18 years old'));
    expect(field).toBeEnabled();
    expect(window.localStorage.getItem('elayra-guest-v1-adult')).toBe('1');
    await user.type(field, 'ciao{Enter}');
    expect(await screen.findByText('Risposta uno')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete this conversation' }));
    expect(screen.queryByText('Risposta uno')).toBeNull();
    expect(window.localStorage.getItem('elayra-guest-v1')).toBeNull();
    expect(screen.getByText(/Conversation deleted from this browser/)).toBeInTheDocument();
  });

  it('se il server dice che i messaggi sono finiti, compare subito l’invito', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'basta', code: 'guest_limit' }, 429)));
    renderAt('/');
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText('I am at least 18 years old'));
    await user.type(await screen.findByLabelText('Write to Elayra'), 'ciao{Enter}');
    expect(await screen.findByText(/To keep talking with me, create your space/)).toBeInTheDocument();
  });

  it('chi ha un account vede la sua home di sempre', async () => {
    fakeSupabase.signInAs();
    renderAt('/');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument());
    expect(screen.queryByLabelText('Write to Elayra')).toBeNull();
  });
});

describe('Lore', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const stubLore = () =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/api/lore'))
          return json({ book: 'Specchio Quantico — Chi sono io?', whole: false, signedIn: false, chapters: [{ slug: 'cap-i', title: 'Quando il velo si è spezzato', open: true, free: true }] });
        if (url.endsWith('/api/lore/cap-i'))
          return json({ chapter: { slug: 'cap-i', title: 'Quando il velo si è spezzato', body: '## Il velo\n\nUno.\n\n## Lo Specchio\n\nDue.\n\n## Sullo Specchio\n\nTre.' } });
        throw new Error(url);
      })
    );

  it('entrando, Elayra spiega punto, cerchio e triangolo; "non mostrarlo più" vale per sempre', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList
    );
    stubLore();
    const first = renderAt('/lore');
    const guide = await screen.findByRole('dialog', { name: 'Elayra' });
    expect(within(guide).getByText(/The point is the narration/)).toBeInTheDocument();
    expect(within(guide).getByText(/The circle is the conversation/)).toBeInTheDocument();
    expect(within(guide).getByText(/The triangle is the reflection/)).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(within(guide).getByRole('button', { name: "Don't show this again" }));
    expect(screen.queryByRole('dialog')).toBeNull();
    // Si può sempre riaprire a mano.
    await user.click(screen.getByRole('button', { name: 'How to read the book' }));
    expect(screen.getByRole('dialog', { name: 'Elayra' })).toBeInTheDocument();
    first.unmount();
    window.sessionStorage.clear();
    renderAt('/lore');
    await screen.findByRole('button', { name: 'How to read the book' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('"inizia a leggere" lo chiude per questa visita, e ogni parte del capitolo porta il suo segno', async () => {
    stubLore();
    renderAt('/lore');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Start reading' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.localStorage.getItem('elayra.loreGuide.never')).toBeNull();
    await user.click(screen.getAllByRole('button', { name: 'Quando il velo si è spezzato' })[0]);
    expect(await screen.findByRole('heading', { name: /Il velo\s*the point: the narration/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Lo Specchio\s*the circle: the conversation/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Sullo Specchio\s*the triangle: the reflection/ })).toBeInTheDocument();
  });

  it('tre capitoli si sfogliano liberamente, il finale è chiuso', async () => {
    const chapters = [
      { slug: 'cap-i', title: 'Quando il velo si è spezzato', open: true, free: true },
      { slug: 'cap-vii', title: 'Rileggere il vero', open: true, free: true },
      { slug: 'cap-xv', title: 'Il campo infranto', open: true, free: true },
      { slug: 'chiusura', title: "La voce dell'Uno", open: false, free: false },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/api/lore')) return json({ book: 'Specchio Quantico — Chi sono io?', whole: false, signedIn: false, chapters });
        if (url.endsWith('/api/lore/cap-vii')) return json({ chapter: { slug: 'cap-vii', title: 'Rileggere il vero', body: 'Primo.\n\n## Entanglement\n\nSecondo.' } });
        throw new Error(url);
      })
    );
    renderAt('/lore');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /The ending/ }));
    expect(screen.getByText('The whole book, ending included, can be read from the Part time plan.')).toBeInTheDocument();
    expect(screen.queryByText("La voce dell'Uno")).toBeNull();
    // I tre capitoli liberi stanno anche in cima, prima dell'indice.
    const start = screen.getByRole('region', { name: 'Free to read' });
    expect(within(start).getAllByRole('button').map((b) => b.textContent)).toEqual(['Quando il velo si è spezzato', 'Rileggere il vero', 'Il campo infranto']);
    await user.click(within(start).getByRole('button', { name: 'Rileggere il vero' }));
    expect(await screen.findByRole('heading', { name: 'Entanglement' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Quando il velo si è spezzato/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Il campo infranto/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create your space' })).toHaveAttribute('href', '/register');
  });
});
