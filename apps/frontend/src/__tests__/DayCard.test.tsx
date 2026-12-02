import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DayCard } from '../components/fairy/DayCard';
import { I18nProvider } from '../i18n/I18nProvider';
import { fakeSupabase } from '../test/setup';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

describe('il tuo giorno, accanto alla fontana', () => {
  beforeEach(() => fakeSupabase.signInAs());
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mostra intenzione e chiusura e sfoglia anche i giorni più vecchi', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('before=2026-11-29')
        ? json({ days: [{ day: '2026-11-20', morning: 'pazienza', evening: null, tarot: null }], hasMore: false })
        : json({
            days: [
              { day: '2026-11-30', morning: 'coraggio', evening: 'andata bene', tarot: null },
              { day: '2026-11-29', morning: null, evening: 'stanca', tarot: null },
            ],
            hasMore: true,
          })
    );
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(
      <I18nProvider>
        <DayCard />
      </I18nProvider>
    );
    await user.click(screen.getByRole('button', { name: 'Your day' }));
    expect(await screen.findByText('coraggio')).toBeInTheDocument();
    expect(screen.getByText('andata bene')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(screen.getByText('stanca')).toBeInTheDocument();
    expect(screen.getByText('not written')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Previous day' }));
    expect(await screen.findByText('pazienza')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous day' })).toBeDisabled();
  });
});
