import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface Community { id: string; name: string; ownerId: string }
export interface Room {
  id: string;
  communityId: string;
  slug: string;
  name: string;
  topic: string;
  memberCount: number;
  isPublic?: boolean;
  acceptsMembers?: boolean;
  maxMembers?: number | null;
  attachmentsAllowed?: boolean;
}
export type RoomDetails = Room & { isPublic: boolean; acceptsMembers: boolean; maxMembers: number | null };
export type RoomSettings = Partial<Pick<RoomDetails, 'isPublic' | 'acceptsMembers' | 'maxMembers' | 'attachmentsAllowed'>>;

/** Why someone who is not in the room cannot join it now, if they cannot. */
export function joinRefusal(room: Room): string | null {
  if (room.acceptsMembers === false) return 'This room is not accepting new members.';
  if (room.maxMembers && room.memberCount >= room.maxMembers) return `This room is full: it is limited to ${room.maxMembers} ${room.maxMembers === 1 ? 'member' : 'members'}.`;
  return null;
}
export interface ReadState { roomId: string; unreadCount: number; mentionCount: number; lastReadMessageId?: string }
export type Role = 'owner' | 'moderator' | 'member';
export type MyRoom = Room & Omit<ReadState, 'roomId'> & { role?: Role };
export interface Member { id: string; username: string; displayName: string; role: Role }
export interface BlockedPerson { id: string; displayName: string }
export interface Report { id: string; messageId: string; author: { displayName: string }; text: string; reason: string; createdAt: string }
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
  attachment?: AttachmentInfo;
}
export type RemovedReason = 'expired' | 'sender' | 'moderator';
/** A file on a message. Once removed, only its description stays. */
export interface AttachmentInfo {
  id: string;
  name: string;
  size: number;
  contentType: string;
  expiresAt: string;
  removedAt?: string;
  removedReason?: RemovedReason;
}
export type Lifetime = '1h' | '1d' | '7d' | '30d';
export interface Uploaded extends AttachmentInfo { roomId: string }
export interface RoomFile extends AttachmentInfo { userId: string; author: { displayName: string }; messageId: string; createdAt: string }
export interface RoomFiles { used: number; quota: number; maxFileBytes: number; files: RoomFile[] }
export interface FileLink { url: string; expiresAt: string }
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
  deleteCommunity(communityId: string) {
    return this.http.delete<void>(api(`/communities/${communityId}`));
  }
  createRoom(body: { communityId: string; slug: string; name: string; topic: string }) {
    return this.http.post<Room>(api('/rooms'), body);
  }
  setTopic(roomId: string, topic: string) {
    return this.http.patch<RoomDetails>(api(`/rooms/${roomId}`), { topic });
  }
  changeRoom(roomId: string, settings: RoomSettings) {
    return this.http.patch<RoomDetails>(api(`/rooms/${roomId}`), settings);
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
  /** Reports upload progress as HTTP events. */
  upload(roomId: string, file: Blob, name: string, lifetime: Lifetime) {
    return this.http.post<Uploaded>(api(`/rooms/${roomId}/attachments`), file, {
      params: { name, lifetime },
      headers: { 'content-type': 'application/octet-stream' },
      reportProgress: true,
      observe: 'events',
    });
  }
  roomFiles(roomId: string) {
    return this.http.get<RoomFiles>(api(`/rooms/${roomId}/attachments`));
  }
  fileLink(roomId: string, id: string, mode: 'open' | 'download') {
    return this.http.get<FileLink>(api(`/rooms/${roomId}/attachments/${id}/link`), { params: { mode } });
  }
  removeFile(roomId: string, id: string) {
    return this.http.delete<Message | null>(api(`/rooms/${roomId}/attachments/${id}`));
  }
  send(roomId: string, body: { id: string; text: string; attachmentId?: string }) {
    return this.http.post<Message>(api(`/rooms/${roomId}/messages`), body);
  }
  edit(roomId: string, id: string, text: string) {
    return this.http.patch<Message>(api(`/rooms/${roomId}/messages/${id}`), { text });
  }
  remove(roomId: string, id: string) {
    return this.http.delete<Message>(api(`/rooms/${roomId}/messages/${id}`));
  }
  setRole(roomId: string, userId: string, role: 'moderator' | 'member') {
    return this.http.put<void>(api(`/rooms/${roomId}/members/${userId}/role`), { role });
  }
  kick(roomId: string, userId: string) {
    return this.http.delete<void>(api(`/rooms/${roomId}/members/${userId}`));
  }
  unblock(roomId: string, userId: string) {
    return this.http.delete<void>(api(`/rooms/${roomId}/bans/${userId}`));
  }
  report(roomId: string, messageId: string, reason: string) {
    return this.http.post<void>(api(`/rooms/${roomId}/messages/${messageId}/report`), { reason });
  }
  dismissReport(roomId: string, reportId: string) {
    return this.http.delete<void>(api(`/rooms/${roomId}/reports/${reportId}`));
  }
  markRead(roomId: string, messageId: string) {
    return this.http.post<ReadState>(api(`/rooms/${roomId}/read`), { messageId });
  }
}
