import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface Community { id: string; name: string; ownerId: string }
export interface Room { id: string; communityId: string; slug: string; name: string; topic: string; memberCount: number }
export interface ReadState { roomId: string; unreadCount: number; mentionCount: number; lastReadMessageId?: string }
export type MyRoom = Room & Omit<ReadState, 'roomId'>;
export interface Member { id: string; username: string; displayName: string; role: 'owner' | 'member' }
export interface Me { id: string; username: string; displayName: string }
export interface Message {
  id: string;
  roomId: string;
  userId: string;
  author: { username: string; displayName: string };
  text: string;
  createdAt: string;
  clientId?: string;
  mentions?: string[];
  editedAt?: string;
  deletedAt?: string;
}
export interface Preview { url: string; title: string; description?: string; site: string }
export interface MessagePage { messages: Message[]; hasMore: boolean }

export const api = (path: string) => `${environment.apiBaseUrl}${path}`;
export const roomLink = (room: Room) => ['/', room.communityId, room.slug];

export function errorText(err: unknown): string {
  return (err instanceof HttpErrorResponse && err.error?.title) || 'Something went wrong. Please try again.';
}

@Injectable({ providedIn: 'root' })
export class ChatApi {
  private readonly http = inject(HttpClient);

  createCommunity(body: { slug: string; name: string }) {
    return this.http.post<Community>(api('/communities'), body);
  }
  createRoom(body: { communityId: string; slug: string; name: string; topic: string }) {
    return this.http.post<Room>(api('/rooms'), body);
  }
  join(roomId: string) {
    return this.http.post<void>(api(`/rooms/${roomId}/join`), null);
  }
  leave(roomId: string) {
    return this.http.post<void>(api(`/rooms/${roomId}/leave`), null);
  }
  history(roomId: string, cursor: { before?: string; after?: string } = {}) {
    return this.http.get<MessagePage>(api(`/rooms/${roomId}/messages`), { params: { ...cursor } });
  }
  send(roomId: string, body: { id: string; text: string }) {
    return this.http.post<Message>(api(`/rooms/${roomId}/messages`), body);
  }
  edit(roomId: string, id: string, text: string) {
    return this.http.patch<Message>(api(`/rooms/${roomId}/messages/${id}`), { text });
  }
  remove(roomId: string, id: string) {
    return this.http.delete<Message>(api(`/rooms/${roomId}/messages/${id}`));
  }
  markRead(roomId: string, messageId: string) {
    return this.http.post<ReadState>(api(`/rooms/${roomId}/read`), { messageId });
  }
}
