import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LevelGate } from '../components/auth/LevelGate';
import { I18nProvider } from '../i18n/I18nProvider';
import * as discovery from '../lib/discovery';
import { lockedLevel } from '../lib/discovery';

const levels = { level: 1, locked: [{ page: 'tarot' as const, rule: 'esoteric' as const }, { page: 'collective' as const, rule: 'collective' as const }, { page: 'forge' as const, rule: 'forge' as const }], lore: false };

describe('stanze chiuse finché il Percorso non le apre', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('dice cosa apre la stanza e porta da Elayra', () => {
    vi.spyOn(discovery, 'useLevels').mockReturnValue(levels);
    render(
      <MemoryRouter>
        <I18nProvider>
          <LevelGate page="tarot">
            <p>Le carte</p>
          </LevelGate>
        </I18nProvider>
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: 'Elayra opens this room for you' })).toBeInTheDocument();
    expect(screen.queryByText('Le carte')).toBeNull();
    expect(screen.getByRole('link', { name: 'Talk with Elayra' })).toHaveAttribute('href', '/journal');
  });

  it('una stanza aperta si vede com’è', () => {
    vi.spyOn(discovery, 'useLevels').mockReturnValue({ ...levels, locked: [] });
    render(
      <MemoryRouter>
        <I18nProvider>
          <LevelGate page="tarot">
            <p>Le carte</p>
          </LevelGate>
        </I18nProvider>
      </MemoryRouter>
    );
    expect(screen.getByText('Le carte')).toBeInTheDocument();
  });

  it('il libro e i Tarocchi con il lato esoterico, Collettivo e Forgia con gli ingredienti', () => {
    expect(lockedLevel(levels, 'lore')).toBe('esoteric');
    expect(lockedLevel({ ...levels, lore: true }, 'lore')).toBeNull();
    expect(lockedLevel(levels, 'collective')).toBe('collective');
    expect(lockedLevel(levels, 'forge')).toBe('forge');
    expect(lockedLevel(levels, 'diary')).toBeNull();
    expect(lockedLevel(null, 'tarot')).toBeNull();
  });
});
