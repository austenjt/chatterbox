import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Composer } from './composer';

describe('Composer', () => {
  const original = window.matchMedia;
  afterEach(() => (window.matchMedia = original));

  const render = (touch: boolean) => {
    window.matchMedia = (() => ({ matches: touch })) as unknown as typeof window.matchMedia;
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const fixture = TestBed.createComponent(Composer);
    const sent = vi.fn();
    fixture.componentInstance.send.subscribe(sent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const box = element.querySelector('textarea')!;
    const button = element.querySelector<HTMLButtonElement>('.send')!;
    const type = (value: string) => {
      box.value = value;
      box.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const enter = () => {
      const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
      box.dispatchEvent(event);
      fixture.detectChanges();
      return event;
    };
    return { box, button, type, enter, sent, fixture };
  };

  it('sends with the button, which waits for something to send', async () => {
    const { box, button, type, sent, fixture } = render(false);
    expect(button.disabled).toBe(true);
    type('hello');
    button.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(sent).toHaveBeenCalledWith({ text: 'hello' });
    expect(box.value).toBe('');
  });

  it('sends on Enter with a keyboard', async () => {
    const { type, enter, sent, fixture } = render(false);
    type('hello');
    enter();
    await fixture.whenStable();
    expect(sent).toHaveBeenCalledOnce();
  });

  it('leaves Return to start a new line on a touch keyboard', () => {
    const { type, enter, sent } = render(true);
    type('hello');
    expect(enter().defaultPrevented).toBe(false);
    expect(sent).not.toHaveBeenCalled();
  });

  it('lets the writer turn a link into plain text before sending', async () => {
    const { box, button, type, sent, fixture } = render(false);
    type('see https://a.example');
    const host = fixture.nativeElement as HTMLElement;
    const make = [...host.querySelectorAll<HTMLButtonElement>('app-link-chips button')].find((b) => b.textContent === 'Make plain text')!;
    make.click();
    fixture.detectChanges();
    expect(box.value).toBe('see https\\://a.example');
    expect(host.querySelector('app-link-chips button')?.textContent).toBe('Make link');
    button.click();
    await fixture.whenStable();
    expect(sent).toHaveBeenCalledWith({ text: 'see https\\://a.example' });
  });
});
