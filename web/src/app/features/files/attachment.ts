import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AttachmentInfo, ChatApi, errorText } from '../../core/api/chat.api';
import { LinkConfirm } from '../../core/ui/external-link-guard';
import { ChatStore } from '../chat/chat.store';
import { Clock } from './clock';
import { FileLinks } from './file-links';
import { endingSoon, fileIcon, formatSize, isGone, isImage, opensInBrowser, removedText, timeLeft } from './file-format';

/** A file on a message: a thumbnail or a download card with its countdown, or a placeholder once removed. */
@Component({
  selector: 'app-attachment',
  imports: [DatePipe],
  template: `
    @let a = file();
    @if (gone()) {
      <p class="removed">
        <span aria-hidden="true">🗑️</span> File removed: {{ a.name }} ({{ size() }}). {{ reason() }}.
      </p>
    } @else {
      <div class="file">
        @if (image() && url()) {
          <button type="button" class="thumb" (click)="open()" [attr.aria-label]="'Open ' + a.name">
            <img [src]="url()" [alt]="a.name" loading="lazy" (error)="relink()" />
          </button>
        } @else {
          <div class="card">
            <span class="icon" aria-hidden="true">{{ icon() }}</span>
            <span class="name">{{ a.name }}</span>
            <small>{{ size() }}</small>
          </div>
        }
        <p class="meta">
          @if (!pending()) {
            @if (openable()) {
              <button type="button" class="link" [disabled]="busy()" (click)="open()" title="Opens in a new tab">Open in browser</button>
            }
            <button type="button" class="link" [disabled]="busy()" (click)="download()">Download</button>
          }
          <button
            type="button"
            class="left"
            [class.soon]="soon()"
            [title]="'Expires ' + (a.expiresAt | date: 'EEEE, MMM d, y, h:mm a')"
            [attr.aria-expanded]="exact()"
            (click)="exact.set(!exact())"
          >
            ⏳ Expires {{ exact() ? 'on ' + (a.expiresAt | date: 'MMM d, h:mm a') : left() }}
          </button>
          @if (canRemove() && !pending()) {
            @if (confirming()) {
              Remove this file for everyone?
              <button type="button" class="link" [disabled]="busy()" (click)="remove()">Remove</button>
              <button type="button" class="link" (click)="confirming.set(false)">Keep</button>
            } @else {
              <button type="button" class="link" (click)="confirming.set(true)">Remove file</button>
            }
          }
        </p>
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; margin: .3rem 0; }
    .file { display: grid; gap: .2rem; justify-items: start; }
    .thumb { padding: 0; border: 1px solid var(--cb-border); border-radius: 6px; background: var(--cb-surface); cursor: zoom-in; overflow: hidden; line-height: 0; }
    img { display: block; max-width: min(320px, 100%); max-height: 240px; object-fit: contain; }
    .card { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: .6rem; align-items: center; max-width: 22rem; padding: .5rem .75rem; border: 1px solid var(--cb-border); border-radius: 6px; background: var(--cb-surface); }
    .icon { grid-row: span 2; font-size: 1.5rem; }
    .name { font-weight: 600; overflow-wrap: anywhere; }
    small { color: var(--cb-muted); }
    .meta { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; margin: 0; font-size: .75rem; color: var(--cb-muted); }
    .left { font: inherit; padding: .05rem .45rem; border: 1px solid var(--cb-border); border-radius: 999px; background: var(--cb-surface); color: var(--cb-muted); cursor: pointer; }
    .left.soon { color: var(--cb-mention); border-color: var(--cb-mention); background: var(--cb-mention-bg); font-weight: 600; }
    .removed { margin: 0; padding: .35rem .6rem; max-width: 32rem; border: 1px dashed var(--cb-border); border-radius: 6px; color: var(--cb-muted); font-size: .85rem; font-style: italic; }
    .error { margin: 0; font-size: .8rem; }
  `,
})
export class AttachmentView {
  readonly file = input.required<AttachmentInfo>();
  readonly roomId = input.required<string>();
  /** Still being sent: nothing to download yet. */
  readonly pending = input(false);
  readonly canRemove = input(false);

  private readonly chat = inject(ChatApi);
  private readonly links = inject(FileLinks);
  private readonly confirm = inject(LinkConfirm);
  private readonly clock = inject(Clock);
  private readonly messages = inject(ChatStore, { optional: true });

  protected readonly remaining = computed(() => Date.parse(this.file().expiresAt) - this.clock.now());
  /** The server removes files a little after their time; the chat shows them removed on time. */
  protected readonly gone = computed(() => isGone(this.file(), this.clock.now()));
  protected readonly left = computed(() => timeLeft(this.remaining()));
  protected readonly soon = computed(() => endingSoon(this.remaining()));
  protected readonly reason = computed(() => (this.file().removedAt ? removedText(this.file()) : 'Expired'));
  protected readonly size = computed(() => formatSize(this.file().size));
  protected readonly icon = computed(() => fileIcon(this.file().contentType));
  protected readonly image = computed(() => isImage(this.file().contentType));
  protected readonly openable = computed(() => opensInBrowser(this.file().contentType));
  protected readonly url = signal<string | null>(null);
  protected readonly exact = signal(false);
  protected readonly confirming = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const { id } = this.file();
      if (!this.image() || this.pending() || this.gone()) return;
      void this.links.get(this.roomId(), id, 'open').then(
        (url) => this.file().id === id && this.url.set(url),
        () => undefined,
      );
    });
  }

  /** A link that stopped working (it ran out, or the file went): ask once more. */
  protected relink() {
    const { id } = this.file();
    this.links.forget(id);
    this.url.set(null);
    if (!this.gone()) void this.links.get(this.roomId(), id, 'open').then((url) => this.url.set(url), () => undefined);
  }

  protected async open() {
    // Asked first; the answer arrives inside the click on Open file.
    if (!(await this.confirm.ask({ file: this.file().name }))) return;
    // Opened now, while that click still counts, so the browser does not treat it as a pop-up.
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    await this.withLink('open', (url) => (tab ? (tab.location.href = url) : window.open(url, '_blank', 'noopener')));
    if (this.error()) tab?.close();
  }

  protected download() {
    // The file is stored to download, not to show, so following the link saves it.
    return this.withLink('download', (url) => {
      const a = document.createElement('a');
      a.href = url;
      a.rel = 'noopener';
      a.click();
    });
  }

  protected async remove() {
    this.busy.set(true);
    this.error.set(null);
    try {
      const message = await firstValueFrom(this.chat.removeFile(this.roomId(), this.file().id));
      this.links.forget(this.file().id);
      if (message) this.messages?.apply(message);
      this.confirming.set(false);
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.busy.set(false);
    }
  }

  private async withLink(mode: 'open' | 'download', use: (url: string) => void) {
    this.busy.set(true);
    this.error.set(null);
    try {
      use(await this.links.get(this.roomId(), this.file().id, mode));
    } catch (err) {
      this.error.set(errorText(err));
    } finally {
      this.busy.set(false);
    }
  }
}
