import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiActivity, SLOW_AFTER_MS, apiActivityInterceptor } from './api-activity';

function setup() {
  vi.useFakeTimers();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors([apiActivityInterceptor])), provideHttpClientTesting()],
  });
  return { http: TestBed.inject(HttpClient), backend: TestBed.inject(HttpTestingController), activity: TestBed.inject(ApiActivity) };
}

describe('ApiActivity', () => {
  afterEach(() => vi.useRealTimers());

  it('stays quiet for quick answers', () => {
    const { http, backend, activity } = setup();
    http.get('/api/me/rooms').subscribe();
    vi.advanceTimersByTime(SLOW_AFTER_MS - 1);
    backend.expectOne('/api/me/rooms').flush([]);
    vi.advanceTimersByTime(SLOW_AFTER_MS);
    expect(activity.slow()).toBe(false);
  });

  it('reports a slow answer, such as while the API wakes up, until it arrives', () => {
    const { http, backend, activity } = setup();
    http.get('/api/me/rooms').subscribe();
    vi.advanceTimersByTime(SLOW_AFTER_MS);
    expect(activity.slow()).toBe(true);
    backend.expectOne('/api/me/rooms').flush([]);
    expect(activity.slow()).toBe(false);
  });

  it('ignores other sites', () => {
    const { http, backend, activity } = setup();
    http.get('https://example.com/x').subscribe();
    vi.advanceTimersByTime(SLOW_AFTER_MS);
    expect(activity.slow()).toBe(false);
    backend.expectOne('https://example.com/x').flush({});
  });
});
