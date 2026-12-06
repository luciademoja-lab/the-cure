import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { ThemeToggle } from '../components/atoms/ThemeToggle';
import { I18nProvider } from '../i18n/I18nProvider';
import { applyTheme, readTheme } from '../lib/theme';

describe('ambra o crema', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.className = '';
  });

  it('di base è ambra; si passa a crema e la scelta resta, per tutto il sito', async () => {
    expect(readTheme()).toBe('ambra');
    applyTheme(readTheme());
    expect(document.documentElement).toHaveClass('theme-ambra');
    render(
      <I18nProvider>
        <ThemeToggle />
      </I18nProvider>
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Switch to cream' }));
    expect(document.documentElement).toHaveClass('theme-crema');
    expect(document.documentElement).not.toHaveClass('theme-ambra');
    expect(readTheme()).toBe('crema');
    expect(screen.getByRole('button', { name: 'Switch to amber' })).toBeInTheDocument();
  });
});
