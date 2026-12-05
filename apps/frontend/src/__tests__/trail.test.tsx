import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Link, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { TrailWatcher } from '../components/TrailWatcher';
import { pageName, setTrailEnabled, takeTrail } from '../lib/trail';

describe('i passi nell\'app per Elayra', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  const app = () =>
    render(
      <MemoryRouter initialEntries={['/journal']}>
        <TrailWatcher />
        <Routes>
          <Route
            path="*"
            element={
              <>
                <Link to="/diario">Diario</Link>
                <button type="button" aria-label="Tarocchi">
                  ✦
                </button>
                <div className="fairy-input-row">
                  <textarea aria-label="scrivi" defaultValue="il mio segreto" />
                  <button type="button">Invia</button>
                </div>
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    );

  it('prende nota di pagine e pulsanti, mai di quello che si scrive; poi li consegna una volta sola', async () => {
    app();
    const user = userEvent.setup();
    await user.click(document.querySelector('[aria-label="Tarocchi"]')!);
    await user.click(document.querySelector('textarea')!);
    await user.click(document.querySelector('.fairy-input-row button')!);
    await user.click(document.querySelector('a')!);
    const trail = takeTrail()!;
    expect(trail.map((s) => `${s.kind}:${s.what}`)).toEqual(['page:Home con Elayra', 'tap:Tarocchi', 'tap:Diario', 'page:Diario']);
    expect(JSON.stringify(trail)).not.toContain('segreto');
    expect(takeTrail()).toBeUndefined();
  });

  it('si spegne dal profilo e allora non registra niente', async () => {
    setTrailEnabled(false);
    app();
    await userEvent.setup().click(document.querySelector('a')!);
    expect(takeTrail()).toBeUndefined();
  });

  it('dà alle stanze il nome che direbbe una persona', () => {
    expect(pageName('/journal', '?open=path')).toBe('Percorso');
    expect(pageName('/journal', '?light=1')).toBe('Daily Light');
    expect(pageName('/lore', '')).toBe('Lore (Specchio Quantico)');
  });
});
