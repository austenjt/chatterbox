import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { Community, Room } from '../../core/api/chat.api';
import { RoomsStore } from '../../core/api/rooms.store';
import { Explore } from './explore';

const communities: Community[] = [
  { id: 'jazz', name: 'Gypsy Jazz', ownerId: 'ann' },
  { id: 'btc', name: 'Bitcoin Devs', ownerId: 'bob' },
];
const room = (communityId: string, slug: string) =>
  ({ id: `${communityId}~${slug}`, communityId, slug, name: slug, topic: '', memberCount: 1 }) as Room;

function setup(community?: string) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: RoomsStore, useValue: { isMember: () => false } },
    ],
  });
  const fixture = TestBed.createComponent(Explore);
  if (community) fixture.componentRef.setInput('community', community);
  const http = TestBed.inject(HttpTestingController);
  const element = fixture.nativeElement as HTMLElement;
  const render = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { fixture, http, element, render };
}

const texts = (element: HTMLElement, selector: string) => [...element.querySelectorAll(selector)].map((e) => e.textContent!.trim());
const roomsRequest = (http: HttpTestingController) => http.expectOne((r) => r.url === '/api/rooms');

describe('Explore', () => {
  it('lists communities, sorted by name, above all the rooms', async () => {
    const { fixture, http, element, render } = setup();
    fixture.detectChanges();
    http.expectOne('/api/communities').flush(communities);
    const req = roomsRequest(http);
    expect(req.request.params.has('communityId')).toBe(false);
    req.flush([room('jazz', 'lounge'), room('btc', 'general')]);
    await render();

    expect(element.querySelector('h1')!.textContent).toBe('Explore');
    expect(texts(element, 'h2')).toEqual(['Communities', 'Rooms']);
    expect(texts(element, '.communities a')).toEqual(['Bitcoin Devs', 'Gypsy Jazz']);
    expect(element.querySelector('.communities a')!.getAttribute('href')).toBe('/explore?community=btc');
    expect(texts(element, 'ul:not(.communities) a')).toEqual(['jazz/lounge', 'btc/general']);
  });

  it('filters communities by name or address as the user types', async () => {
    const { fixture, http, element, render } = setup();
    fixture.detectChanges();
    http.expectOne('/api/communities').flush(communities);
    roomsRequest(http).flush([]);
    await render();

    const search = element.querySelector('input')!;
    search.value = 'JAZZ';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(texts(element, '.communities a')).toEqual(['Gypsy Jazz']);
    const req = roomsRequest(http);
    expect(req.request.params.get('q')).toBe('JAZZ');
    req.flush([]);

    search.value = 'btc';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(texts(element, '.communities a')).toEqual(['Bitcoin Devs']);
    roomsRequest(http).flush([]);
  });

  it('shows only the rooms of the chosen community, titled Explore rooms', async () => {
    const { fixture, http, element, render } = setup('jazz');
    fixture.detectChanges();
    http.expectOne('/api/communities').flush(communities);
    const req = roomsRequest(http);
    expect(req.request.params.get('communityId')).toBe('jazz');
    req.flush([room('jazz', 'lounge')]);
    await render();

    expect(element.querySelector('h1')!.textContent).toContain('Explore rooms');
    expect(element.querySelector('h1')!.textContent).toContain('Gypsy Jazz');
    expect(element.querySelector('.communities')).toBeNull();
    expect(element.querySelector('.back')!.getAttribute('href')).toBe('/explore');
    expect(texts(element, 'ul a')).toEqual(['jazz/lounge']);
  });

  it('says when a community has no public rooms', async () => {
    const { fixture, http, element, render } = setup('btc');
    fixture.detectChanges();
    http.expectOne('/api/communities').flush(communities);
    roomsRequest(http).flush([]);
    await render();
    expect(element.querySelector('li.empty')!.textContent).toContain('No public rooms in this community.');
  });
});
