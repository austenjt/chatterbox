import { httpResource } from '@angular/common/http';
import { Component, computed, input } from '@angular/core';
import { Message, Preview, api } from '../../core/api/chat.api';
import { linksIn } from './links';

@Component({
  selector: 'app-link-previews',
  template: `
    @for (p of previews.hasValue() ? previews.value() : []; track p.url) {
      <a [href]="p.url" target="_blank" rel="noopener noreferrer" data-external>
        <small>{{ p.site }}</small>
        <strong>{{ p.title }}</strong>
        @if (p.description) {
          <span>{{ p.description }}</span>
        }
      </a>
    }
  `,
  styles: `
    a { display: grid; gap: .1rem; max-width: 32rem; margin: .35rem 0; padding: .5rem .75rem; border-left: 3px solid var(--cb-link); border-radius: 0 4px 4px 0; background: var(--cb-surface); color: var(--cb-text); text-decoration: none; overflow-wrap: anywhere; }
    a:hover strong { text-decoration: underline; }
    strong { color: var(--cb-link); font-weight: 600; }
    small, span { color: var(--cb-muted); font-size: .85rem; }
  `,
})
export class LinkPreviews {
  readonly message = input.required<Message>();

  /** Asks only when there is a link; the version in the query refetches after an edit. */
  private readonly request = computed(() => {
    const { roomId, id, text, editedAt } = this.message();
    if (!linksIn(text).length) return undefined;
    return { url: api(`/rooms/${roomId}/messages/${id}/previews`), params: { v: editedAt ?? '' } };
  });
  protected readonly previews = httpResource<Preview[]>(() => this.request());
}
