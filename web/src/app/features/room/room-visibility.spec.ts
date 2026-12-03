import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { RoomDetails, api } from '../../core/api/chat.api';
import { RoomVisibility } from './room-visibility';

describe('RoomVisibility', () => {
  const render = (communityIsPublic: boolean) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(RoomVisibility);
    const room: RoomDetails = { id: 'a~b', communityId: 'a', slug: 'b', name: 'b', topic: '', memberCount: 1, isPublic: communityIsPublic, communityIsPublic };
    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    const box = (name: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`input[name=${name}]`)!;
    return { fixture, box, http: TestBed.inject(HttpTestingController) };
  };

  it('does not let a room be made public in a community that is not', () => {
    const { box } = render(false);
    expect(box('room').disabled).toBe(true);
    expect(box('community').disabled).toBe(false);
  });

  it('saves the community and the room separately', async () => {
    const { fixture, box, http } = render(true);
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    box('room').click();
    const room = http.expectOne(api('/rooms/a~b'));
    expect(room.request.body).toEqual({ isPublic: false });
    room.flush({});
    await fixture.whenStable();
    box('community').click();
    const community = http.expectOne(api('/communities/a'));
    expect(community.request.body).toEqual({ isPublic: false });
    community.flush(null);
    await fixture.whenStable();
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('puts the box back when saving fails', async () => {
    const { fixture, box, http } = render(true);
    box('room').click();
    http.expectOne(api('/rooms/a~b')).flush({ title: 'Slow down' }, { status: 429, statusText: 'Too Many Requests' });
    await fixture.whenStable();
    expect(box('room').checked).toBe(true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Slow down');
  });
});
