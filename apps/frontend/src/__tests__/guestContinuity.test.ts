import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiGet = vi.fn();
const apiPost = vi.fn();
vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), apiGet: (...a: unknown[]) => apiGet(...a), apiPost: (...a: unknown[]) => apiPost(...a) }));

import { useFairyChat } from '../components/fairy/useFairyChat';
import { GUEST_STORE, readGuestTurns } from '../lib/guestTurns';

const G = { kind: 'home' as const, name: 'Prova', first: 'PRIMO', home: 'CASA', page: 'PAGINA', generic: 'GENERICO', guestBack: 'BENTORNATA' };
const fittizia = [
  { role: 'user', content: 'messaggio fittizio di prova' },
  { role: 'assistant', content: 'risposta fittizia' },
];

function routes(archive: unknown[] | Error) {
  apiGet.mockImplementation(async (url: string) => {
    if (url.startsWith('/api/chat/history')) return { messages: [] };
    if (url.startsWith('/api/chat/archive')) {
      if (archive instanceof Error) throw archive;
      return { messages: archive };
    }
    throw new Error(url);
  });
}

describe('E06 continuità della sessione ospite', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(GUEST_STORE, JSON.stringify(fittizia));
    apiGet.mockReset();
    apiPost.mockReset();
  });

  it('errore durante l’import: la chat ospite resta, nessun saluto salvato, si riprova dopo', async () => {
    routes([]);
    apiPost.mockRejectedValue(new Error('rete'));
    const { result } = renderHook(() => useFairyChat());
    await act(() => result.current.greet(G));
    expect(readGuestTurns()).toHaveLength(2);
    expect(apiPost.mock.calls.map((c) => c[0])).toEqual(['/api/chat/guest-import']);
    expect(result.current.bubble?.kind).toBe('greeting');
    // Al rientro l'import riesce, una volta sola.
    apiPost.mockReset();
    apiPost.mockResolvedValue({ imported: true });
    await act(() => result.current.greet(G));
    expect(apiPost).toHaveBeenCalledTimes(1);
    expect(readGuestTurns()).toHaveLength(0);
    // Dopo l'import l'account ha la sua storia: un nuovo ingresso non importa di nuovo.
    routes([{ role: 'user', content: 'messaggio fittizio di prova' }]);
    await act(() => result.current.greet(G));
    expect(apiPost).toHaveBeenCalledTimes(1);
  });

  it('account che ha già una storia: niente import, la chat ospite di questo browser si dimentica', async () => {
    routes([{ role: 'user', content: 'x' }]);
    const { result } = renderHook(() => useFairyChat());
    await act(() => result.current.greet(G));
    expect(apiPost).not.toHaveBeenCalledWith('/api/chat/guest-import', expect.anything());
    expect(readGuestTurns()).toHaveLength(0);
  });

  it('archivio non raggiungibile: non si importa e non si cancella niente', async () => {
    routes(new Error('rete'));
    const { result } = renderHook(() => useFairyChat());
    await act(() => result.current.greet(G));
    expect(apiPost).not.toHaveBeenCalled();
    expect(readGuestTurns()).toHaveLength(2);
  });
});
