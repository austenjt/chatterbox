export interface Community {
  id: string; // slug
  name: string;
  ownerId: string;
  createdAt: string;
}

export interface Room {
  id: string; // `${communityId}~${slug}`
  communityId: string;
  slug: string;
  name: string;
  topic: string;
  memberCount: number;
  createdBy: string;
  createdAt: string;
  closed?: boolean; // being deleted: treated as gone
  isPublic?: boolean; // absent means public: listed for people who are not in it
  acceptsMembers?: boolean; // absent means yes
  maxMembers?: number | null; // absent or null means no limit
  attachmentsAllowed?: boolean; // absent means yes
}

/** A room as shown on its page, with its settings spelled out. */
export type RoomDetails = Room & { isPublic: boolean; acceptsMembers: boolean; maxMembers: number | null; attachmentsAllowed: boolean };

export interface Membership {
  id: string; // roomId
  roomId: string;
  userId: string;
  role: 'owner' | 'moderator' | 'member';
  joinedAt: string;
  lastReadMessageId?: string;
  unreadCount?: number;
  mentionCount?: number;
  _etag?: string;
}

/** One user's unread state in one room. Counts stop at 100. */
export interface ReadState {
  roomId: string;
  unreadCount: number;
  mentionCount: number;
  lastReadMessageId?: string;
}

export interface Message {
  id: string; // ULID, sorts chronologically
  roomId: string;
  userId: string;
  author: { username: string; displayName: string };
  text: string;
  createdAt: string;
  mentions?: string[]; // user ids, decided by the server
  editedAt?: string;
  deletedAt?: string; // text and mentions are emptied
  attachment?: AttachmentInfo;
  _etag?: string;
  /** The sender's proposed id, kept only when the server had to assign another one. */
  clientId?: string;
}

export interface MessagePage {
  messages: Message[]; // oldest first
  hasMore: boolean;
}

/** What other users may see: never includes email. */
export interface Member {
  id: string;
  username: string;
  displayName: string;
  role: Membership['role'];
}

/** A person removed from a room, who may not rejoin until unblocked. */
export interface Ban {
  id: string; // userId
  roomId: string;
  userId: string;
  createdBy: string;
  createdAt: string;
}

/** One member's complaint about one message. */
export interface Report {
  id: string; // `${messageId}_${reporterId}`
  roomId: string;
  messageId: string;
  author: Message['author'];
  text: string; // as it read when reported
  reason: string;
  reporterId: string;
  createdAt: string;
}

/** Why a file is no longer in the room. */
export type RemovedReason = 'expired' | 'sender' | 'moderator';

/** A file as a message shows it. Once removed, only its description stays. */
export interface AttachmentInfo {
  id: string;
  name: string;
  size: number; // bytes
  contentType: string;
  expiresAt: string;
  removedAt?: string;
  removedReason?: RemovedReason;
}

/** A stored file, kept in the attachments container while it counts against the room's space. */
export interface Attachment {
  id: string; // ULID
  roomId: string;
  kind: 'file';
  userId: string;
  author: Message['author'];
  name: string;
  size: number;
  contentType: string;
  createdAt: string;
  expiresAt: string;
  /** Set once a message carries the file. Files never sent are swept after a short while. */
  messageId?: string;
  _etag?: string;
}

/** What a room's files take up, kept beside them as id `usage`. */
export interface AttachmentUsage {
  id: 'usage';
  roomId: string;
  kind: 'usage';
  bytes: number;
}
