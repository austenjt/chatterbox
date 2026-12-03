import { DatePipe } from '@angular/common';
import { Component, ElementRef, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import { ChatStore } from './chat.store';
import { toRows } from './grouping';
import { MarkdownPipe } from './markdown';

@Component({
  selector: 'app-message-list',
  imports: [DatePipe, MarkdownPipe],
  templateUrl: './message-list.html',
  styleUrl: './message-list.scss',
})
export class MessageList {
  protected readonly store = inject(ChatStore);
  protected readonly rows = computed(() => toRows(this.store.messages()));
  /** Following the newest message; false once the reader scrolls up. */
  protected readonly atBottom = signal(true);

  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private fromBottom = 0;
  private firstId?: string;
  private lastId?: string;

  constructor() {
    afterRenderEffect(() => {
      const messages = this.store.messages();
      const el = this.scroller().nativeElement;
      const first = messages[0]?.id;
      const last = messages.at(-1);
      const sentNow = last?.status === 'sending' && last.id !== this.lastId;
      if (sentNow || this.fromBottom < 40) {
        el.scrollTop = el.scrollHeight;
        this.atBottom.set(true);
      } else if (first !== this.firstId) {
        // Older messages were added above: keep the reader where they were.
        el.scrollTop = el.scrollHeight - el.clientHeight - this.fromBottom;
      }
      this.firstId = first;
      this.lastId = last?.id;
      this.measure();
    });
  }

  protected scrolled() {
    this.measure();
    if (this.scroller().nativeElement.scrollTop < 80 && !this.store.error()) void this.store.loadOlder();
  }

  protected jumpToLatest() {
    const el = this.scroller().nativeElement;
    el.scrollTop = el.scrollHeight;
    this.measure();
  }

  private measure() {
    const el = this.scroller().nativeElement;
    this.fromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    this.atBottom.set(this.fromBottom < 40);
  }
}
