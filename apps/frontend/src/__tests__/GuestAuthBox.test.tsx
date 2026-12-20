import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../contexts/AuthContext';
import { I18nProvider } from '../i18n/I18nProvider';
import { LandingPage } from '../pages/LandingPage';
import { GUEST_STORE } from '../lib/guestTurns';

describe('E04 accesso nella stessa scena', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(GUEST_STORE, JSON.stringify([
      { role: 'user', content: 'conversazione fittizia' },
      { role: 'assistant', content: 'risposta fittizia' },
    ]));
    window.localStorage.setItem(`${GUEST_STORE}-closed`, '1');
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList
    );
  });

  it('al limite, sotto la chat: crea account o accedi, senza cambiare pagina', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <I18nProvider>
          <AuthProvider>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/register" element={<p>Pagina di registrazione</p>} />
              <Route path="/login" element={<p>Pagina di accesso</p>} />
            </Routes>
          </AuthProvider>
        </I18nProvider>
      </MemoryRouter>
    );
    const user = userEvent.setup();
    // La conversazione resta leggibile sopra il riquadro.
    expect(await screen.findByText('risposta fittizia')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Log in or create your account' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Create your space' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByLabelText(/password/i).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('tab', { name: 'I already have an account' }));
    expect(screen.getByRole('tab', { name: 'I already have an account' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument();
    expect(screen.queryByText('Pagina di registrazione')).toBeNull();
    expect(screen.queryByText('Pagina di accesso')).toBeNull();
    // Nessun campo di accesso dentro la chat: il campo della chat non c'è più.
    expect(screen.queryByLabelText('Write to Elayra')).toBeNull();
  });

  it('E05 la lucina dice la frase; il modulo resta usabile senza animazioni', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <I18nProvider>
          <AuthProvider>
            <Routes>
              <Route path="/" element={<LandingPage />} />
            </Routes>
          </AuthProvider>
        </I18nProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText('To keep talking with me, tell me who you are.')).toBeInTheDocument();
    const box = screen.getByRole('region', { name: 'Log in or create your account' });
    // La lucina è solo decorazione: nascosta ai lettori di schermo, i campi restano raggiungibili.
    expect(box.querySelector('.guest-auth-firefly')).toHaveAttribute('aria-hidden', 'true');
    const tab = screen.getByRole('tab', { name: 'Create your space' });
    tab.focus();
    expect(tab).toHaveFocus();
    expect(document.querySelector('.guest-voice .guest-firefly.is-leaving')).not.toBeNull();
  });
});
