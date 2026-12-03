import { DatePipe } from '@angular/common';
import { Component, ElementRef, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import { RoomsStore } from '../../core/api/rooms.store';
import { ChatMessage, ChatStore } from './chat.store';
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
  private readonly rooms = inject(RoomsStore);
  protected readonly me = computed(() => (this.rooms.me.hasValue() ? this.rooms.me.value().id : ''));
  /** The message being edited or awaiting delete confirmation. */
  protected readonly action = signal<{ id: string; kind: 'edit' | 'delete' } | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly rows = computed(() => toRows(this.store.messages()));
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
        this.store.following.set(true);
      } else if (first !== this.firstId) {
        // Older messages were added above: keep the reader where they were.
        el.scrollTop = el.scrollHeight - el.clientHeight - this.fromBottom;
      }
      this.firstId = first;
      this.lastId = last?.id;
      this.measure();
    });
  }

  protected start(message: ChatMessage, kind: 'edit' | 'delete') {
    this.actionError.set(null);
    this.action.set({ id: message.id, kind });
  }

  protected async save(event: Event, message: ChatMessage, text: string) {
    const key = event as KeyboardEvent;
    if (key.shiftKey || key.isComposing) return;
    event.preventDefault();
    if (!text.trim()) return this.start(message, 'delete');
    await this.finish(this.store.edit(message, text));
  }

  protected remove(message: ChatMessage) {
    return this.finish(this.store.remove(message));
  }

  private async finish(request: Promise<string | null>) {
    if (this.saving()) return;
    const action = this.action();
    this.saving.set(true);
    const error = await request;
    this.saving.set(false);
    // The reader may have moved on to another message meanwhile.
    if (this.action() !== action) return;
    this.actionError.set(error);
    if (!error) this.action.set(null);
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
    this.store.following.set(this.fromBottom < 40);
  }
}
