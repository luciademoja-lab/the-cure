import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DayCard, todayNow } from '../components/fairy/DayCard';
import { snoozeNudge, type Nudge } from '../components/fairy/ChatNudges';
import { I18nProvider } from '../i18n/I18nProvider';
import { fakeSupabase } from '../test/setup';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const morning: Nudge = { kind: 'morning', page: 'daily-light', day: '2026-12-19' };
const step = (id: string, text: string, status: 'open' | 'done' | 'missed', day = '2026-12-18') => ({ id, text, status, day });

describe('E16 il tuo giorno: prossimo passo e cose in sospeso', () => {
  beforeEach(() => {
    window.localStorage.clear();
    fakeSupabase.signInAs();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('il passo di oggi è il prossimo; i passi aperti di prima sono in sospeso', () => {
    const now = todayNow(
      { commitments: { today: step('t', 'Passo fittizio di oggi', 'open', '2026-12-19'), recent: [step('a', 'Passo fittizio aperto', 'open'), step('b', 'Fatto fittizio', 'done')] } },
      [morning]
    );
    expect(now.today?.text).toBe('Passo fittizio di oggi');
    expect(now.pending.map((p) => p.text)).toEqual(['Passo fittizio aperto']);
  });

  it('un momento rimandato non si ripresenta da solo', () => {
    snoozeNudge(morning);
    expect(todayNow({ commitments: { today: null, recent: [] } }, [morning]).next).toBeNull();
  });

  it('nella carta: prossimo passo e in sospeso in cima al giorno', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('/api/progress')
          ? json({ commitments: { today: null, recent: [step('a', 'Passo fittizio aperto', 'open')] } })
          : url.includes('/api/nudges')
            ? json({ nudges: [morning] })
            : json({ days: [], hasMore: false })
      )
    );
    const user = userEvent.setup();
    render(
      <I18nProvider>
        <DayCard />
      </I18nProvider>
    );
    await user.click(screen.getByRole('button', { name: 'Your day' }));
    expect(await screen.findByText('Next step')).toBeInTheDocument();
    expect(screen.getByText('The first reminder below.')).toBeInTheDocument();
    expect(await screen.findByText(/An intention for today\?/)).toBeInTheDocument();
    expect(screen.getByText('Still open')).toBeInTheDocument();
    expect(screen.getByText('Passo fittizio aperto')).toBeInTheDocument();
  });

  it('E17 pannello Promemoria: Fatto, Più tardi, Non mi serve più con commento facoltativo', async () => {
    const feedback: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.includes('/api/nudges/feedback')) {
          feedback.push(JSON.parse(String(init?.body)));
          return new Response(null, { status: 204 });
        }
        if (url.includes('/api/nudges')) return json({ nudges: [morning, { kind: 'diary', page: 'diary', day: '2026-12-18' }] });
        if (url.includes('/api/progress')) return json({ commitments: { today: null, recent: [] } });
        return json({ days: [], hasMore: false });
      })
    );
    const user = userEvent.setup();
    render(
      <I18nProvider>
        <DayCard />
      </I18nProvider>
    );
    await user.click(screen.getByRole('button', { name: 'Your day' }));
    const panel = await screen.findByRole('region', { name: 'Reminders' });
    expect(await within(panel).findByText(/Yesterday's conversation has become a page/)).toBeInTheDocument();
    const offButtons = within(panel).getAllByRole('button', { name: "I don't need this anymore" });
    await user.click(offButtons[1]);
    expect(window.localStorage.getItem('elayra.nudge.off.diary')).toBe('1');
    expect(within(panel).queryByText(/Yesterday's conversation has become a page/)).toBeNull();
    await user.type(within(panel).getByLabelText(/Want to add a comment\?/), 'commento fittizio');
    await user.click(within(panel).getByRole('button', { name: 'Send comment' }));
    expect(feedback).toEqual([{ kind: 'diary', choice: 'off', comment: 'commento fittizio' }]);
    await user.click(within(panel).getByRole('button', { name: 'Done' }));
    expect(within(panel).queryByText(/An intention for today\?/)).toBeNull();
  });

  it('E17 se il commento non si salva: niente «Grazie», il testo resta', async () => {
    let fail = true;
    const feedback: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.includes('/api/nudges/feedback')) {
          if (fail) return json({ error: 'non disponibile' }, 503);
          feedback.push(JSON.parse(String(init?.body)));
          return new Response(null, { status: 204 });
        }
        if (url.includes('/api/nudges')) return json({ nudges: [morning] });
        if (url.includes('/api/progress')) return json({ commitments: { today: null, recent: [] } });
        return json({ days: [], hasMore: false });
      })
    );
    const user = userEvent.setup();
    render(
      <I18nProvider>
        <DayCard />
      </I18nProvider>
    );
    await user.click(screen.getByRole('button', { name: 'Your day' }));
    const panel = await screen.findByRole('region', { name: 'Reminders' });
    await user.click(await within(panel).findByRole('button', { name: 'Later' }));
    await user.type(within(panel).getByLabelText(/Want to add a comment\?/), 'commento fittizio');
    await user.click(within(panel).getByRole('button', { name: 'Send comment' }));
    expect(await within(panel).findByRole('alert')).toHaveTextContent("The comment wasn't saved");
    expect(within(panel).queryByText('Thank you.')).toBeNull();
    expect(within(panel).getByLabelText(/Want to add a comment\?/)).toHaveValue('commento fittizio');
    fail = false;
    await user.click(within(panel).getByRole('button', { name: 'Send comment' }));
    expect(await within(panel).findByText('Thank you.')).toBeInTheDocument();
    expect(feedback).toEqual([{ kind: 'morning', choice: 'later', comment: 'commento fittizio' }]);
  });
});
