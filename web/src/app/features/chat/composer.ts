import { Component, computed, input, output, signal } from '@angular/core';

const MAX_BYTES = 4096;

@Component({
  selector: 'app-composer',
  template: `
    <textarea
      rows="2"
      aria-label="Message"
      placeholder="Write a message"
      [value]="text()"
      [disabled]="disabled()"
      (input)="text.set($any($event.target).value)"
      (keydown.enter)="enter($any($event))"
    ></textarea>
    <p [class.over]="tooLong()">
      @if (tooLong()) { Message is over 4 KB. } @else { Markdown supported. Enter sends, Shift+Enter adds a line. }
    </p>
  `,
  styles: `
    textarea { display: block; width: 100%; resize: vertical; max-height: 40vh; padding: .5rem .6rem; font: inherit; border: 1px solid #c8d1d4; border-radius: 3px; }
    p { margin: .25rem 0 0; font-size: .75rem; color: var(--cb-muted); }
    .over { color: #b3261e; }
  `,
})
export class Composer {
  readonly disabled = input(false);
  readonly send = output<string>();

  protected readonly text = signal('');
  protected readonly tooLong = computed(() => new TextEncoder().encode(this.text()).length > MAX_BYTES);

  protected enter(event: KeyboardEvent) {
    // Enter also confirms input-method composition (for example Japanese), which must not send.
    if (event.shiftKey || event.isComposing) return;
    event.preventDefault();
    if (this.disabled() || this.tooLong() || !this.text().trim()) return;
    this.send.emit(this.text());
    this.text.set('');
  }
}
