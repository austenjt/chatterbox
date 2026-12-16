import { Component, ElementRef, computed, inject, linkedSignal, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { MyRoom, roomLink } from '../../core/api/chat.api';
import { RoomsStore } from '../../core/api/rooms.store';

export const isSwitcherShortcut = (e: KeyboardEvent) => (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k';

/** Ctrl+K / ⌘K: type part of a room's name and press Enter. */
@Component({
  selector: 'app-room-switcher',
  template: `
    <dialog #dialog aria-label="Jump to room" (pointerdown)="pressedOutside = outside($event)" (click)="clickedBackdrop($event)">
      <input
        #box
        type="search"
        class="search"
        placeholder="Jump to room"
        aria-label="Room name"
        aria-controls="switcher-rooms"
        [attr.aria-activedescendant]="found().length ? 'switch-' + selected() : null"
        (input)="q.set(box.value)"
        (keydown)="key($event)"
      />
      <ul id="switcher-rooms" role="listbox">
        @for (room of found(); track room.id; let i = $index) {
          <li role="option" [id]="'switch-' + i" [attr.aria-selected]="i === selected()" (click)="go(room)">
            {{ room.communityId }}/{{ room.name }}
          </li>
        } @empty {
          <li class="none">No room matches.</li>
        }
      </ul>
    </dialog>
  `,
  styles: `
    dialog { width: min(28rem, 92vw); margin-top: 15vh; padding: .75rem; border: 1px solid var(--cb-border); border-radius: 6px; box-shadow: 0 10px 40px #0005; }
    ul { list-style: none; margin: .5rem 0 0; padding: 0; max-height: 40vh; overflow: auto; }
    li { padding: .45rem .6rem; border-radius: 4px; cursor: pointer; }
    li[aria-selected='true'] { background: var(--cb-accent); color: var(--cb-on-accent); }
    .none { color: var(--cb-muted); cursor: default; }
  `,
})
export class RoomSwitcher {
  private readonly store = inject(RoomsStore);
  private readonly router = inject(Router);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');

  protected readonly q = signal('');
  protected readonly found = computed(() => {
    const q = this.q().trim().toLowerCase();
    return this.store.rooms().filter((r) => `${r.communityId}/${r.name}`.toLowerCase().includes(q));
  });
  protected readonly selected = linkedSignal({ source: this.q, computation: () => 0 });

  open() {
    const dialog = this.dialog().nativeElement;
    if (dialog.open) return;
    this.q.set('');
    this.selected.set(0);
    this.box().nativeElement.value = '';
    dialog.showModal();
    this.box().nativeElement.focus();
  }

  /** Where the last press began, so dragging out of the box (say, while selecting text) does not close it. */
  protected pressedOutside = false;

  /** A click on the dimmed page around a modal dialog lands on the dialog itself, outside its box. */
  protected outside(event: MouseEvent) {
    const dialog = this.dialog().nativeElement;
    if (event.target !== dialog) return false;
    const box = dialog.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    return x < box.left || x > box.right || y < box.top || y > box.bottom;
  }

  protected clickedBackdrop(event: MouseEvent) {
    if (this.pressedOutside && this.outside(event)) this.dialog().nativeElement.close();
    this.pressedOutside = false;
  }

  protected key(event: KeyboardEvent) {
    // A search box would only clear itself on the first Escape.
    if (event.key === 'Escape') {
      event.preventDefault();
      this.dialog().nativeElement.close();
      return;
    }
    const count = this.found().length;
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (step && count) this.selected.update((i) => (i + step + count) % count);
    else if (event.key === 'Enter' && count && !event.isComposing) this.go(this.found()[this.selected()] ?? this.found()[0]);
    else return;
    event.preventDefault();
  }

  protected go(room: MyRoom) {
    this.dialog().nativeElement.close();
    void this.router.navigate(roomLink(room));
  }
}
