import { describe, expect, it } from 'vitest';
import { formatDurationBetween, transitionActionLabel } from '../lib/format';
import { cn } from '../lib/utils';

describe('web utilities', () => {
  it('merges conditional tailwind classes cleanly', () => {
    const hidden = false;
    expect(cn('px-2 py-1', 'px-4', hidden && 'hidden')).toBe('py-1 px-4');
  });

  it('formats durations between ISO timestamps', () => {
    expect(
      formatDurationBetween(
        '2026-12-09T00:00:00.000Z',
        '2026-12-09T00:00:42.000Z',
      ),
    ).toBe('42s');
    expect(
      formatDurationBetween(
        '2026-12-09T00:00:00.000Z',
        '2026-12-09T00:05:12.000Z',
      ),
    ).toBe('5m 12s');
    expect(
      formatDurationBetween(
        '2026-12-09T00:00:00.000Z',
        '2026-12-09T02:15:00.000Z',
      ),
    ).toBe('2h 15m');
  });

  it('produces intuitive transition labels including reopening', () => {
    expect(transitionActionLabel('triggered', 'acknowledged')).toBe(
      'Acknowledge',
    );
    expect(transitionActionLabel('investigating', 'mitigated')).toBe(
      'Mark Mitigated',
    );
    expect(transitionActionLabel('resolved', 'investigating')).toBe(
      'Reopen Incident',
    );
  });
});
