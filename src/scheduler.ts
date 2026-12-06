import type { Rating, Schedule } from './model.ts';
const DAY = 86400000;
export function fresh(now = Date.now()): Schedule {
  return { due: now, interval: 0, ease: 2.5, reviews: 0, lapses: 0, lastReviewed: 0, suspended: false };
}
export function rate(previous: Schedule | undefined, rating: Rating, now = Date.now()): Schedule {
  const s = { ...(previous ?? fresh(now)) };
  if (s.suspended) throw new Error('Unsuspend this card before reviewing it.');
  if (rating === 'again') {
    s.lapses++; s.reviews = 0; s.ease = Math.max(1.3, s.ease - 0.2); s.interval = 1 / 1440;
  } else if (rating === 'hard') {
    s.reviews++; s.ease = Math.max(1.3, s.ease - 0.15); s.interval = Math.max(1, s.interval * 1.2);
  } else if (rating === 'good') {
    s.reviews++; s.interval = s.reviews === 1 ? 1 : s.reviews === 2 ? 4 : s.interval * s.ease;
  } else if (rating === 'easy') {
    s.reviews++; s.ease = Math.min(5, s.ease + 0.15); s.interval = s.reviews === 1 ? 4 : Math.max(4, s.interval * s.ease * 1.3);
  } else throw new Error('Invalid rating.');
  s.interval = Math.min(36500, Math.round(s.interval * 100000) / 100000);
  s.ease = Math.round(s.ease * 100) / 100;
  s.lastReviewed = now; s.due = now + s.interval * DAY;
  return s;
}
