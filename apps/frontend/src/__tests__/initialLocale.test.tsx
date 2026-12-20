import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { CHOSEN_KEY, I18nProvider, initialLocale, useTranslation } from '../i18n/I18nProvider';

function setLanguages(langs: string[]) {
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(langs);
  vi.spyOn(window.navigator, 'language', 'get').mockReturnValue(langs[0] ?? '');
}

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

function Probe() {
  const { locale, setLocale } = useTranslation();
  return (
    <>
      <span data-testid="loc">{locale}</span>
      <button onClick={() => setLocale('en')}>en</button>
    </>
  );
}

describe('E01 lingua iniziale', () => {
  it('browser it-IT senza scelta: italiano', () => {
    setLanguages(['it-IT', 'en-US']);
    expect(initialLocale()).toBe('it');
  });

  it('browser en-GB senza scelta: inglese', () => {
    setLanguages(['en-GB']);
    expect(initialLocale()).toBe('en');
  });

  it('prima lingua supportata nella lista del browser', () => {
    setLanguages(['de-DE', 'en-GB', 'it-IT']);
    expect(initialLocale()).toBe('en');
  });

  it('nessuna lingua supportata: fallback dichiarato italiano', () => {
    setLanguages(['ja-JP']);
    expect(initialLocale()).toBe('it');
  });

  it('la scelta esplicita vince sul browser e resta dopo il refresh', () => {
    setLanguages(['it-IT']);
    const first = render(<I18nProvider><Probe /></I18nProvider>);
    expect(screen.getByTestId('loc').textContent).toBe('it');
    act(() => screen.getByText('en').click());
    expect(window.localStorage.getItem(CHOSEN_KEY)).toBe('en');
    first.unmount();
    render(<I18nProvider><Probe /></I18nProvider>);
    expect(screen.getByTestId('loc').textContent).toBe('en');
  });

  it('la vecchia chiave salvata da sola non conta come scelta', () => {
    setLanguages(['it-IT']);
    window.localStorage.setItem('locale', 'en');
    expect(initialLocale()).toBe('it');
  });
});
