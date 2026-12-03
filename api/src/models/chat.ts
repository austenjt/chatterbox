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
}

export interface Membership {
  id: string; // roomId
  roomId: string;
  userId: string;
  role: 'owner' | 'member';
  joinedAt: string;
}

export interface Message {
  id: string; // ULID, sorts chronologically
  roomId: string;
  userId: string;
  author: { username: string; displayName: string };
  text: string;
  createdAt: string;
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
