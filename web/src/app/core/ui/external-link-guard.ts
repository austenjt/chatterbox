import { Component, DestroyRef, ElementRef, Injectable, effect, inject, signal, viewChild } from '@angular/core';

const GUARDED = 'a[data-external], .markdown a[href]';

/** What the reader is asked to open: a web address, or a file by its name. */
export type OpenRequest = { url: string; file?: undefined } | { file: string; url?: undefined };

/** Asks the reader before something posted opens in a new window. ExternalLinkGuard shows the question. */
@Injectable({ providedIn: 'root' })
export class LinkConfirm {
  readonly asking = signal<OpenRequest | null>(null);
  private answer?: (yes: boolean) => void;

  /** Resolves inside the click on Open, so a window opened right after is not blocked as a pop-up. */
  ask(request: OpenRequest): Promise<boolean> {
    this.answer?.(false);
    this.asking.set(request);
    return new Promise((resolve) => (this.answer = resolve));
  }

  answered(yes: boolean) {
    const answer = this.answer;
    this.answer = undefined;
    this.asking.set(null);
    answer?.(yes);
  }
}

/**
 * Asks before any link someone posted opens: links in rendered messages (.markdown) and links marked
 * data-external, such as link previews. Angular's [innerHTML] sanitizer drops data- attributes, so
 * message links are found by their container. Clicks, including middle clicks, wait for the reader.
 * Files opened in a new window ask through LinkConfirm.
 */
@Component({
  selector: 'app-external-link-guard',
  template: `
    <dialog #dialog aria-labelledby="external-link-title" (close)="closed()">
      @let r = confirm.asking();
      <h2 id="external-link-title">Open external link?</h2>
      @if (r?.file) {
        <p>This file opens outside ChatterBox in a new window. Are you sure you want to open it?</p>
        <p class="url">{{ r?.file }}</p>
      } @else {
        <p>This link leaves ChatterBox and opens in a new window. Are you sure you want to go to <strong>{{ host(r?.url ?? '') }}</strong>?</p>
        <p class="url">{{ r?.url }}</p>
      }
      @if (legal()) {
        <p class="legal">
          Links and files are posted by ChatterBox users. ChatterBox does not control, check or endorse them or external
          sites and is not responsible for their content, availability, or privacy and security practices. You open them
          at your own risk. Be careful about entering passwords or personal details.
        </p>
      } @else {
        <button type="button" class="link" (click)="legal.set(true)">Show legal notice</button>
      }
      <div class="actions">
        <button type="button" class="btn secondary" (click)="dialog.close()">Cancel</button>
        <button type="button" class="btn" (click)="open()">{{ r?.file ? 'Open file' : 'Open link' }}</button>
      </div>
    </dialog>
  `,
  styles: `
    dialog { border: 1px solid var(--cb-border); border-radius: 6px; width: min(28rem, 92vw); padding: 1.25rem; box-shadow: 0 10px 40px #0005; }
    h2 { margin: 0 0 .75rem; font-size: 1.15rem; }
    p { margin: 0 0 .75rem; }
    .url { padding: .4rem .6rem; border-radius: 4px; background: var(--cb-surface); font-family: ui-monospace, monospace; font-size: .85rem; overflow-wrap: anywhere; }
    .legal { font-size: .8rem; color: var(--cb-muted); }
    .actions { display: flex; justify-content: flex-end; gap: .5rem; margin-top: 1rem; }
  `,
})
export class ExternalLinkGuard {
  protected readonly confirm = inject(LinkConfirm);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected readonly legal = signal(false);

  constructor() {
    const held = (event: MouseEvent) => this.held(event);
    document.addEventListener('click', held, true);
    document.addEventListener('auxclick', held, true);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('click', held, true);
      document.removeEventListener('auxclick', held, true);
    });
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.confirm.asking() && !dialog.open) {
        this.legal.set(false);
        dialog.showModal();
      }
    });
  }

  protected host(url: string) {
    return URL.canParse(url) ? new URL(url).host || url : url;
  }

  private held(event: MouseEvent) {
    if (event.type === 'auxclick' && event.button !== 1) return;
    const link = (event.target as Element | null)?.closest?.(GUARDED) as HTMLAnchorElement | null;
    if (!link?.href) return;
    event.preventDefault();
    event.stopPropagation();
    const url = link.href;
    void this.confirm.ask({ url }).then((yes) => yes && window.open(url, '_blank', 'noopener,noreferrer'));
  }

  protected open() {
    this.confirm.answered(true);
    this.dialog().nativeElement.close();
  }

  /** Cancel, Escape, or closed after Open (already answered, so this does nothing). */
  protected closed() {
    this.confirm.answered(false);
  }
}
