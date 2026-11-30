import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AdminPage } from '../pages/AdminPage';
import { AccountContext, Account } from '../contexts/AccountContext';
import { fakeSupabase } from '../test/setup';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

const stats = {
  generated_at: new Date().toISOString(),
  days: 30,
  totals: { users: 9, confirmed: 9, onboarded: 7, online_now: 2, active_today: 3, active_7d: 5, active_30d: 7, messages_total: 101, diary_pages: 12, tarot_readings: 4, rituals: 6, paid_subscriptions: 0, ai_cost_usd_window: 0.05, with_2fa: 6 },
  by_provider: { google: 5, email: 4 },
  by_plan: { free: 7, h24: 1 },
  training_consent: { yes: 1, no: 0, not_asked: 8 },
  daily: [{ day: '2026-11-29', signups: 1, active: 3, logins: 2, peak_online: 2, messages: 20, diary: 1, tarot: 0, rituals: 1, page_views: 30, ai_cost_usd: 0.01 }],
  peak_online_ever: 3,
  pages_unlocked: { journal: 7, diary: 6 },
  pages_unlocked_count: { '4': 2, '9': 4 },
  top_paths: [{ path: '/journal', views: 10, people: 3 }],
  hours: [{ hour: 20, messages: 5 }],
  retention: { active_1_day: 2, active_2_6_days: 5, active_7_plus_days: 0 },
  feedback: { by_status: {}, by_category: {} },
  people: [{ id: '11111111-1111-4111-8111-111111111111', email: 'carla@example.com', status: 'active', is_admin: false, paid: null, grants: [], nickname: 'Carla', provider: 'google', plan: 'free', signed_up: '2026-11-22T10:00:00Z', onboarded: true, confirmed: true, last_seen: null, active_days: 3, messages: 20, diary_pages: 2, pages: ['journal', 'diary'], training_consent: null }],
};

const account = (isAdmin: boolean) => ({ nickname: 'Lucia', onboarded: true, isAdmin } as unknown as Account);

const renderAdmin = (isAdmin: boolean) =>
  render(
    <AccountContext.Provider value={{ account: account(isAdmin), refresh: async () => {} }}>
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/journal" element={<p>diario</p>} />
        </Routes>
      </MemoryRouter>
    </AccountContext.Provider>
  );

describe('Backoffice', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fakeSupabase.signInAs();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('chi non è amministratrice viene rimandata al diario', () => {
    renderAdmin(false);
    expect(screen.getByText('diario')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('mostra statistiche, pagine sbloccate e persone; la bacheca permette di cambiare stato', async () => {
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
      if (url.startsWith('/api/admin/stats')) return json(stats);
      if (url === '/api/admin/feedback') return json({ feedback: [{ id: 'f1', category: 'problema', area: 'Diario', summary: 'Non trova le pagine di ieri.', severity: 2, status: 'nuovo', admin_note: null, created_at: '2026-11-29T20:00:00Z' }] });
      if (init.method === 'PATCH') return new Response(null, { status: 204 });
      return json({});
    });
    const user = userEvent.setup();
    renderAdmin(true);
    expect(await screen.findByText('Online adesso')).toBeInTheDocument();
    expect(screen.getByText('Carla')).toBeInTheDocument();
    expect(screen.getByText('Pagine sbloccate')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Bacheca feedback' }));
    expect(await screen.findByText('Non trova le pagine di ieri.')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Stato'), 'in_lavoro');
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(patch?.[0]).toBe('/api/admin/feedback/f1');
    expect(JSON.parse(patch?.[1].body)).toEqual({ status: 'in_lavoro' });
  });

  it('da “Gestisci” regala un piano e cancella solo dopo aver scritto il nome', async () => {
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
      if (url.startsWith('/api/admin/stats')) return json(stats);
      if (init.method === 'POST') return new Response(JSON.stringify({ id: 'g1' }), { status: 201 });
      if (init.method === 'DELETE') return new Response(null, { status: 204 });
      return json({});
    });
    const user = userEvent.setup();
    renderAdmin(true);
    await user.click(await screen.findByRole('button', { name: 'Gestisci' }));
    await user.click(screen.getByRole('button', { name: 'Per sempre' }));
    await user.click(screen.getByRole('button', { name: /Regala H24 per sempre/ }));
    const grant = fetchMock.mock.calls.find(([u, init]) => u.includes('/grants') && init?.method === 'POST');
    expect(JSON.parse(grant?.[1].body)).toMatchObject({ plan: 'h24', endsAt: 'forever' });

    const del = screen.getByRole('button', { name: 'Cancella tutto' });
    expect(del).toBeDisabled();
    await user.type(screen.getByLabelText(/Per confermare scrivi/), 'Carla');
    expect(del).toBeEnabled();
    await user.click(del);
    expect(fetchMock.mock.calls.some(([u, init]) => u === '/api/admin/users/11111111-1111-4111-8111-111111111111' && init?.method === 'DELETE')).toBe(true);
  });
});
