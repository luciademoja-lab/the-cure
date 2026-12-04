import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TarotModal } from '../components/tarot/TarotModal';
import { I18nProvider } from '../i18n/I18nProvider';
import { fakeSupabase } from '../test/setup';

const sse = (blocks: string[]) =>
  new Response(new ReadableStream({ start(c) { blocks.forEach((b) => c.enqueue(new TextEncoder().encode(b))); c.close(); } }), {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });

describe('la lettura dei tarocchi dopo la stella', () => {
  beforeEach(() => fakeSupabase.signInAs());
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mentre la stella brilla la lettura si prepara già, nascosta; poi le carte si girano', async () => {
    const cards = [{ id: 0, reversed: false, position: 'past', name: { it: 'Il Matto', en: 'The Fool' } }];
    const fetchMock = vi.fn(async () => sse([`event: cards\ndata: ${JSON.stringify({ cards })}\n\n`]));
    vi.stubGlobal('fetch', fetchMock);
    const ui = (waiting: boolean) => (
      <I18nProvider>
        <TarotModal day="2026-12-04" fromStar waiting={waiting} onClose={() => undefined} />
      </I18nProvider>
    );
    const { rerender } = render(ui(true));
    // La richiesta parte subito, ma la lettura non si vede.
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();

    rerender(ui(false));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // Non riparte una seconda richiesta quando la stella si spegne.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
