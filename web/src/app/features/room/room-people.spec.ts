import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Member, Role } from '../../core/api/chat.api';
import { RoomPeople } from './room-people';

const person = (id: string, role: Role): Member => ({ id, username: id, displayName: id, role });

describe('RoomPeople', () => {
  const render = async (myRole: Role) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(RoomPeople);
    const set = (name: string, value: unknown) => fixture.componentRef.setInput(name, value);
    set('roomId', 'a~b');
    set('count', 3);
    set('members', [person('ann', 'owner'), person('mo', 'moderator'), person('bob', 'member')]);
    set('myRole', myRole);
    set('myId', myRole === 'owner' ? 'ann' : myRole === 'moderator' ? 'mo' : 'bob');
    fixture.detectChanges();
    const buttons = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map((b) => b.textContent!.trim());
    return { buttons, http: TestBed.inject(HttpTestingController) };
  };

  it('offers members no tools and asks for no moderator data', async () => {
    const { buttons, http } = await render('member');
    expect(buttons()).toEqual([]);
    http.expectNone(() => true);
  });

  it('lets a moderator remove ordinary members only', async () => {
    const { buttons } = await render('moderator');
    expect(buttons()).toEqual(['Remove']);
  });

  it('lets the owner appoint and remove everyone else', async () => {
    const { buttons } = await render('owner');
    expect(buttons()).toEqual(['Remove as moderator', 'Remove', 'Make moderator', 'Remove']);
  });
});
