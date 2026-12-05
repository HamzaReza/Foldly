import type { DailyRecord } from '../../src/game/dailySeed';
import {
  COMEBACK_OFFSETS_MS,
  isQuietHour,
  lastDelivered,
  outOfQuietHours,
  planNotifications,
  routeFor,
  softPromptAnswered,
  softPromptDue,
  type LocalCalendar,
  type PlannedNotification,
  type PlannerInput,
} from '../../src/services/notificationPlanner';

/**
 * A calendar fixed to a time zone with DST (Jest cannot change the process zone), built on Intl.
 */
function zoneCalendar(timeZone: string): LocalCalendar {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  const parts = (at: number): Record<string, number> =>
    Object.fromEntries(
      fmt
        .formatToParts(new Date(at))
        .filter((p) => p.type !== 'literal')
        .map((p) => [p.type, Number(p.value)]),
    );
  const offset = (at: number): number => {
    const p = parts(at);
    const wall = Date.UTC(p.year ?? 0, (p.month ?? 1) - 1, p.day, p.hour, p.minute);
    return wall - Math.floor(at / 60_000) * 60_000;
  };
  const pad = (n: number | undefined): string => String(n).padStart(2, '0');
  return {
    dateKey: (at) => {
      const p = parts(at);
      return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
    },
    hour: (at) => parts(at).hour ?? 0,
    time: (dateKey, hour, minute) => {
      const [y, mo, d] = dateKey.split('-').map(Number);
      const wall = Date.UTC(y ?? 0, (mo ?? 1) - 1, d, hour, minute);
      const first = wall - offset(wall);
      return wall - offset(first);
    },
  };
}

const NY = zoneCalendar('America/New_York');

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** New York wall-clock time. */
const at = (y: number, mo: number, d: number, h: number, mi = 0): number =>
  NY.time(`${y}-${pad2(mo)}-${pad2(d)}`, h, mi);

const NOW = at(2026, 6, 10, 9); // Wednesday 2026-06-10 09:00

const input = (over: Partial<PlannerInput> = {}): PlannerInput => ({
  now: NOW,
  enabled: true,
  streak: 0,
  lastDailyDate: null,
  dailyHistory: {},
  lastGiftDate: null,
  lastOpenAt: NOW,
  lastDeliveredAt: null,
  calendar: NY,
  ...over,
});

const done: DailyRecord = { actions: 5, stars: 3, verified: true };

/** Every day from `from` for `days` days marked done. */
const doneDays = (from: number, days: number): Record<string, DailyRecord> =>
  Object.fromEntries(Array.from({ length: days }, (_, i) => [NY.dateKey(from + i * DAY), done]));

const summary = (plan: PlannedNotification[]): string[] =>
  plan.map((n) => {
    const hh = pad2(NY.hour(n.at));
    const mm = pad2(new Date(n.at).getUTCMinutes());
    return `${n.dateKey} ${hh}:${mm} ${n.kind}${n.step !== undefined ? n.step : ''}`;
  });

