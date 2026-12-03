import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ChatApi, Community, api } from '../../core/api/chat.api';
import { RoomsStore } from '../../core/api/rooms.store';
import { CreateCommunityDialog } from './create-community-dialog';
import { CreateRoomDialog } from './create-room-dialog';

const community = (id: string): Community => ({ id, name: id, ownerId: 'ann' });

describe('adding communities and rooms', () => {
  const setup = (owned: Community[]) => {
    const chat = {
      createCommunity: vi.fn(() => of(community('new-one'))),
      createRoom: vi.fn(() => of({ communityId: 'b', slug: 'two' })),
      deleteCommunity: vi.fn(() => of(undefined)),
    };
    const store = { owned: signal(owned), reload: vi.fn(), addCommunity: vi.fn(), reloadCommunities: vi.fn() };
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: '**', children: [] }]), { provide: ChatApi, useValue: chat }, { provide: RoomsStore, useValue: store }],
    });
    HTMLDialogElement.prototype.showModal ??= () => {};
    HTMLDialogElement.prototype.close ??= () => {};
    return { chat, store };
  };

  it('adds a room to the community offered first, without creating a community', async () => {
    const { chat } = setup([community('a'), community('b')]);
    const fixture = TestBed.createComponent(CreateRoomDialog);
    fixture.detectChanges();
    fixture.componentInstance.open('b');
    fixture.componentInstance['roomName'].set('two');
    await fixture.componentInstance.submit(new Event('submit'));
    expect(chat.createRoom).toHaveBeenCalledWith(expect.objectContaining({ communityId: 'b', slug: 'two' }));
    expect(chat.createCommunity).not.toHaveBeenCalled();
  });

  it('falls back to my first community when the one being viewed is not mine', () => {
    setup([community('a')]);
    const fixture = TestBed.createComponent(CreateRoomDialog);
    fixture.detectChanges();
    fixture.componentInstance.open('explore');
    expect(fixture.componentInstance['communityId']()).toBe('a');
  });

  it('offers to delete a community only when it has no rooms, after a confirmation', async () => {
    const { chat, store } = setup([community('a')]);
    const fixture = TestBed.createComponent(CreateRoomDialog);
    const element = fixture.nativeElement as HTMLElement;
    const button = (text: string) => [...element.querySelectorAll('button')].find((b) => b.textContent!.trim() === text);
    fixture.detectChanges();
    const list = async (rooms: unknown[]) => {
      fixture.componentInstance.open('a');
      fixture.detectChanges();
      TestBed.inject(HttpTestingController).expectOne(`${api('/rooms')}?communityId=a`).flush(rooms);
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
    };
    await list([{ id: 'a~b' }]);
    expect(button('Delete community')).toBeUndefined();
    fixture.componentInstance.close();
    fixture.detectChanges();
    await list([]);
    button('Delete community')!.click();
    fixture.detectChanges();
    expect(chat.deleteCommunity).not.toHaveBeenCalled();
    button('Delete')!.click();
    await new Promise((r) => setTimeout(r));
    expect(chat.deleteCommunity).toHaveBeenCalledWith('a');
    expect(store.reloadCommunities).toHaveBeenCalled();
  });

  it('creates a community and announces it', async () => {
    const { chat, store } = setup([]);
    const fixture = TestBed.createComponent(CreateCommunityDialog);
    fixture.detectChanges();
    const created = vi.fn();
    fixture.componentInstance.created.subscribe(created);
    fixture.componentInstance.open();
    fixture.componentInstance['name'].set('New One');
    await fixture.componentInstance.submit(new Event('submit'));
    expect(chat.createCommunity).toHaveBeenCalledWith({ slug: 'new-one', name: 'New One' });
    expect(store.addCommunity).toHaveBeenCalledWith(community('new-one'));
    expect(created).toHaveBeenCalled();
  });

  it('does not recreate a community I already have', async () => {
    const { chat } = setup([community('test')]);
    const fixture = TestBed.createComponent(CreateCommunityDialog);
    fixture.detectChanges();
    fixture.componentInstance.open();
    fixture.componentInstance['name'].set('Test');
    await fixture.componentInstance.submit(new Event('submit'));
    expect(chat.createCommunity).not.toHaveBeenCalled();
  });
});
