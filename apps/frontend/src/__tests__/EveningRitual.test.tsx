import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EveningRitual } from '../components/molecules/EveningRitual';
import { I18nProvider } from '../i18n/I18nProvider';

const renderRitual = (onComplete = vi.fn()) => {
  render(
    <I18nProvider>
      <EveningRitual onComplete={onComplete} />
    </I18nProvider>
  );
  return onComplete;
};

describe('EveningRitual', () => {
  it('mostra titolo, sottotitolo e parole di quiete', () => {
    renderRitual();
    expect(screen.getByRole('heading', { name: 'Evening Reflection & Rest' })).toBeInTheDocument();
    expect(screen.getByText('Close your day with grace')).toBeInTheDocument();
    expect(screen.getByText(/You have done enough/)).toBeInTheDocument();
  });

  it('manda la riflessione scritta', async () => {
    const user = userEvent.setup();
    const onComplete = renderRitual();
    await user.type(screen.getByPlaceholderText('What opened your heart today?'), 'La passeggiata con i gatti');
    await user.click(screen.getByRole('button', { name: /Rest & Release/ }));
    expect(onComplete).toHaveBeenCalledWith('La passeggiata con i gatti');
  });
});
