import { DatePipe } from '@angular/common';
import { Component, DestroyRef, ElementRef, afterNextRender, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import { avatarColor } from '../../shared/avatar';
import { touchOnly } from '../../shared/touch';
import { LinkPreviews } from './link-previews';
import { LinkChips } from './link-chips';
import { AttachmentView } from '../files/attachment';
import { ChatApi, errorText } from '../../core/api/chat.api';
import { RoomsStore } from '../../core/api/rooms.store';
import { firstValueFrom } from 'rxjs';
import { ChatMessage, ChatStore } from './chat.store';
import { toRows } from './grouping';
import { MarkdownPipe } from './markdown';

@Component({
  selector: 'app-message-list',
  imports: [DatePipe, MarkdownPipe, LinkPreviews, LinkChips, AttachmentView],
  templateUrl: './message-list.html',
  styleUrl: './message-list.scss',
})
export class MessageList {
  protected readonly store = inject(ChatStore);
  private readonly rooms = inject(RoomsStore);
  private readonly chat = inject(ChatApi);
  protected readonly color = avatarColor;
  protected readonly touch = touchOnly();
  private readonly log = viewChild.required<ElementRef<HTMLElement>>('log');
  private readonly draft = viewChild<ElementRef<HTMLElement>>('draft');
  protected readonly me = computed(() => (this.rooms.me.hasValue() ? this.rooms.me.value().id : ''));
  /** The message being edited, reported or awaiting delete confirmation. */
  protected readonly action = signal<{ id: string; kind: 'edit' | 'delete' | 'report' } | null>(null);
  /** Messages reported since the room was opened. */
  protected readonly reported = signal<ReadonlySet<string>>(new Set());
  protected readonly actionError = signal<string | null>(null);
  protected readonly saving = signal(false);
  /** The text in the edit box, for its link list. */
  protected readonly draftText = signal('');
  protected readonly rows = computed(() => toRows(this.store.messages()));
  /** Whether the reader owns or moderates this room; the server decides what they may actually delete. */
  protected readonly moderates = computed(() => {
    const roomId = this.store.messages()[0]?.roomId;
    const role = roomId ? this.rooms.find(roomId)?.role : undefined;
    return role === 'owner' || role === 'moderator';
  });
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private fromBottom = 0;
  private firstId?: string;
  private lastId?: string;

  constructor() {
    const destroyed = inject(DestroyRef);
    // Content such as link previews can grow after rendering; stay with the newest message.
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => {
        if (this.store.following()) this.jumpToLatest();
      });
      observer.observe(this.log().nativeElement);
      destroyed.onDestroy(() => observer.disconnect());
    });
    afterRenderEffect(() => this.draft()?.nativeElement.focus());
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

  /** Opens the reader's newest message for editing. */
  editLast() {
    const last = this.store
      .messages()
      .filter((m) => m.userId === this.me() && !m.status && !m.deletedAt)
      .at(-1);
    if (last) this.start(last, 'edit');
  }

  protected start(message: ChatMessage, kind: 'edit' | 'delete' | 'report') {
    this.actionError.set(null);
    this.draftText.set(message.text);
    this.action.set({ id: message.id, kind });
  }

  protected async save(event: Event, message: ChatMessage, text: string) {
    const key = event as KeyboardEvent;
    // From the keyboard, not the Save button: leave new lines alone.
    if (event.type === 'keydown' && (key.shiftKey || key.isComposing || this.touch)) return;
    event.preventDefault();
    if (!text.trim()) return this.start(message, 'delete');
    await this.finish(this.store.edit(message, text));
  }

  protected remove(message: ChatMessage) {
    return this.finish(this.store.remove(message));
  }

  protected async report(event: Event, message: ChatMessage, reason: string) {
    event.preventDefault();
    if (!reason.trim()) return;
    const sent = firstValueFrom(this.chat.report(message.roomId, message.id, reason)).then(
      () => {
        this.reported.update((ids) => new Set(ids).add(message.id));
        return null;
      },
      (err) => errorText(err),
    );
    await this.finish(sent);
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
