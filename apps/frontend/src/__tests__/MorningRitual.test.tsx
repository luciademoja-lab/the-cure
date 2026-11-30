import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MorningRitual } from '../components/molecules/MorningRitual';
import { I18nProvider } from '../i18n/I18nProvider';

const renderRitual = (onComplete = vi.fn()) => {
  render(
    <I18nProvider>
      <MorningRitual onComplete={onComplete} />
    </I18nProvider>
  );
  return onComplete;
};

describe('MorningRitual', () => {
  it('mostra titolo, domanda del giorno e suggerimento per la voce', () => {
    renderRitual();
    expect(screen.getByRole('heading', { name: 'Morning Light Activation' })).toBeInTheDocument();
    expect(screen.getByText('Begin your day with intention')).toBeInTheDocument();
    expect(screen.getByText('What do I choose to feel today?')).toBeInTheDocument();
    expect(screen.getByText(/share your voice/i)).toBeInTheDocument();
  });

  it('manda l’intenzione scritta', async () => {
    const user = userEvent.setup();
    const onComplete = renderRitual();
    await user.type(screen.getByPlaceholderText('Speak or type your intention...'), 'Voglio essere gentile');
    await user.click(screen.getByRole('button', { name: /Activate My Day/ }));
    expect(onComplete).toHaveBeenCalledWith('Voglio essere gentile');
  });
});
