import { HttpEventType } from '@angular/common/http';
import { Component, ElementRef, computed, inject, input, linkedSignal, output, signal, viewChild } from '@angular/core';
import { firstValueFrom, last, tap } from 'rxjs';
import { AttachmentInfo, ChatApi, Lifetime, Member, RoomFiles, errorText } from '../../core/api/chat.api';
import { ACCEPT, LIFETIMES, MAX_FILE_BYTES, formatSize } from '../files/file-format';
import { stripJpegMetadata } from '../files/strip-metadata';
import { touchOnly } from '../../shared/touch';
import { EmojiPicker } from './emoji-picker';
import { LinkChips } from './link-chips';
import { mentionAt, suggest } from './mention';

const MAX_BYTES = 4096;
const LIFETIME_KEY = 'cb-file-lifetime';
const savedLifetime = (): Lifetime => {
  const saved = localStorage.getItem(LIFETIME_KEY);
  return LIFETIMES.some((l) => l.value === saved) ? (saved as Lifetime) : '7d';
};

export interface Outgoing {
  text: string;
  attachment?: AttachmentInfo;
}

@Component({
  selector: 'app-composer',
  imports: [EmojiPicker, LinkChips],
  host: { '(dragover)': 'dragOver($event)', '(drop)': 'dropped($event)' },
  template: `
    @if (file(); as f) {
      <div class="file" role="group" aria-label="Attached file">
        <span class="chip">
          <span aria-hidden="true">📎</span>
          <span class="name">{{ f.name }}</span>
          <small>{{ size(f.size) }}</small>
          <button type="button" class="link" aria-label="Remove attached file" [disabled]="uploading()" (click)="clearFile()">✕</button>
        </span>
        <label>
          Expires after
          <select [value]="lifetime()" [disabled]="uploading()" (change)="setLifetime($any($event.target).value)">
            @for (l of lifetimes; track l.value) {
              <option [value]="l.value" [selected]="l.value === lifetime()">{{ l.label }}</option>
            }
          </select>
        </label>
        @if (progress() !== null) {
          <progress max="100" [value]="progress()" aria-label="Upload progress"></progress>
        }
        @if (fileError()) {
          <p class="over" role="alert">{{ fileError() }}</p>
        } @else if (space(); as s) {
          <p>Room space: {{ size(s.used) }} of {{ size(s.quota) }} used.</p>
        }
      </div>
    }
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
      (paste)="pasted($event)"
    ></textarea>
    @if (attachmentsAllowed()) {
      <input #picker type="file" hidden [accept]="acceptTypes" (change)="picked($event)" />
      <button
        type="button"
        class="attach"
        title="Attach a file (up to 10 MB)"
        aria-label="Attach a file"
        [disabled]="disabled() || uploading()"
        (mousedown)="$event.preventDefault()"
        (click)="picker.click()"
      >📎</button>
    }
    <app-emoji-picker [disabled]="disabled()" (picked)="insert($event)" />
    <button type="button" class="btn send" [disabled]="!sendable()" (mousedown)="$event.preventDefault()" (click)="submit()">
      {{ uploading() ? 'Uploading…' : 'Send' }}
    </button>
    </div>
    <app-link-chips [text]="text()" (changed)="replace($event)" />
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
    .attach { align-self: stretch; padding: 0 .5rem; font-size: 1.1rem; background: none; border: 1px solid var(--cb-input-border); border-radius: 4px; cursor: pointer; }
    .attach:disabled { opacity: .5; cursor: default; }
    .file { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem .75rem; margin-bottom: .4rem; font-size: .85rem; }
    .file p { flex-basis: 100%; margin: 0; }
    .chip { display: inline-flex; align-items: center; gap: .4rem; max-width: 100%; padding: .2rem .6rem; border: 1px solid var(--cb-border); border-radius: 999px; background: var(--cb-surface); }
    .chip .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 16rem; }
    select { font: inherit; padding: .1rem .3rem; border: 1px solid var(--cb-input-border); border-radius: 4px; background: var(--cb-bg); color: inherit; }
    progress { flex: 1; min-width: 8rem; }
  `,
})
export class Composer {
  readonly disabled = input(false);
  readonly members = input<Member[]>([]);
  /** Where files are uploaded; without it nothing can be attached. */
  readonly roomId = input<string>('');
  readonly attachmentsAllowed = input(true);
  readonly send = output<Outgoing>();
  /** Up arrow in an empty box. */
  readonly editLast = output<void>();
  /** The reader started a mention: a good moment to refresh the member list. */
  readonly mentioning = output<void>();

