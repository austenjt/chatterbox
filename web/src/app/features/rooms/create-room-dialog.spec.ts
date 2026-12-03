import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ChatApi, api } from '../../core/api/chat.api';
import { RoomsStore } from '../../core/api/rooms.store';
import { CreateRoomDialog } from './create-room-dialog';

describe('CreateRoomDialog', () => {
  it('adds a room to my community when its name is typed again', async () => {
    const chat = {
      createCommunity: vi.fn(() => of({})),
      createRoom: vi.fn(() => of({ communityId: 'test', slug: 'two' })),
    };
    const store = { me: { hasValue: () => true, value: signal({ id: 'ann' }) }, reload: vi.fn() };
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: '**', children: [] }]),
        { provide: ChatApi, useValue: chat }, { provide: RoomsStore, useValue: store }],
    });
    const fixture = TestBed.createComponent(CreateRoomDialog);
    HTMLDialogElement.prototype.showModal ??= () => {};
    HTMLDialogElement.prototype.close ??= () => {};
    fixture.detectChanges();
    const dialog = fixture.componentInstance;
    dialog.open();
    TestBed.tick();
    TestBed.inject(HttpTestingController).expectOne(api('/communities')).flush([{ id: 'test', name: 'test', ownerId: 'ann' }]);
    await fixture.whenStable();
    dialog['communityName'].set('Test');
    dialog['roomName'].set('two');
    await dialog.submit(new Event('submit'));
    expect(chat.createCommunity).not.toHaveBeenCalled();
    expect(chat.createRoom).toHaveBeenCalledWith(expect.objectContaining({ communityId: 'test', slug: 'two' }));
  });
});
