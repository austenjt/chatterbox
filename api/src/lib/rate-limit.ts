import { db } from './cosmos';
import { HttpError } from './http';

/** At most `max` calls per user in each window of `seconds`. Routes sharing a name share the budget. */
export interface Rule {
  name: string;
  max: number;
  seconds: number;
}

export const limits = {
  send: { name: 'send', max: 30, seconds: 60 },
  change: { name: 'change', max: 30, seconds: 60 },
  create: { name: 'create', max: 10, seconds: 3600 },
  membership: { name: 'membership', max: 30, seconds: 60 },
  moderate: { name: 'moderate', max: 60, seconds: 60 },
  report: { name: 'report', max: 10, seconds: 3600 },
  preview: { name: 'preview', max: 120, seconds: 60 },
  connect: { name: 'connect', max: 30, seconds: 60 },
  upload: { name: 'upload', max: 20, seconds: 3600 },
  link: { name: 'link', max: 240, seconds: 60 },
} satisfies Record<string, Rule>;

export interface Counter {
  /** Adds one to the counter and resolves its new value. The counter may vanish after `ttlSeconds`. */
  hit(id: string, ttlSeconds: number): Promise<number>;
}

const code = (err: unknown) => (err as { code?: number }).code;

/** Counters live in Cosmos because function instances share no memory. */
export const cosmosCounter: Counter = {
  async hit(id, ttl) {
    const container = db().container('limits');
    const add = async () =>
      (await container.item(id, id).patch<{ count: number }>([{ op: 'incr', path: '/count', value: 1 }])).resource!.count;
    try {
      return await add();
    } catch (err) {
      if (code(err) !== 404) throw err;
    }
    try {
      await container.items.create({ id, count: 1, ttl });
      return 1;
    } catch (err) {
      if (code(err) !== 409) throw err;
      return add();
    }
  },
};

export async function checkLimit(counter: Counter, userId: string, rule: Rule, now = Date.now()) {
  const length = rule.seconds * 1000;
  const window = Math.floor(now / length);
  if ((await counter.hit(`${rule.name}:${userId}:${window}`, rule.seconds * 2)) > rule.max) {
    const wait = Math.ceil(((window + 1) * length - now) / 1000);
    throw new HttpError(429, `Too many requests. Try again in ${wait} seconds`, { 'retry-after': String(wait) });
  }
}
