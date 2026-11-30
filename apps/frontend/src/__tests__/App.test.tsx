import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import App from '../App';
import { I18nProvider } from '../i18n/I18nProvider';

// Come in main.tsx: le traduzioni avvolgono tutta l'app.
const renderApp = () =>
  render(
    <I18nProvider>
      <App />
    </I18nProvider>
  );

describe('App', () => {
  it('mostra la barra in alto e la home', () => {
    renderApp();
    expect(screen.getByRole('navigation', { name: 'The Cure' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'The Cure' })).toHaveAttribute('href', '/');
  });

  it('chi non è entrato vede accedi e registrati, e nessuna voce del menu interno', () => {
    renderApp();
    expect(screen.getAllByRole('link', { name: 'Sign in' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Journal' })).toBeNull();
  });
});
