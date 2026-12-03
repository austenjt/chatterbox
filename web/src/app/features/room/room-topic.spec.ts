import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { api } from '../../core/api/chat.api';
import { RoomTopic } from './room-topic';

describe('RoomTopic', () => {
  const render = (canEdit: boolean) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(RoomTopic);
    fixture.componentRef.setInput('roomId', 'a~b');
    fixture.componentRef.setInput('topic', 'Old');
    fixture.componentRef.setInput('canEdit', canEdit);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const button = (label: string) => [...element.querySelectorAll('button')].find((b) => b.textContent!.trim() === label);
    return { fixture, element, button, http: TestBed.inject(HttpTestingController) };
  };

  it('only shows the topic to people who cannot edit it', () => {
    const { element } = render(false);
    expect(element.textContent).toContain('Old');
    expect(element.querySelector('button')).toBeNull();
  });

  it('lets the owner save a new topic', async () => {
    const { fixture, element, button, http } = render(true);
    document.body.append(element);
    const saved = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    button('Edit topic')!.click();
    fixture.detectChanges();
    const box = element.querySelector('textarea')!;
    expect(box.value).toBe('Old');
    await fixture.whenStable();
    expect(document.activeElement).toBe(box);
    box.value = '  New  ';
    box.dispatchEvent(new Event('input'));
    button('Save')!.click();
    const request = http.expectOne(api('/rooms/a~b'));
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ topic: 'New' });
    request.flush({ id: 'a~b', topic: 'New' });
    await fixture.whenStable();
    expect(saved).toHaveBeenCalledWith({ id: 'a~b', topic: 'New' });
    expect(element.querySelector('textarea')).toBeNull();
  });

  it('keeps the text and says why when saving fails', async () => {
    const { fixture, element, button, http } = render(true);
    button('Edit topic')!.click();
    fixture.detectChanges();
    button('Save')!.click();
    http.expectOne(api('/rooms/a~b')).flush({ title: 'Slow down' }, { status: 429, statusText: 'Too Many Requests' });
    await fixture.whenStable();
    expect(element.querySelector('[role=alert]')!.textContent).toContain('Slow down');
    expect(element.querySelector('textarea')!.value).toBe('Old');
  });
});
