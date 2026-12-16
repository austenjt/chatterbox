import { Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';

const GUARDED = 'a[data-external], .markdown a[href]';

/**
 * Asks before any link someone posted opens: links in rendered messages (.markdown) and links marked
 * data-external, such as link previews. Angular's [innerHTML] sanitizer drops data- attributes, so
 * message links are found by their container. Clicks, including middle clicks, wait for the reader.
 */
@Component({
  selector: 'app-external-link-guard',
  template: `
    <dialog #dialog aria-labelledby="external-link-title" (close)="closed()">
      <h2 id="external-link-title">Open external link?</h2>
      <p>This link leaves ChatterBox and opens in a new window. Are you sure you want to go to <strong>{{ host() }}</strong>?</p>
      <p class="url">{{ url() }}</p>
      @if (legal()) {
        <p class="legal" id="external-link-legal">
          Links are posted by ChatterBox users. ChatterBox does not control, check or endorse external sites and is not
          responsible for their content, availability, or privacy and security practices. You visit them at your own risk.
          Be careful about entering passwords or personal details.
        </p>
      } @else {
        <button type="button" class="link" (click)="legal.set(true)">Show legal notice</button>
      }
      <div class="actions">
        <button type="button" class="btn secondary" (click)="dialog.close()">Cancel</button>
        <button type="button" class="btn" (click)="open()">Open link</button>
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
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected readonly url = signal('');
  protected readonly host = signal('');
  protected readonly legal = signal(false);

  constructor() {
    const held = (event: MouseEvent) => this.held(event);
    document.addEventListener('click', held, true);
    document.addEventListener('auxclick', held, true);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('click', held, true);
      document.removeEventListener('auxclick', held, true);
    });
  }

  private held(event: MouseEvent) {
    if (event.type === 'auxclick' && event.button !== 1) return;
    const link = (event.target as Element | null)?.closest?.(GUARDED) as HTMLAnchorElement | null;
    if (!link?.href) return;
    event.preventDefault();
    event.stopPropagation();
    this.url.set(link.href);
    this.host.set(URL.canParse(link.href) ? new URL(link.href).host || link.href : link.href);
    this.legal.set(false);
    const dialog = this.dialog().nativeElement;
    if (!dialog.open) dialog.showModal();
  }

  protected open() {
    window.open(this.url(), '_blank', 'noopener,noreferrer');
    this.dialog().nativeElement.close();
  }

  protected closed() {
    this.legal.set(false);
  }
}
