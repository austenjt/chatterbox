import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { RoomDetails, api, joinRefusal } from '../../core/api/chat.api';
import { RoomSettingsPanel } from './room-settings';

const room: RoomDetails = { id: 'a~b', communityId: 'a', slug: 'b', name: 'b', topic: '', memberCount: 2, isPublic: true, acceptsMembers: true, maxMembers: null };

describe('RoomSettingsPanel', () => {
  const render = () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(RoomSettingsPanel);
    fixture.componentRef.setInput('room', room);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const input = (selector: string) => element.querySelector<HTMLInputElement>(selector)!;
    const setLimit = (value: string) => {
      input('#max-members').value = value;
      input('#max-members').dispatchEvent(new Event('input'));
      element.querySelector('button')!.click();
    };
    return { fixture, element, input, setLimit, http: TestBed.inject(HttpTestingController) };
  };

  it('saves each setting on its own', async () => {
    const { fixture, input, setLimit, http } = render();
    const saved = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    for (const [change, body] of [
      [() => input('input[name=isPublic]').click(), { isPublic: false }],
      [() => input('input[name=acceptsMembers]').click(), { acceptsMembers: false }],
      [() => setLimit('5'), { maxMembers: 5 }],
      [() => setLimit(''), { maxMembers: null }],
    ] as const) {
      change();
      const request = http.expectOne(api('/rooms/a~b'));
      expect(request.request.body).toEqual(body);
      request.flush(room);
      await fixture.whenStable();
    }
    expect(saved).toHaveBeenCalledTimes(4);
  });

  it('rejects a limit that is not a sensible number', async () => {
    const { fixture, element, setLimit, http } = render();
    setLimit('0');
    await fixture.whenStable();
    http.expectNone(api('/rooms/a~b'));
    expect(element.querySelector('[role=alert]')!.textContent).toContain('Enter a number');
  });

  it('keeps a half-typed limit when someone joins', () => {
    const { fixture, input } = render();
    input('#max-members').value = '7';
    input('#max-members').dispatchEvent(new Event('input'));
    fixture.componentRef.setInput('room', { ...room, memberCount: 3 });
    fixture.detectChanges();
    expect(input('#max-members').value).toBe('7');
  });

  it('explains why a room cannot be joined', () => {
    expect(joinRefusal(room)).toBeNull();
    expect(joinRefusal({ ...room, acceptsMembers: false })).toContain('not accepting');
    expect(joinRefusal({ ...room, maxMembers: 2 })).toContain('limited to 2');
    expect(joinRefusal({ ...room, maxMembers: 3 })).toBeNull();
  });
});
