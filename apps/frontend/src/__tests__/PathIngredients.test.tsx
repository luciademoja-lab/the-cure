import '@testing-library/jest-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../lib/api', () => ({ apiGet: api.get, apiPost: api.post }));
// Il Percorso legge l'email della persona per la conferma del promemoria della sera (E18).
const authUser = vi.hoisted(() => ({ id: 'test-user', email: 'prova@example.test' }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: authUser }) }));

import { splitElayra } from '../components/molecules/ElayraBubbles';
import { MilestoneAsk } from '../components/molecules/PathInChat';
import { GamingPage } from '../pages/GamingPage';

const KEYS = ['pace', 'salute', 'relazioni', 'liberta', 'obiettivi', 'conoscenza', 'realizzazione'];
const path = (over: Record<string, unknown> = {}) => ({
  ingredients: KEYS.map((key) => ({
    key,
    name: key === 'obiettivi' ? 'Worthy goals and ideals' : key === 'conoscenza' ? 'Self-knowledge' : key,
    question: `Question ${key}`,
    done: key === 'pace',
    milestones: key === 'pace' ? [{ text: 'I forgave my sister', at: '2026-12-01T10:00:00Z' }] : [],
  })),
  done: 1,
  forge: { open: false, must: ['obiettivi', 'conoscenza'], more: 0 },
  commitments: { today: { id: 'c1', text: 'Call my mother', day: '2026-12-06', status: 'open' }, recent: [], kept: 2 },
  practiceDays: 3,
  ...over,
});

const wrap = (ui: React.ReactNode) =>
  render(
    <MemoryRouter>
      <I18nProvider>{ui}</I18nProvider>
    </MemoryRouter>
  );

beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
  window.localStorage.clear();
});

describe('il Percorso nelle parole di Elayra', () => {
  it('traguardo, impegno e strumento diventano carte e pulsanti; esito ed esoterico non si vedono', () => {
    const [part] = splitElayra(
      'Che bello!\n[[traguardo:relazioni|Ho chiarito con mia sorella]]\n[[impegno:Scrivere dieci righe]]\n[[gioco:specchio|Pensa solo a sé]]\n[[esito:fatto]]\n[[esoterico]]'
    );
    expect(part.text).toBe('Che bello!');
    expect(part.milestone).toEqual({ ingredient: 'relazioni', text: 'Ho chiarito con mia sorella' });
    expect(part.commitment).toBe('Scrivere dieci righe');
    expect(part.games).toEqual([{ key: 'specchio', text: 'Pensa solo a sé' }]);
  });
});

describe('la carta del traguardo', () => {
  it('la persona decide: segnato, e se è un ingrediente nuovo lo dice', async () => {
    api.get.mockResolvedValue(path());
    api.post.mockResolvedValue({ newIngredient: true });
    wrap(<MilestoneAsk ingredient="relazioni" text="Ho chiarito con mia sorella" />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Mark it in my Path' }));
    expect(api.post).toHaveBeenCalledWith('/api/milestones', { ingredient: 'relazioni', text: 'Ho chiarito con mia sorella' });
    expect(await screen.findByText('Marked. You won an ingredient: Loving relationships.')).toBeInTheDocument();
  });

  it('un traguardo già segnato non chiede di nuovo; "non ancora" resta tale', async () => {
    api.get.mockResolvedValue(path());
    const { unmount } = wrap(<MilestoneAsk ingredient="pace" text="I forgave my sister" />);
    expect(await screen.findByText('Marked in your Path.')).toBeInTheDocument();
    unmount();
    wrap(<MilestoneAsk ingredient="salute" text="I walk every morning" />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Not yet' }));
    expect(screen.getByText(/Not marked/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });
});

describe('la pagina del Percorso', () => {
  it('mostra i sette ingredienti, l’impegno di oggi e cosa manca alla Forgia', async () => {
    api.get.mockResolvedValue(path());
    api.post.mockResolvedValue(undefined);
    wrap(<GamingPage />);
    const ring = await screen.findByRole('region', { name: 'Seven ingredients, 1 won' });
    expect(within(ring).getAllByRole('button')).toHaveLength(7);
    expect(screen.getByText('Call my mother')).toBeInTheDocument();
    expect(screen.getByText('Days of practice this week: 3 of 7')).toBeInTheDocument();
    expect(screen.getByText('It opens with three ingredients won in real life:')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(within(ring).getByRole('button', { name: 'pace, won' }));
    expect(screen.getByText('Question pace')).toBeInTheDocument();
    expect(screen.getByText('I forgave my sister')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(api.post).toHaveBeenCalledWith('/api/commitments/c1', { status: 'done' });
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });
});
