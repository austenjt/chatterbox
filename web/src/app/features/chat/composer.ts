import { Component, ElementRef, computed, input, linkedSignal, output, signal, viewChild } from '@angular/core';
import { Member } from '../../core/api/chat.api';
import { touchOnly } from '../../shared/touch';
import { EmojiPicker } from './emoji-picker';
import { mentionAt, suggest } from './mention';

const MAX_BYTES = 4096;

@Component({
  selector: 'app-composer',
  imports: [EmojiPicker],
  template: `
    @if (suggestions().length) {
      <ul id="mentions" role="listbox" aria-label="Mention a member">
        @for (member of suggestions(); track member.id; let i = $index) {
          <li
            role="option"
            [id]="'mention-' + i"
            [attr.aria-selected]="i === selected()"
            (mousedown)="$event.preventDefault()"
            (click)="accept(member)"
          >
            {{ member.displayName }} <small>&#64;{{ member.username }}</small>
          </li>
        }
      </ul>
    }
    <div class="row">
    <textarea
      #box
      rows="2"
      aria-label="Message"
      aria-controls="mentions"
      [attr.aria-activedescendant]="suggestions().length ? 'mention-' + selected() : null"
      placeholder="Write a message"
      [value]="text()"
      [disabled]="disabled()"
      (input)="typed()"
      (click)="locate()"
      (keyup)="moved($event)"
      (blur)="mention.set(null)"
      (keydown)="key($event)"
    ></textarea>
    <app-emoji-picker [disabled]="disabled()" (picked)="insert($event)" />
    <button type="button" class="btn send" [disabled]="!sendable()" (mousedown)="$event.preventDefault()" (click)="submit()">Send</button>
    </div>
    <p [class.over]="tooLong()">
      @if (tooLong()) { Message is over 4 KB. }
      @else if (touch) { Markdown and :emoji: codes work. }
      @else { Markdown and :emoji: codes work. Enter sends, Shift+Enter adds a line, ↑ edits your last message. }
    </p>
  `,
  styles: `
    :host { display: block; position: relative; }
    .row { display: flex; gap: .5rem; align-items: flex-start; }
    .send { align-self: stretch; }
    textarea { display: block; flex: 1; min-width: 0; resize: vertical; max-height: 40vh; padding: .55rem .7rem; font: inherit; border: 1px solid var(--cb-input-border); border-radius: 4px; background: var(--cb-bg); color: inherit; }
    p { margin: .25rem 0 0; font-size: .75rem; color: var(--cb-muted); }
    .over { color: var(--cb-danger); }
    ul { position: absolute; bottom: 100%; left: 0; min-width: 240px; margin: 0 0 .25rem; padding: .25rem 0; list-style: none; background: var(--cb-bg); border: 1px solid var(--cb-input-border); border-radius: 4px; box-shadow: 0 4px 12px #0003; z-index: 5; }
    li { padding: .25rem .75rem; cursor: pointer; }
    li[aria-selected='true'] { background: var(--cb-hover); }
    small { color: var(--cb-muted); }
  `,
})
export class Composer {
  readonly disabled = input(false);
  readonly members = input<Member[]>([]);
  readonly send = output<string>();
  /** Up arrow in an empty box. */
  readonly editLast = output<void>();
  /** The reader started a mention: a good moment to refresh the member list. */
  readonly mentioning = output<void>();

  protected readonly touch = touchOnly();
  protected readonly text = signal('');
  protected readonly tooLong = computed(() => new TextEncoder().encode(this.text()).length > MAX_BYTES);
  protected readonly sendable = computed(() => !this.disabled() && !this.tooLong() && !!this.text().trim());
  protected readonly mention = signal<ReturnType<typeof mentionAt>>(null);
  protected readonly suggestions = computed(() => {
    const at = this.mention();
    return at ? suggest(this.members(), at.query) : [];
  });
  protected readonly selected = linkedSignal({ source: () => this.mention()?.query, computation: () => 0 });

  private readonly box = viewChild.required<ElementRef<HTMLTextAreaElement>>('box');

  protected typed() {
    this.text.set(this.box().nativeElement.value);
    this.locate();
  }

  protected locate() {
    const { value, selectionStart } = this.box().nativeElement;
    const next = mentionAt(value, selectionStart);
    const previous = this.mention();
    if (next && !previous) this.mentioning.emit();
    if (next?.start !== previous?.start || next?.query !== previous?.query) this.mention.set(next);
  }

  protected moved(event: KeyboardEvent) {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) this.locate();
  }

  protected insert(emoji: string) {
    const el = this.box().nativeElement;
    el.setRangeText(emoji, el.selectionStart, el.selectionEnd, 'end');
    this.text.set(el.value);
    el.focus();
  }

  protected accept(member: Member) {
    const at = this.mention()!;
    const el = this.box().nativeElement;
    el.setRangeText(`@${member.username} `, at.start, el.selectionStart, 'end');
    this.text.set(el.value);
    this.mention.set(null);
    el.focus();
  }

  protected key(event: KeyboardEvent) {
    // Keys also drive input-method composition (for example Japanese), which must be left alone.
    if (event.isComposing) return;
    const found = this.suggestions();
    if (found.length) {
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      if (step) this.selected.update((i) => (i + step + found.length) % found.length);
      else if (event.key === 'Escape') this.mention.set(null);
      else if (event.key === 'Tab' || (event.key === 'Enter' && !event.shiftKey)) this.accept(found[this.selected()] ?? found[0]);
      else return;
      event.preventDefault();
      return;
    }
    if (event.key === 'ArrowUp' && !this.text()) {
      event.preventDefault();
      this.editLast.emit();
      return;
    }
    if (event.key !== 'Enter' || event.shiftKey || this.touch) return;
    event.preventDefault();
    this.submit();
  }

  protected submit() {
    if (!this.sendable()) return;
    this.send.emit(this.text());
    this.text.set('');
    this.box().nativeElement.value = '';
    this.mention.set(null);
  }
}