describe('planNotifications', () => {
  test('toggles: nothing when notifications are off', () => {
    expect(planNotifications(input({ enabled: false }))).toEqual([]);
  });

  test('a new player: the daily for 3 days, then comebacks at +72 h, +7 d and +14 d', () => {
    expect(summary(planNotifications(input()))).toEqual([
      '2026-06-10 10:30 daily_ready',
      '2026-06-11 10:30 daily_ready',
      '2026-06-12 10:30 daily_ready',
      '2026-06-13 09:00 comeback2',
      '2026-06-17 09:00 comeback3',
      '2026-06-24 09:00 comeback4',
    ]);
  });

  test('priority: streak_risk > daily_ready > gift_ready > comeback, one per day', () => {
    // Today done and the gift claimed, a 3-day streak: tomorrow the streak is at risk.
    const plan = planNotifications(
      input({
        streak: 3,
        lastDailyDate: '2026-06-10',
        dailyHistory: { '2026-06-10': done },
        lastGiftDate: '2026-06-10',
      }),
    );
    expect(summary(plan).slice(0, 3)).toEqual([
      '2026-06-11 20:00 streak_risk',
      '2026-06-12 10:30 daily_ready',
      '2026-06-13 09:00 comeback2',
    ]);
    expect(plan[0]?.streak).toBe(3);
    // The gift beats a comeback landing on the same day.
    const giftDay = planNotifications(
      input({
        dailyHistory: { '2026-06-10': done },
        lastDailyDate: '2026-06-10',
        streak: 1,
        lastOpenAt: NOW - 23 * HOUR, // comeback +24 h at 10:00 today
      }),
    );
    expect(summary(giftDay)[0]).toBe('2026-06-10 18:00 gift_ready');
  });

  test('streak_risk needs a live streak of 2 or more and today open', () => {
    const noon = at(2026, 6, 10, 12);
    const alive = { now: noon, lastDailyDate: '2026-06-09', lastGiftDate: '2026-06-10' };
    expect(summary(planNotifications(input({ ...alive, streak: 2 })))[0]).toBe(
      '2026-06-10 20:00 streak_risk',
    );
    // A streak of 1 is not at risk; the 10:30 daily reminder has passed, so nothing today.
    expect(summary(planNotifications(input({ ...alive, streak: 1 })))[0]).toBe(
      '2026-06-11 10:30 daily_ready',
    );
    // A streak already broken (last daily two days ago) is not at risk either.
    expect(
      planNotifications(input({ ...alive, streak: 5, lastDailyDate: '2026-06-08' })).some(
        (n) => n.kind === 'streak_risk',
      ),
    ).toBe(false);
  });

  test('gift_ready only while the gift is unclaimed', () => {
    const base = { dailyHistory: { '2026-06-10': done }, lastDailyDate: '2026-06-10', streak: 1 };
    expect(summary(planNotifications(input({ ...base, lastOpenAt: 0 })))[0]).toBe(
      '2026-06-10 18:00 gift_ready',
    );
    const claimed = planNotifications(
      input({ ...base, lastGiftDate: '2026-06-10', lastOpenAt: 0 }),
    );
    expect(claimed.some((n) => n.dateKey === '2026-06-10')).toBe(false);
  });

  test('nothing in the past, and a day that already had a reminder gets no second one', () => {
    const evening = at(2026, 6, 10, 21);
    expect(planNotifications(input({ now: evening })).some((n) => n.dateKey === '2026-06-10')).toBe(
      false,
    );
    const noon = at(2026, 6, 10, 12);
    const streak = { now: noon, streak: 4, lastDailyDate: '2026-06-09' };
    expect(summary(planNotifications(input(streak)))[0]).toBe('2026-06-10 20:00 streak_risk');
    const afterMorning = planNotifications(
      input({ ...streak, lastDeliveredAt: at(2026, 6, 10, 10, 30) }),
    );
    expect(afterMorning.some((n) => n.dateKey === '2026-06-10')).toBe(false);
    // Yesterday's delivery does not block today.
    const yesterday = planNotifications(
      input({ ...streak, lastDeliveredAt: at(2026, 6, 9, 10, 30) }),
    );
    expect(yesterday[0]?.kind).toBe('streak_risk');
  });

  test('1/day cap holds for any state and time', () => {
    for (let h = 0; h < 24; h += 1) {
      for (const streak of [0, 2, 9]) {
        const now = at(2026, 6, 10, h, 15);
        const plan = planNotifications(
          input({ now, streak, lastDailyDate: '2026-06-09', lastOpenAt: now - 5 * HOUR }),
        );
        const days = plan.map((n) => n.dateKey);
        expect(new Set(days).size).toBe(days.length);
        expect(plan.every((n) => n.at > now && !isQuietHour(n.at, NY))).toBe(true);
        expect(plan.map((n) => n.at)).toEqual([...plan.map((n) => n.at)].sort((a, b) => a - b));
      }
    }
  });

  test('comeback: +24 h, +72 h, +7 d, +14 d with escalating steps, then stop', () => {
    // With today's daily done and every gift claimed far ahead, only comebacks remain.
    const quiet = { dailyHistory: doneDays(NOW, 20), lastGiftDate: '2026-12-31' };
    const plan = planNotifications(input(quiet));
    expect(plan.map((n) => [n.kind, n.step])).toEqual([
      ['comeback', 1],
      ['comeback', 2],
      ['comeback', 3],
      ['comeback', 4],
    ]);
    expect(plan.map((n) => n.at - NOW)).toEqual([...COMEBACK_OFFSETS_MS]);
    // Steps already past are not scheduled again; after +14 d there is nothing.
    const later = planNotifications(input({ ...quiet, now: NOW + 4 * DAY }));
    expect(later.map((n) => n.step)).toEqual([3, 4]);
    const after = planNotifications(input({ ...quiet, now: NOW + 15 * DAY, dailyHistory: {} }));
    expect(after.some((n) => n.kind === 'comeback')).toBe(false);
  });

  test('quiet hours: a comeback landing between 22:00 and 08:00 moves to 08:00', () => {
    const lateOpen = at(2026, 6, 10, 23, 30);
    const plan = planNotifications(
      input({
        now: lateOpen,
        lastOpenAt: lateOpen,
        dailyHistory: doneDays(lateOpen, 20),
        lastGiftDate: '2026-12-31',
      }),
    );
    expect(summary(plan)).toEqual([
      '2026-06-12 08:00 comeback1',
      '2026-06-14 08:00 comeback2',
      '2026-06-18 08:00 comeback3',
      '2026-06-25 08:00 comeback4',
    ]);
    expect(isQuietHour(at(2026, 6, 10, 22), NY)).toBe(true);
    expect(isQuietHour(at(2026, 6, 10, 7, 59), NY)).toBe(true);
    expect(isQuietHour(at(2026, 6, 10, 8), NY)).toBe(false);
    expect(isQuietHour(at(2026, 6, 10, 21, 59), NY)).toBe(false);
    expect(outOfQuietHours(at(2026, 6, 10, 3), NY)).toBe(at(2026, 6, 10, 8));
    expect(outOfQuietHours(at(2026, 6, 10, 23), NY)).toBe(at(2026, 6, 11, 8));
    expect(outOfQuietHours(at(2026, 6, 10, 15), NY)).toBe(at(2026, 6, 10, 15));
  });

  test('DST: reminders keep their local clock time across both changes', () => {
    // US spring forward 2026-03-08 (a 23-hour day) and fall back 2026-11-01 (25 hours).
    const spring = planNotifications(input({ now: at(2026, 3, 7, 9), lastOpenAt: 0 }));
    expect(summary(spring).slice(0, 3)).toEqual([
      '2026-03-07 10:30 daily_ready',
      '2026-03-08 10:30 daily_ready',
      '2026-03-09 10:30 daily_ready',
    ]);
    expect((spring[1]?.at ?? 0) - (spring[0]?.at ?? 0)).toBe(23 * HOUR);
    const fall = planNotifications(input({ now: at(2026, 10, 31, 9), lastOpenAt: 0 }));
    expect(summary(fall).slice(0, 2)).toEqual([
      '2026-10-31 10:30 daily_ready',
      '2026-11-01 10:30 daily_ready',
    ]);
    expect((fall[1]?.at ?? 0) - (fall[0]?.at ?? 0)).toBe(25 * HOUR);
  });

  test('a time-zone change moves "today" and the clock times with it', () => {
    const now = Date.UTC(2026, 5, 10, 13, 0); // 09:00 in New York, 22:00 in Tokyo
    const ny = planNotifications(input({ now, lastOpenAt: 0 }));
    expect(ny[0]?.dateKey).toBe('2026-06-10');
    const tokyo = zoneCalendar('Asia/Tokyo');
    const jp = planNotifications(input({ now, lastOpenAt: 0, calendar: tokyo }));
    expect(jp[0]?.dateKey).toBe('2026-06-11');
    expect(tokyo.hour(jp[0]?.at ?? 0)).toBe(10);
    expect(jp[0]?.at).toBe(Date.UTC(2026, 5, 11, 1, 30));
  });

  test('the device calendar is the default', () => {
    const plan = planNotifications({ ...input({ lastOpenAt: 0 }), calendar: undefined });
    expect(plan.length).toBeGreaterThan(0);
    const first = new Date(plan[0]?.at ?? 0);
    expect([first.getHours(), first.getMinutes()]).toEqual([10, 30]);
  });
});

