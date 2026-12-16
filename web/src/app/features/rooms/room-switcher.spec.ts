import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { RoomsStore } from '../../core/api/rooms.store';
import { RoomSwitcher } from './room-switcher';

function setup() {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: RoomsStore, useValue: { rooms: signal([]) } }],
  });
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  const fixture = TestBed.createComponent(RoomSwitcher);
  fixture.detectChanges();
  const dialog = (fixture.nativeElement as HTMLElement).querySelector('dialog')!;
  // The popup's box on screen, from (100, 100) to (300, 200).
  dialog.getBoundingClientRect = () => ({ left: 100, top: 100, right: 300, bottom: 200 }) as DOMRect;
  fixture.componentInstance.open();
  const close = vi.spyOn(dialog, 'close');
  const press = (target: Element, x: number, y: number) => {
    const at = { bubbles: true, clientX: x, clientY: y };
    target.dispatchEvent(new PointerEvent('pointerdown', at));
    target.dispatchEvent(new MouseEvent('click', at));
  };
  return { dialog, close, press };
}

describe('RoomSwitcher', () => {
  it('closes when the user clicks outside the popup', () => {
    const { dialog, close, press } = setup();
    press(dialog, 20, 20);
    expect(close).toHaveBeenCalled();
  });

  it('stays open for clicks inside the popup', () => {
    const { dialog, close, press } = setup();
    press(dialog, 150, 150);
    press(dialog.querySelector('input')!, 150, 120);
    expect(close).not.toHaveBeenCalled();
  });

  it('stays open when a press starts inside and is released outside, such as selecting text', () => {
    const { dialog, close } = setup();
    dialog.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 150, clientY: 150 }));
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 20, clientY: 20 }));
    expect(close).not.toHaveBeenCalled();
  });
});
