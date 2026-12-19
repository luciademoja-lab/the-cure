import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../lib/api', () => ({ apiGet: api.get, apiPost: api.post }));

import { GamingPage } from '../pages/GamingPage';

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
});
