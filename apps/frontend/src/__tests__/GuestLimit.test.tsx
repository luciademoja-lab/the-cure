import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';
import { AuthProvider } from '../contexts/AuthContext';
import { GuestHome } from '../components/guest/GuestHome';
import { GUEST_STORE } from '../lib/guestTurns';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const renderGuest = () =>
  render(
    <MemoryRouter>
      <I18nProvider>
        <AuthProvider>
          <GuestHome />
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );

describe('E03 limite ospite confermato dal server', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(`${GUEST_STORE}-adult`, '1');
    // Senza movimento ridotto: la risposta si scrive una lettera alla volta.
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('aspetta la fine dell’ultima risposta, poi mostra l’invito; nessun invio dopo il limite', async () => {
    const reply = 'Ultima cosa per oggi';
    const fetchMock = vi.fn(async () => json({ content: reply, left: 0 }));
    vi.stubGlobal('fetch', fetchMock);
    renderGuest();
    const user = userEvent.setup();
    const field = await screen.findByLabelText('Write to Elayra');
    await waitFor(() => expect(field).not.toBeDisabled(), { timeout: 15000 });
    await user.type(field, 'ciao{Enter}');
    // Risposta arrivata, ma ancora in scrittura: campo bloccato, invito non ancora visibile.
    await waitFor(() => expect(screen.getByLabelText('Write to Elayra')).toBeDisabled());
    expect(screen.queryByText(/To keep talking with me, create your space/)).toBeNull();
    // A risposta completa: si legge tutta e arriva l'invito.
    expect(await screen.findByText(/To keep talking with me, create your space/, {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByText(reply)).toBeInTheDocument();
    expect(screen.getByText('ciao')).toBeInTheDocument();
    expect(window.localStorage.getItem(`${GUEST_STORE}-closed`)).toBe('1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  }, 30000);
});
