import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LevelGate } from '../components/auth/LevelGate';
import { I18nProvider } from '../i18n/I18nProvider';
import * as discovery from '../lib/discovery';

const levels = { level: 1, locked: [{ page: 'tarot' as const, rule: 'esoteric' as const }, { page: 'collective' as const, rule: 'collective' as const }, { page: 'forge' as const, rule: 'forge' as const }], lore: false };
const gate = (page: 'tarot' | 'collective' | 'forge') =>
  render(
    <MemoryRouter>
      <I18nProvider>
        <LevelGate page={page}>
          <p>dentro</p>
        </LevelGate>
      </I18nProvider>
    </MemoryRouter>
  );

describe('E14 perché una stanza è chiusa e cosa serve', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Collettivo e Forgia dicono quanti ingredienti ha già e quanti ne servono', () => {
    vi.spyOn(discovery, 'useLevels').mockReturnValue(levels);
    const { unmount } = gate('collective');
    expect(screen.getByText("So far you've won 1 of 2.")).toBeInTheDocument();
    unmount();
    gate('forge');
    expect(screen.getByText("So far you've won 1 of 3.")).toBeInTheDocument();
  });

  it('le stanze esoteriche non hanno un conteggio da mostrare', () => {
    vi.spyOn(discovery, 'useLevels').mockReturnValue(levels);
    gate('tarot');
    expect(screen.queryByText(/So far you've won/)).toBeNull();
  });

  it('il conteggio non cambia niente: la stanza resta chiusa', () => {
    vi.spyOn(discovery, 'useLevels').mockReturnValue(levels);
    gate('forge');
    expect(screen.queryByText('dentro')).toBeNull();
  });
});
