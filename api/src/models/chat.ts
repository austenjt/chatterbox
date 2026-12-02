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

/** What other users may see: never includes email. */
export interface Member {
  id: string;
  username: string;
  displayName: string;
  role: Membership['role'];
}
