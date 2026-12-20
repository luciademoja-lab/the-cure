import { describe, expect, it } from 'vitest';
import { localTime, REMINDER_UTC } from '../pages/ProfilePage';

describe('E18 promemoria: orari veri', () => {
  it('gli orari sono quelli del server (7:30 e 19:30 UTC), mostrati nell’ora locale', () => {
    expect(REMINDER_UTC).toEqual({ morning: { h: 7, m: 30 }, checkin: { h: 19, m: 30 } });
    const d = new Date(Date.UTC(2026, 11, 19, 7, 30));
    expect(localTime(REMINDER_UTC.morning, new Date(Date.UTC(2026, 11, 19, 0, 0)))).toBe(d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  });
});

import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';

const post = vi.hoisted(() => vi.fn());
vi.mock('../lib/api', async (orig) => ({ ...(await orig<typeof import('../lib/api')>()), apiPost: post }));
const fakeUser = vi.hoisted(() => ({ id: 'test-user', email: 'prova@example.test' }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: fakeUser, logout: async () => undefined }) }));
const account = vi.hoisted(() => ({ nickname: 'Prova', morningReminder: false, checkinReminder: false, plan: 'free', plans: [] as unknown[], usage: { used: 0, limit: 300 }, subscription: null }));
vi.mock('../contexts/AccountContext', async (orig) => ({
  ...(await orig<typeof import('../contexts/AccountContext')>()),
  useAccount: () => ({ account, refresh: async () => undefined }),
}));
vi.mock('../components/molecules/TwoFactorSection', () => ({ TwoFactorSection: () => null }));

import { I18nProvider } from '../i18n/I18nProvider';
import { ProfilePage } from '../pages/ProfilePage';

describe('E18 promemoria solo dopo un sì esplicito', () => {
  it('spuntare non salva niente: prima la conferma con email e orario', async () => {
    post.mockReset();
    post.mockResolvedValue({});
    render(
      <MemoryRouter>
        <I18nProvider>
          <ProfilePage />
        </I18nProvider>
      </MemoryRouter>
    );
    const user = userEvent.setup();
    await user.click(screen.getByLabelText("Send me the day's question by email every morning"));
    expect(post).not.toHaveBeenCalledWith('/api/profile', { morningReminder: true });
    expect(screen.getByText(/I'll write to prova@example.test around .* Nothing is sent until you confirm/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Not now' }));
    expect(post).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText("Send me the day's question by email every morning"));
    await user.click(screen.getByRole('button', { name: 'Yes, turn it on' }));
    expect(post).toHaveBeenCalledWith('/api/profile', { morningReminder: true });
  });
});

describe('E18 togliere la spunta prima del sì', () => {
  it('nel Profilo chiude la conferma senza scrivere; da acceso si spegne normalmente', async () => {
    post.mockReset();
    post.mockResolvedValue({});
    const { unmount } = render(
      <MemoryRouter>
        <I18nProvider>
          <ProfilePage />
        </I18nProvider>
      </MemoryRouter>
    );
    const user = userEvent.setup();
    const box = screen.getByLabelText("Send me the day's question by email every morning");
    await user.click(box);
    expect(screen.getByText(/Nothing is sent until you confirm/)).toBeInTheDocument();
    await user.click(box);
    expect(screen.queryByText(/Nothing is sent until you confirm/)).toBeNull();
    expect(box).not.toBeChecked();
    expect(post).not.toHaveBeenCalled();
    unmount();
    account.morningReminder = true;
    render(
      <MemoryRouter>
        <I18nProvider>
          <ProfilePage />
        </I18nProvider>
      </MemoryRouter>
    );
    await user.click(screen.getByLabelText("Send me the day's question by email every morning"));
    expect(post).toHaveBeenCalledWith('/api/profile', { morningReminder: false });
    account.morningReminder = false;
  });
});
