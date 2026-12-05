import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LevelGate } from '../components/auth/LevelGate';
import { I18nProvider } from '../i18n/I18nProvider';
import * as discovery from '../lib/discovery';
import { lockedLevel } from '../lib/discovery';

const levels = { level: 1, locked: [{ page: 'tarot' as const, level: 6 }, { page: 'collective' as const, level: 4 }], loreLevel: 2 };

describe('stanze chiuse dal livello del Percorso', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('dice a che livello si apre la stanza e porta da Elayra', () => {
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
    expect(screen.getByRole('heading', { name: 'This room opens at level 6, The Flame' })).toBeInTheDocument();
    expect(screen.queryByText('Le carte')).toBeNull();
    expect(screen.getByRole('link', { name: 'Talk with Elayra' })).toHaveAttribute('href', '/journal');
  });

  it('una stanza aperta si vede com’è', () => {
    vi.spyOn(discovery, 'useLevels').mockReturnValue({ ...levels, level: 6, locked: [] });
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

  it('Lore si apre dal secondo livello', () => {
    expect(lockedLevel(levels, 'lore')).toBe(2);
    expect(lockedLevel({ ...levels, level: 2 }, 'lore')).toBeNull();
    expect(lockedLevel(levels, 'collective')).toBe(4);
    expect(lockedLevel(levels, 'diary')).toBeNull();
    expect(lockedLevel(null, 'tarot')).toBeNull();
  });
});
