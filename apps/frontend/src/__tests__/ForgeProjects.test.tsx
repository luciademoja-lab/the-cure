import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TheForge } from '../pages/TheForgePage';
import { I18nProvider } from '../i18n/I18nProvider';
import { AccountContext, Account } from '../contexts/AccountContext';
import { fakeSupabase } from '../test/setup';

const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });

const state = {
  areas: ['giochi', 'educazione'],
  skills: ['cucina', 'musica e audio', 'marketing e social'],
  maxProjects: 5,
  projects: [
    { id: 'p1', topic: 'Un gioco da tavolo', summary: 'Un gioco sulle emozioni.', areas: ['giochi'], project_type: 'altro', style: 'pratico', skills_offered: ['cucina'], skills_needed: ['marketing e social'], status: 'active' },
    { id: 'p2', topic: 'Un podcast', summary: 'Racconti sonori.', areas: ['educazione'], project_type: 'contenuti', style: 'pratico', skills_offered: [], skills_needed: ['musica e audio'], status: 'draft' },
  ],
  matches: [
    { id: 'm1', topic: 'x', reason: 'sa fare marketing e social, che serve al tuo progetto', my_project_id: 'p1', my_project_topic: 'Un gioco da tavolo', other_topic: null, my_status: 'pending', their_status: 'pending', is_open: false, other_nickname: null, other_summary: null },
  ],
};

describe('Forgia con più progetti', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fakeSupabase.signInAs();
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => (init?.method === 'PATCH' ? new Response(null, { status: 204 }) : json(state)));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mostra ogni progetto con le sue competenze e i suoi incontri, e conferma una bozza', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <I18nProvider>
          <AccountContext.Provider value={{ account: { plan: 'free', plans: [] } as unknown as Account, refresh: async () => {} }}>
            <TheForge />
          </AccountContext.Provider>
        </I18nProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText('Un gioco da tavolo')).toBeInTheDocument();
    expect(screen.getByText(/Why I'm introducing you: sa fare marketing/)).toBeInTheDocument();
    expect(screen.getByDisplayValue('Un podcast')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Enter the Forge' }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([u, i]) => u === '/api/forge/projects/p2' && i?.method === 'PATCH')).toBe(true));
    const call = fetchMock.mock.calls.find(([u, i]) => u === '/api/forge/projects/p2' && i?.method === 'PATCH')!;
    expect(JSON.parse(call[1].body)).toMatchObject({ action: 'accept', topic: 'Un podcast', skillsNeeded: ['musica e audio'] });
  });
});
