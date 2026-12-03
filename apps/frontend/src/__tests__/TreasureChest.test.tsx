import '@testing-library/jest-dom';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TreasureChest } from '../components/fairy/TreasureChest';
import { I18nProvider } from '../i18n/I18nProvider';
import { loadDiscovery, resetDiscovery } from '../lib/discovery';
import { fakeSupabase } from '../test/setup';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

describe('il forziere di una stanza sbloccata', () => {
  beforeEach(() => fakeSupabase.signInAs());
  afterEach(() => {
    vi.unstubAllGlobals();
    resetDiscovery();
  });

  it('si apre, mostra la stanza e i punti luce, la "i" spiega i gift drop, Continua lo mette via', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/discovery') return json({ visible: ['journal', 'tarot'], rewards: [{ page: 'tarot', points: 15 }] });
      if (url === '/api/rewards/tarot/open') {
        expect(init?.method).toBe('POST');
        return json({ points: 15, lightPoints: 40 });
      }
      throw new Error(url);
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    render(
      <I18nProvider>
        <TreasureChest />
      </I18nProvider>
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => {
      await loadDiscovery();
    });
    expect(await screen.findByText("You've won a prize")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open the chest' }));
    expect(await screen.findByText('+15', { exact: false }, { timeout: 2000 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tarot' })).toBeInTheDocument();
    expect(screen.getByText('You now have 40 light points')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'What light points are for' }));
    expect(screen.getByText(/gift drops/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
