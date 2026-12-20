export const HOST_EMAIL = 'osarlo22@gmail.com';
export const MAX_ROOM_PLAYERS = 12;

export type GameId = 'colors' | 'batalla-de-palabras' | 'wordaround';

export interface PlayerProfile {
  name: string;
  avatarEmoji: string;
  color: string;
}

export interface RoomDoc {
  code: string;
  name: string;
  hostUid: string;
  hostName: string;
  activeGame: GameId | null;
  memberIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface RoomPlayerDoc {
  uid: string;
  name: string;
  avatarEmoji: string;
  color: string;
  isHost: boolean;
  isAnonymous: boolean;
  online: boolean;
  lastSeen: number;
  joinedAt: number;
  updatedAt: number;
}

export interface ActiveRoomSession {
  roomCode: string;
  isCreator: boolean;
  joinedAt: number;
  savedAt: number;
}
