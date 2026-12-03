import { Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { EMOJI } from './emoji';

@Component({
  selector: 'app-emoji-picker',
  template: `
    <button type="button" class="toggle" aria-label="Insert emoji" [attr.aria-expanded]="open()" [disabled]="disabled()" (click)="toggle()">😊</button>
    @if (open()) {
      <div class="panel" role="dialog" aria-label="Emoji">
        <input type="search" aria-label="Search emoji" placeholder="Search emoji" (input)="q.set($any($event.target).value)" />
        <div class="grid">
          @for (e of found(); track e[0]) {
            <button type="button" [title]="':' + e[0] + ':'" [attr.aria-label]="e[0]" (click)="pick(e[1])">{{ e[1] }}</button>
          } @empty {
            <p>No emoji found.</p>
          }
        </div>
      </div>
    }
  `,
  styles: `
    :host { position: relative; }
    button { background: none; border: 0; cursor: pointer; font-size: 1.25rem; border-radius: 4px; padding: .3rem; color: inherit; }
    .toggle { border: 1px solid var(--cb-input-border); padding: .35rem .55rem; }
    .panel { position: absolute; right: 0; bottom: calc(100% + .4rem); z-index: 6; width: min(18rem, 80vw); padding: .5rem; background: var(--cb-bg); border: 1px solid var(--cb-input-border); border-radius: 6px; box-shadow: 0 8px 24px #0004; }
    input { width: 100%; margin-bottom: .4rem; padding: .35rem .5rem; font: inherit; background: var(--cb-bg); color: inherit; border: 1px solid var(--cb-input-border); border-radius: 4px; }
    .grid { display: grid; grid-template-columns: repeat(7, 1fr); max-height: 12rem; overflow: auto; }
    .grid button:hover { background: var(--cb-hover); }
    p { grid-column: 1 / -1; margin: .5rem; color: var(--cb-muted); }
  `,
  host: {
    '(document:click)': 'outside($event)',
    '(keydown.escape)': 'open.set(false)',
  },
})
export class EmojiPicker {
  readonly disabled = input(false);
  readonly picked = output<string>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly open = signal(false);
  protected readonly q = signal('');
  protected readonly found = computed(() => {
    const q = this.q().trim().toLowerCase();
    return [...EMOJI].filter(([name]) => name.includes(q));
  });

  protected toggle() {
    this.q.set('');
    this.open.update((o) => !o);
  }

  protected pick(emoji: string) {
    this.open.set(false);
    this.picked.emit(emoji);
  }

  protected outside(event: Event) {
    // The path is fixed at dispatch, so it still holds a button the click itself removed.
    if (!event.composedPath().includes(this.element.nativeElement)) this.open.set(false);
  }
}
