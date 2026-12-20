import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../lib/api', () => ({ apiGet: api.get, apiPost: api.post }));
// Il Percorso legge l'email della persona per la conferma del promemoria della sera (E18).
const authUser = vi.hoisted(() => ({ id: 'test-user', email: 'prova@example.test' }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: authUser }) }));

import { GamingPage } from '../pages/GamingPage';
vi.mock('../contexts/AccountContext', async (orig) => ({
  ...(await orig<typeof import('../contexts/AccountContext')>()),
  useAccount: () => ({ account: { checkinReminder: false }, refresh: async () => undefined }),
}));

const KEYS = ['pace', 'salute', 'relazioni', 'liberta', 'obiettivi', 'conoscenza', 'realizzazione'];
const path = (todayStatus: string) => ({
  ingredients: KEYS.map((key) => ({ key, name: key, question: `Q ${key}`, done: false, milestones: [] })),
  done: 0,
  forge: { open: false, must: ['obiettivi', 'conoscenza'], more: 1 },
  commitments: {
    today: { id: '11111111-1111-4111-8111-111111111111', text: 'Passo fittizio di oggi', day: '2026-12-19', status: todayStatus },
    recent: [{ id: '22222222-2222-4222-8222-222222222222', text: 'Passo fittizio di ieri', day: '2026-12-18', status: 'missed' }],
    kept: 0,
  },
  practiceDays: 1,
});

const wrap = () =>
  render(
    <MemoryRouter>
      <I18nProvider>
        <GamingPage />
      </I18nProvider>
    </MemoryRouter>
  );

describe('E15 il Percorso si riprende e si corregge', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    window.localStorage.clear();
  });

  it('un passo segnato fatto per sbaglio torna «da fare»', async () => {
    api.get.mockResolvedValueOnce(path('done')).mockResolvedValue(path('open'));
    api.post.mockResolvedValue(undefined);
    wrap();
    const user = userEvent.setup();
    expect(await screen.findByText("Done. That's how things change.")).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Correct' })[0]);
    expect(api.post).toHaveBeenCalledWith('/api/commitments/11111111-1111-4111-8111-111111111111', { status: 'open' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument());
  });

  it('anche un passo delle ultime settimane si corregge, e si capisce quale', async () => {
    api.get.mockResolvedValue(path('open'));
    api.post.mockResolvedValue(undefined);
    wrap();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Correct: Passo fittizio di ieri' }));
    expect(api.post).toHaveBeenCalledWith('/api/commitments/22222222-2222-4222-8222-222222222222', { status: 'open' });
  });

  it('E18 dal Percorso: l’email della sera parte solo dopo il sì', async () => {
    api.get.mockResolvedValue(path('open'));
    api.post.mockResolvedValue(undefined);
    wrap();
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText('Ask me tonight by email how it went'));
    expect(api.post).not.toHaveBeenCalled();
    expect(screen.getByText(/I'll write to prova@example.test/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yes, turn it on' }));
    expect(api.post).toHaveBeenCalledWith('/api/profile', { checkinReminder: true });
  });

  it('E18 dal Percorso: togliere la spunta prima del sì chiude la conferma senza scrivere', async () => {
    api.get.mockResolvedValue(path('open'));
    api.post.mockResolvedValue(undefined);
    wrap();
    const user = userEvent.setup();
    const box = await screen.findByLabelText('Ask me tonight by email how it went');
    await user.click(box);
    expect(screen.getByText(/Nothing is sent until you confirm/)).toBeInTheDocument();
    await user.click(box);
    expect(screen.queryByText(/Nothing is sent until you confirm/)).toBeNull();
    expect(api.post).not.toHaveBeenCalled();
  });
});