describe('lastDelivered and routes', () => {
  test('the latest planned time that has passed', () => {
    expect(lastDelivered([], NOW)).toBeNull();
    expect(lastDelivered([NOW + 1, NOW - 10, NOW - 5], NOW)).toBe(NOW - 5);
    expect(lastDelivered([NOW + 1], NOW)).toBeNull();
  });

  test('a tap opens the Daily screen or Home', () => {
    expect(routeFor('streak_risk')).toBe('/daily');
    expect(routeFor('daily_ready')).toBe('/daily');
    expect(routeFor('gift_ready')).toBe('/');
    expect(routeFor('comeback')).toBe('/');
  });
});

describe('soft prompt', () => {
  const ask = { granted: false, canAskAgain: true };

  test('first after the level-3 win, again after level 15 when dismissed, then never', () => {
    expect(softPromptDue({ ...ask, stage: 'none', wonLevel: 2 })).toBe(false);
    expect(softPromptDue({ ...ask, stage: 'none', wonLevel: 3 })).toBe(true);
    expect(softPromptDue({ ...ask, stage: 'dismissed', wonLevel: 14 })).toBe(false);
    expect(softPromptDue({ ...ask, stage: 'dismissed', wonLevel: 15 })).toBe(true);
    expect(softPromptDue({ ...ask, stage: 'done', wonLevel: 40 })).toBe(false);
  });

  test('never when already allowed or when Android would not ask', () => {
    expect(softPromptDue({ stage: 'none', wonLevel: 3, granted: true, canAskAgain: true })).toBe(
      false,
    );
    expect(softPromptDue({ stage: 'none', wonLevel: 3, granted: false, canAskAgain: false })).toBe(
      false,
    );
  });

  test('answers move the stage', () => {
    expect(softPromptAnswered('none', false)).toBe('dismissed');
    expect(softPromptAnswered('none', true)).toBe('done');
    expect(softPromptAnswered('dismissed', false)).toBe('done');
  });
});
