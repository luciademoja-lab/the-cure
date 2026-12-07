import '@testing-library/jest-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';

const api = vi.hoisted(() => ({ post: vi.fn(), stream: vi.fn() }));
vi.mock('../lib/api', () => ({
  apiPost: api.post,
  streamChat: api.stream,
  ApiError: class ApiError extends Error {},
}));

import { splitElayra } from '../components/molecules/ElayraBubbles';
import { TodayChat } from '../components/molecules/TodayChat';

const reply = (text: string) =>
  api.stream.mockImplementationOnce(async (_c: string, opts: { onDelta: (t: string) => void }) => {
    opts.onDelta(text);
    return text;
  });

const wrap = (ui: React.ReactNode) =>
  render(
    <MemoryRouter>
      <I18nProvider>{ui}</I18nProvider>
    </MemoryRouter>
  );

beforeEach(() => {
  api.post.mockReset();
  api.stream.mockReset();
  window.localStorage.clear();
  window.localStorage.setItem('locale', 'it');
});

describe('«Oggi» con Elayra', () => {
  it('le proposte diventano pulsanti, al massimo tre', () => {
    const [part] = splitElayra('Ho notato due cose.\n[[proposta:Chiamare Anna]]\n[[proposta:Dieci minuti sul sito]]\n[[proposta:Una passeggiata]]\n[[proposta:Quarta]]');
    expect(part.text).toBe('Ho notato due cose.');
    expect(part.proposals).toEqual(['Chiamare Anna', 'Dieci minuti sul sito', 'Una passeggiata']);
  });

  it('al primo tocco parla Elayra; toccare una proposta la rende l’impegno di oggi', async () => {
    reply('Da ciò che mi hai raccontato:\n[[proposta:Chiamare la fornace]]\n[[proposta:Scrivere il post]]\nQuale scegli?');
    reply('Allora oggi: chiamare la fornace.\n[[impegno:Chiamare la fornace]]');
    api.post.mockResolvedValue({});
    const changed = vi.fn();
    wrap(<TodayChat chosen={false} onChanged={changed} onClose={() => {}} />);

    expect(await screen.findByText('Quale scegli?', { exact: false })).toBeInTheDocument();
    expect(api.stream.mock.calls[0][1].extra).toMatchObject({ focus: 'today', kickoff: true });

    await userEvent.click(await screen.findByRole('button', { name: 'Chiamare la fornace' }));
    expect(api.post).toHaveBeenCalledWith('/api/commitments', { text: 'Chiamare la fornace' });
    await waitFor(() => expect(api.stream).toHaveBeenCalledTimes(2));
    expect(api.stream.mock.calls[1][0]).toContain('Chiamare la fornace');
    expect(api.stream.mock.calls[1][1].extra).toMatchObject({ focus: 'today' });
    expect(api.stream.mock.calls[1][1].extra.kickoff).toBeUndefined();
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
  });

  it('si può rispondere a parole', async () => {
    reply('Ti ho conosciuta da poco. A cosa stai lavorando in questo periodo?');
    reply('Bello. E quando hai più energia, la mattina o la sera?');
    wrap(<TodayChat chosen={false} onChanged={() => {}} onClose={() => {}} />);
    await screen.findByText('A cosa stai lavorando', { exact: false });
    await userEvent.type(screen.getByRole('textbox'), 'A un libro di ricette{Enter}');
    expect(await screen.findByText('A un libro di ricette')).toBeInTheDocument();
    expect(api.stream.mock.calls[1][0]).toBe('A un libro di ricette');
  });
});

describe('le scene in chat', () => {
  it('[[scena:...]] e [[fine scena]] diventano etichette, non testo', () => {
    const [start] = splitElayra('Va bene, cominciamo.\n[[scena:Chiedere un aumento al capo]]\nAllora, cosa volevi dirmi?');
    expect(start.text).toBe('Va bene, cominciamo.\n\nAllora, cosa volevi dirmi?');
    expect(start.scene).toEqual({ start: 'Chiedere un aumento al capo' });
    const [end] = splitElayra('[[fine scena]]\nHai aperto benissimo.');
    expect(end.scene).toEqual({ end: true });
    expect(end.text).toBe('Hai aperto benissimo.');
  });
});
