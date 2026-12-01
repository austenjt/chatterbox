import { describe, it, expect } from 'vitest';
import { health } from './health';

describe('health', () => {
  it('returns ok', async () => {
    const res = await health({} as any, {} as any);
    expect(res.status).toBe(200);
    expect((res.jsonBody as any).status).toBe('ok');
  });
});