  protected readonly touch = touchOnly();
  protected readonly text = signal('');
  protected readonly tooLong = computed(() => new TextEncoder().encode(this.text()).length > MAX_BYTES);
  protected readonly acceptTypes = ACCEPT;
  protected readonly lifetimes = LIFETIMES;
  protected readonly size = formatSize;
  protected readonly file = signal<File | null>(null);
  protected readonly lifetime = signal<Lifetime>(savedLifetime());
  protected readonly progress = signal<number | null>(null);
  protected readonly uploading = computed(() => this.progress() !== null);
  protected readonly fileError = signal<string | null>(null);
  protected readonly space = signal<RoomFiles | null>(null);
  protected readonly sendable = computed(
    () =>
      !this.disabled() &&
      !this.tooLong() &&
      !this.uploading() &&
      (this.file() ? !this.fileError() : !!this.text().trim()),
  );
  private readonly chat = inject(ChatApi);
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

  /** Swaps in a new draft, keeping the caret near where it was. */
  protected replace(value: string) {
    const el = this.box().nativeElement;
    const caret = el.selectionStart + (value.length - el.value.length);
    el.value = value;
    el.setSelectionRange(caret, caret);
    this.text.set(value);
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

  protected picked(event: Event) {
    const el = event.target as HTMLInputElement;
    const chosen = el.files?.[0];
    el.value = '';
    if (chosen) this.attach(chosen);
  }

  protected pasted(event: ClipboardEvent) {
    const pastedFile = event.clipboardData?.files?.[0];
    if (!pastedFile || !this.canAttach()) return;
    event.preventDefault();
    this.attach(pastedFile);
  }

  protected dragOver(event: DragEvent) {
    if (this.canAttach() && event.dataTransfer?.types.includes('Files')) event.preventDefault();
  }

  protected dropped(event: DragEvent) {
    const droppedFile = event.dataTransfer?.files?.[0];
    if (!droppedFile || !this.canAttach()) return;
    event.preventDefault();
    this.attach(droppedFile);
  }

  protected setLifetime(value: Lifetime) {
    this.lifetime.set(value);
    localStorage.setItem(LIFETIME_KEY, value);
  }

  protected clearFile() {
    this.file.set(null);
    this.fileError.set(null);
    this.space.set(null);
  }

  private canAttach() {
    return this.attachmentsAllowed() && !!this.roomId() && !this.disabled() && !this.uploading();
  }

  /** Checks what can be checked here; the server checks everything again. */
  private attach(chosen: File) {
    this.file.set(chosen);
    this.space.set(null);
    const ext = /\.([a-z0-9]{1,5})$/i.exec(chosen.name)?.[1].toLowerCase();
    if (!ext || !ACCEPT.split(',').includes(`.${ext}`)) {
      this.fileError.set('That kind of file cannot be attached. Images, PDF, text, Office documents, MP3 and M4A audio, and ZIP files can.');
      return;
    }
    if (chosen.size > MAX_FILE_BYTES) {
      this.fileError.set(`Files are limited to 10 MB. This one is ${formatSize(chosen.size)}.`);
      return;
    }
    this.fileError.set(null);
    const roomId = this.roomId();
    firstValueFrom(this.chat.roomFiles(roomId)).then(
      (space) => {
        if (this.file() !== chosen) return;
        this.space.set(space);
        if (space.used + chosen.size > space.quota) {
          this.fileError.set(`Not enough space left in this room: ${formatSize(space.used)} of ${formatSize(space.quota)} is used.`);
        }
      },
      () => undefined,
    );
    this.box().nativeElement.focus();
  }

  protected async submit() {
    if (!this.sendable()) return;
    const chosen = this.file();
    let attachment: AttachmentInfo | undefined;
    if (chosen) {
      this.progress.set(0);
      try {
        const body = await stripJpegMetadata(chosen);
        const done = await firstValueFrom(
          this.chat.upload(this.roomId(), body, chosen.name, this.lifetime()).pipe(
            tap((e) => {
              if (e.type === HttpEventType.UploadProgress && e.total) this.progress.set(Math.round((100 * e.loaded) / e.total));
            }),
            last(),
          ),
        );
        if (done.type !== HttpEventType.Response || !done.body) throw new Error('upload');
        const { id, name, size, contentType, expiresAt } = done.body;
        attachment = { id, name, size, contentType, expiresAt };
      } catch (err) {
        this.fileError.set(errorText(err));
        return;
      } finally {
        this.progress.set(null);
      }
      this.clearFile();
    }
    this.send.emit({ text: this.text(), ...(attachment ? { attachment } : {}) });
    this.text.set('');
    this.box().nativeElement.value = '';
    this.mention.set(null);
  }
}
