import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { HubConnection, HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { Subject } from 'rxjs';
import { Message, ReadState, api } from '../api/chat.api';
import { AuthService } from '../auth/auth.service';

const retryDelay = (attempt: number) => Math.min(1000 * 2 ** attempt, 30_000);
/** A tab hidden at least this long may have slept and missed updates. */
const AWAY_MS = 60_000;

/** The live connection. Provided by the shell, so it closes with the session. */
@Injectable()
export class SignalRService {
  private readonly auth = inject(AuthService);
  private connection?: HubConnection;
  private retry?: ReturnType<typeof setTimeout>;
  private closed = false;

  readonly state = signal<'connecting' | 'online' | 'offline'>('connecting');
  readonly messageCreated$ = new Subject<Message>();
  /** Edits and deletions of existing messages. */
  readonly messageChanged$ = new Subject<Message>();
  readonly unread$ = new Subject<ReadState>();
  /** The signed-in user was removed from a room or given another role in it. */
  readonly membership$ = new Subject<{ roomId: string }>();
  /** A room's details, such as its topic, or its members changed. */
  readonly roomUpdated$ = new Subject<{ roomId: string }>();
  /** A room the signed-in user was in has been deleted. */
  readonly roomClosed$ = new Subject<{ roomId: string }>();
  /** Emits whenever messages may have been missed and should be fetched. */
  readonly resync$ = new Subject<void>();

  constructor() {
    const online = () => this.resync$.next();
    window.addEventListener('online', online);
    // A sleeping computer or background tab can drop events without the connection noticing.
    let hiddenAt = document.hidden ? Date.now() : 0;
    const visibility = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt >= AWAY_MS) this.resync$.next();
    };
    document.addEventListener('visibilitychange', visibility);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('online', online);
      document.removeEventListener('visibilitychange', visibility);
      this.closed = true;
      clearTimeout(this.retry);
      void this.connection?.stop();
    });
  }

  start(userId: string) {
    if (this.connection) return;
    const connection = new HubConnectionBuilder()
      // The client appends /negotiate, then connects to SignalR with the token that returns.
      .withUrl(api(`/signalr/${encodeURIComponent(userId)}`), {
        accessTokenFactory: async () => (await this.auth.getToken()) ?? '',
        withCredentials: false,
      })
      .withAutomaticReconnect({ nextRetryDelayInMilliseconds: (c) => retryDelay(c.previousRetryCount) })
      .configureLogging(LogLevel.Warning)
      .build();
    connection.on('message.created', (message: Message) => this.messageCreated$.next(message));
    for (const event of ['message.updated', 'message.deleted']) {
      connection.on(event, (message: Message) => this.messageChanged$.next(message));
    }
    connection.on('membership.changed', (change: { roomId: string }) => this.membership$.next(change));
    connection.on('room.updated', (change: { roomId: string }) => this.roomUpdated$.next(change));
    connection.on('room.closed', (change: { roomId: string }) => this.roomClosed$.next(change));
    connection.on('unread.updated', (state: ReadState) => this.unread$.next(state));
    connection.onreconnecting(() => this.state.set('offline'));
    connection.onreconnected(() => this.connected());
    connection.onclose(() => this.connect(0));
    this.connection = connection;
    void this.connect(0);
  }

  /** Automatic reconnect only covers established connections, so (re)starting retries here. */
  private async connect(attempt: number) {
    if (this.closed) return;
    try {
      await this.connection!.start();
      this.connected();
    } catch (err) {
      console.warn(err);
      this.state.set('offline');
      this.retry = setTimeout(() => this.connect(attempt + 1), retryDelay(attempt));
    }
  }

  private connected() {
    this.state.set('online');
    this.resync$.next();
  }
}
