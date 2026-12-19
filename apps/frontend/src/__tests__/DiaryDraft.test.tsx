import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn();
vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), apiGet: (...a: unknown[]) => apiGet(...a) }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'test-user' } }) }));
vi.mock('../hooks/useJournalEntries', () => ({ useJournalEntries: () => ({ entries: [], isLoading: false, error: null }) }));
vi.mock('../components/book/BookReader', () => ({ BookReader: () => null, loadBookReads: async () => [] }));

import { I18nProvider } from '../i18n/I18nProvider';
import { DiaryPage } from '../pages/DiaryPage';

const renderDiary = () => render(<I18nProvider><DiaryPage /></I18nProvider>);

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
