import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DayCard, todayNow } from '../components/fairy/DayCard';
import { snoozeNudge, type Nudge } from '../components/fairy/ChatNudges';
import { I18nProvider } from '../i18n/I18nProvider';
import { fakeSupabase } from '../test/setup';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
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
    expect(screen.getByText(/An intention for today\?/)).toBeInTheDocument();
    expect(screen.getByText('Still open')).toBeInTheDocument();
    expect(screen.getByText('Passo fittizio aperto')).toBeInTheDocument();
  });
});
