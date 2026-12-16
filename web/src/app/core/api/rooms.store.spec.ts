import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignalRService } from '../realtime/signalr.service';
import { MyRoom } from './chat.api';
import { RoomsStore } from './rooms.store';

const room = { id: 'a~b', communityId: 'a', name: 'b', unreadCount: 0, mentionCount: 0 } as MyRoom;

function setup() {
  const realtime = {
    unread$: new Subject(), resync$: new Subject<void>(), roomClosed$: new Subject(), membership$: new Subject(),
  };
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), RoomsStore, { provide: SignalRService, useValue: realtime }],
  });
  const store = TestBed.inject(RoomsStore);
  const http = TestBed.inject(HttpTestingController);
  TestBed.tick();
  http.expectOne('/api/me').flush({ id: 'ann' });
  http.expectOne('/api/communities').flush([]);
  return { store, http, realtime };
}
const fail = (http: HttpTestingController) => http.expectOne('/api/me/rooms').flush('down', { status: 503, statusText: 'Down' });

describe('RoomsStore', () => {
  afterEach(() => vi.useRealTimers());

  it('keeps showing the rooms it had when a reload fails', async () => {
    const { store, http, realtime } = setup();
    http.expectOne('/api/me/rooms').flush([room]);
    await Promise.resolve();
    TestBed.tick();
    expect(store.rooms()).toEqual([room]);
    realtime.resync$.next();
    TestBed.tick();
    fail(http);
    await Promise.resolve();
    TestBed.tick();
    expect(store.rooms()).toEqual([room]);
  });

  it('tries again by itself after a failed load', async () => {
    vi.useFakeTimers();
    const { store, http } = setup();
    fail(http);
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    expect(store.failed()).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    TestBed.tick();
    http.expectOne('/api/me/rooms').flush([room]);
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    expect(store.rooms()).toEqual([room]);
  });
});
