import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../contexts/AuthContext';
import { I18nProvider } from '../i18n/I18nProvider';
import { LandingPage } from '../pages/LandingPage';
import { GUEST_STORE } from '../lib/guestTurns';

const renderHome = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/register" element={<p>Pagina di registrazione</p>} />
          </Routes>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );

describe('E02 «Inizia» porta alla chat da ospite', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('è un pulsante, non un link alla registrazione', async () => {
    renderHome();
    const start = await screen.findByRole('button', { name: 'Get started' });
    expect(start).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Get started' })).toBeNull();
  });

  it('senza conferma dei 18 anni mette a fuoco la conferma, poi il campo (anche da tastiera)', async () => {
    renderHome();
    const user = userEvent.setup();
    const start = await screen.findByRole('button', { name: 'Get started' });
    start.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('checkbox')).toHaveFocus();
    expect(screen.queryByText('Pagina di registrazione')).toBeNull();
    await user.click(screen.getByRole('checkbox'));
    await user.click(start);
    await waitFor(() => expect(screen.getByRole('textbox', { name: /Write to Elayra|Scrivi a Elayra/ })).toHaveFocus());
  });

  it('a messaggi finiti mette a fuoco l’invito a creare lo spazio, senza cambiare pagina', async () => {
    window.localStorage.setItem(`${GUEST_STORE}-closed`, '1');
    renderHome();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Get started' }));
    expect(screen.getByRole('link', { name: 'Create your space' })).toHaveFocus();
    expect(screen.queryByText('Pagina di registrazione')).toBeNull();
  });
});
