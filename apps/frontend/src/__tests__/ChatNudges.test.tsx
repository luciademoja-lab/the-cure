import { isSnoozed, type Nudge } from '../components/fairy/ChatNudges';

describe('avvisi in chat', () => {
  beforeEach(() => window.localStorage.clear());

  it('la Daily Light ignorata torna dopo tre ore, le carte no', () => {
    const morning: Nudge = { kind: 'morning', page: 'daily-light', day: '2026-12-02' };
    const tarot: Nudge = { kind: 'tarot', page: 'tarot', day: '2026-12-02' };
    const now = Date.now();
    window.localStorage.setItem('elayra.nudge.morning.2026-12-02', String(now));
    window.localStorage.setItem('elayra.nudge.tarot.2026-12-02', String(now));
    expect(isSnoozed(morning, now + 60_000)).toBe(true);
    expect(isSnoozed(morning, now + 4 * 3600 * 1000)).toBe(false);
    expect(isSnoozed(tarot, now + 10 * 3600 * 1000)).toBe(true);
  });

  it('un avviso mai ignorato si vede', () => {
    expect(isSnoozed({ kind: 'evening', page: 'daily-light', day: '2026-12-02' })).toBe(false);
  });
});
