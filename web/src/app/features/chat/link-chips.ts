import { Component, computed, input, output } from '@angular/core';
import { DraftLink, draftLinks, toggleLink } from './links';

/** Lists the links in a draft so the writer can turn any of them into plain text, and back. */
@Component({
  selector: 'app-link-chips',
  template: `
    @if (links().length) {
      <ul aria-label="Links in this message">
        @for (l of links(); track l.start) {
          <li [class.plain]="l.plain" [title]="l.plain ? 'Shown as plain text' : 'Shown as a link'">
            <span aria-hidden="true">{{ l.plain ? '🔤' : '🔗' }}</span>
            <span class="url">{{ l.url }}</span>
            <button
              type="button"
              class="link"
              [attr.aria-label]="(l.plain ? 'Make a link again: ' : 'Make plain text: ') + l.url"
              (mousedown)="$event.preventDefault()"
              (click)="toggle(l)"
            >{{ l.plain ? 'Make link' : 'Make plain text' }}</button>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    ul { display: flex; flex-wrap: wrap; gap: .3rem; margin: .3rem 0 0; padding: 0; list-style: none; font-size: .8rem; }
    li { display: inline-flex; align-items: center; gap: .35rem; max-width: 100%; padding: .1rem .55rem; border: 1px solid var(--cb-border); border-radius: 999px; background: var(--cb-surface); }
    li.plain .url { color: var(--cb-muted); }
    .url { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 18rem; color: var(--cb-link); }
    button { font-size: .75rem; }
    /* Shown on hover or keyboard focus; always shown where there is no hover. */
    @media (hover: hover) {
      li:not(:hover):not(:focus-within) button { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    }
  `,
})
export class LinkChips {
  readonly text = input.required<string>();
  readonly changed = output<string>();
  protected readonly links = computed(() => draftLinks(this.text()));

  protected toggle(link: DraftLink) {
    this.changed.emit(toggleLink(this.text(), link));
  }
}
