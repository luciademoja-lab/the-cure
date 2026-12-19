import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn();
vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), apiGet: (...a: unknown[]) => apiGet(...a) }));
const testUser = { id: 'test-user' };
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: testUser }) }));
const entries = { list: [] as unknown[] };
vi.mock('../hooks/useJournalEntries', () => ({ useJournalEntries: () => ({ entries: entries.list, isLoading: false, error: null }) }));
vi.mock('../components/book/BookReader', () => ({ BookReader: () => null, loadBookReads: async () => [] }));

import { I18nProvider } from '../i18n/I18nProvider';
import { DiaryPage } from '../pages/DiaryPage';

import { MemoryRouter as Router } from 'react-router-dom';
const renderDiary = () =>
  render(
    <Router>
      <I18nProvider>
        <DiaryPage />
      </I18nProvider>
    </Router>
  );

describe('E11 anteprima del Diario dopo la prima sessione', () => {
  beforeEach(() => {
    apiGet.mockReset();
  });

  it('dice che oggi c’è una conversazione non ancora salvata, senza anticiparne il contenuto', async () => {
    apiGet.mockResolvedValue({ messages: [
      { role: 'user', content: 'testo fittizio segreto' },
      { role: 'assistant', content: 'risposta fittizia' },
      { role: 'user', content: 'altro testo fittizio' },
    ] });
    renderDiary();
    expect(await screen.findByText("You've written 2 messages to Elayra today.")).toBeInTheDocument();
    expect(screen.getByText('Today · not saved yet')).toBeInTheDocument();
    expect(screen.getByText(/Until then, it isn't saved here/)).toBeInTheDocument();
    expect(screen.queryByText('testo fittizio segreto')).toBeNull();
    expect(screen.queryByText('risposta fittizia')).toBeNull();
    // Non è una pagina: niente numerazione del quaderno.
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('senza messaggi di oggi nessuna anteprima', async () => {
    apiGet.mockResolvedValue({ messages: [] });
    renderDiary();
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    expect(screen.queryByText(/not saved yet/)).toBeNull();
  });

  it('se la chat di oggi non si legge, nessuna anteprima e nessun errore', async () => {
    const failed = Promise.reject(new Error('rete'));
    failed.catch(() => undefined);
    apiGet.mockReturnValue(failed);
    renderDiary();
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    expect(screen.queryByText(/not saved yet/)).toBeNull();
  });
});

const page = (day: string, words: string) => ({ id: day, day, userWords: [words], content: 'fittizio', mood: 5, energy: 'moderate', lightPointsEarned: 0, timestamp: `${day}T20:00:00Z` });

describe('E12 aprire il Diario a una data', () => {
  beforeEach(() => {
    apiGet.mockReset();
    apiGet.mockResolvedValue({ messages: [] });
    entries.list = [page('2026-12-01', 'primo giorno fittizio'), page('2026-12-05', 'quinto giorno fittizio'), page('2026-12-10', 'decimo giorno fittizio')];
  });

  it('una data che esiste apre quella pagina', async () => {
    renderDiary();
    const user = userEvent.setup();
    expect(await screen.findByText('decimo giorno fittizio')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Go to a day'), { target: { value: '2026-12-01' } });
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(await screen.findByText('primo giorno fittizio')).toBeInTheDocument();
    expect(screen.getByText('1 / 3')).toBeInTheDocument();
  });

  it('una data senza pagina: lo spiega e offre le pagine vere più vicine, senza inventare', async () => {
    renderDiary();
    const user = userEvent.setup();
    await screen.findByText('decimo giorno fittizio');
    fireEvent.change(screen.getByLabelText('Go to a day'), { target: { value: '2026-12-03' } });
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('status')).toHaveTextContent(/There's no page for 3 December 2026/);
    expect(screen.getByText('3 / 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Closest page after: .*5 December 2026/ }));
    expect(await screen.findByText('quinto giorno fittizio')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('E19 nel Diario si distingue la lettura di Elayra', () => {
  it('sotto «Cosa è emerso» dice che è una lettura e dove correggerla', async () => {
    apiGet.mockReset();
    apiGet.mockResolvedValue({ messages: [] });
    entries.list = [page('2026-12-10', 'parole fittizie')];
    const { MemoryRouter } = await import('react-router-dom');
    render(
      <MemoryRouter>
        <I18nProvider>
          <DiaryPage />
        </I18nProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText(/This is Elayra's reading, not a fact/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'What Elayra knows about you' })).toHaveAttribute('href', '/profile');
  });
});
