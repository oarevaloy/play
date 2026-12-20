import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, isAuthorizedHostUser, OperationType } from './firebase';
import { generateRoomCode, sanitizePlayerName, sanitizeRoomCode } from './profile';
import {
  HOST_EMAIL,
  MAX_ROOM_PLAYERS,
  type GameId,
  type PlayerProfile,
  type RoomDoc,
  type RoomPlayerDoc,
} from '../types/room';

function requireDb() {
  if (!db) {
    throw new Error('Firebase no está configurado. Verifica VITE_FIREBASE_API_KEY.');
  }
  return db;
}

export function timestampToMillis(value: unknown, fallback = Date.now()): number {
  if (typeof value === 'number') return value;
  if (value instanceof Timestamp) return value.toMillis();
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: unknown }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function normalizeRoomDoc(raw: Record<string, unknown>, code: string): RoomDoc {
  const now = Date.now();
  const activeGameRaw = raw.activeGame;
  const activeGame: GameId | null =
    activeGameRaw === 'colors' ||
    activeGameRaw === 'batalla-de-palabras' ||
    activeGameRaw === 'wordaround'
      ? activeGameRaw
      : null;

  return {
    code: typeof raw.code === 'string' ? raw.code : code,
    name: typeof raw.name === 'string' ? raw.name : `Sala ${code}`,
    hostUid: typeof raw.hostUid === 'string' ? raw.hostUid : '',
    hostName: typeof raw.hostName === 'string' ? raw.hostName : 'Anfitrión',
    activeGame,
    memberIds: Array.isArray(raw.memberIds)
      ? raw.memberIds.filter((id): id is string => typeof id === 'string')
      : [],
    createdAt: timestampToMillis(raw.createdAt, now),
    updatedAt: timestampToMillis(raw.updatedAt, now),
  };
}

function normalizePlayerDoc(raw: Record<string, unknown>, uid: string): RoomPlayerDoc {
  const now = Date.now();
  return {
    uid: typeof raw.uid === 'string' ? raw.uid : uid,
    name: typeof raw.name === 'string' ? raw.name : 'Jugador',
    avatarEmoji: typeof raw.avatarEmoji === 'string' ? raw.avatarEmoji : '🦊',
    color: typeof raw.color === 'string' ? raw.color : '#d95d39',
    isHost: Boolean(raw.isHost),
    isAnonymous: Boolean(raw.isAnonymous),
    online: raw.online !== false,
    lastSeen: timestampToMillis(raw.lastSeen, now),
    joinedAt: timestampToMillis(raw.joinedAt, now),
    updatedAt: timestampToMillis(raw.updatedAt, now),
  };
}

export async function createUnifiedRoom(params: {
  user: User;
  roomName: string;
  profile: PlayerProfile;
  initialGame?: GameId | null;
}): Promise<string> {
  const firestore = requireDb();
  const { user, roomName, profile, initialGame = null } = params;

  if (!isAuthorizedHostUser(user)) {
    throw new Error(`Solo la cuenta anfitriona (${HOST_EMAIL}) puede crear salas.`);
  }

  const hostName = sanitizePlayerName(
    profile.name || user.displayName?.split(' ')[0] || 'Anfitrión',
    'Anfitrión',
  );
  const cleanRoomName = roomName.trim().replace(/\s+/g, ' ').slice(0, 40) || `Sala de ${hostName}`;

  let code = '';
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = generateRoomCode(6);
    const snap = await getDoc(doc(firestore, 'rooms', candidate));
    if (!snap.exists()) {
      code = candidate;
      break;
    }
  }
  if (!code) {
    throw new Error('No se pudo generar un código único de sala. Intenta de nuevo.');
  }

  const roomRef = doc(firestore, 'rooms', code);
  const playerRef = doc(firestore, 'rooms', code, 'players', user.uid);

  try {
    const batch = writeBatch(firestore);
    batch.set(roomRef, {
      code,
      name: cleanRoomName,
      hostUid: user.uid,
      hostName,
      activeGame: initialGame,
      memberIds: [user.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(playerRef, {
      uid: user.uid,
      name: hostName,
      avatarEmoji: profile.avatarEmoji || '🦊',
      color: profile.color || '#d95d39',
      isHost: true,
      isAnonymous: false,
      online: true,
      lastSeen: serverTimestamp(),
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return code;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${code}`);
  }
}

export async function verifyUnifiedRoomExists(rawCode: string): Promise<RoomDoc | null> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(rawCode);
  if (code.length !== 6) return null;
  try {
    const snap = await getDoc(doc(firestore, 'rooms', code));
    if (!snap.exists()) return null;
    return normalizeRoomDoc(snap.data({ serverTimestamps: 'estimate' }), code);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rooms/${code}`);
  }
}

export async function joinUnifiedRoom(params: {
  user: User;
  roomCode: string;
  profile: PlayerProfile;
}): Promise<RoomDoc> {
  const firestore = requireDb();
  const { user, profile } = params;
  const code = sanitizeRoomCode(params.roomCode);

  if (code.length !== 6) {
    throw new Error('El código de sala debe tener 6 caracteres.');
  }

  const roomRef = doc(firestore, 'rooms', code);
  const playerRef = doc(firestore, 'rooms', code, 'players', user.uid);
  const cleanName = sanitizePlayerName(
    profile.name || user.displayName?.split(' ')[0] || 'Invitado',
    'Invitado',
  );

  try {
    const joinedRoom = await runTransaction(firestore, async (tx) => {
      const roomSnap = await tx.get(roomRef);
      if (!roomSnap.exists()) {
        throw new Error(`No existe ninguna sala con el código ${code}.`);
      }

      const room = normalizeRoomDoc(roomSnap.data({ serverTimestamps: 'estimate' }), code);
      const isMember = room.memberIds.includes(user.uid);
      if (!isMember && room.memberIds.length >= MAX_ROOM_PLAYERS) {
        throw new Error(`La sala está llena (máximo ${MAX_ROOM_PLAYERS} jugadores).`);
      }

      if (!isMember) {
        tx.update(roomRef, {
          memberIds: [...room.memberIds, user.uid],
          updatedAt: serverTimestamp(),
        });
      }

      const playerSnap = await tx.get(playerRef);
      if (playerSnap.exists()) {
        tx.update(playerRef, {
          name: cleanName,
          avatarEmoji: profile.avatarEmoji || '🦊',
          color: profile.color || '#d95d39',
          online: true,
          lastSeen: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(playerRef, {
          uid: user.uid,
          name: cleanName,
          avatarEmoji: profile.avatarEmoji || '🦊',
          color: profile.color || '#d95d39',
          isHost: room.hostUid === user.uid,
          isAnonymous: user.isAnonymous,
          online: true,
          lastSeen: serverTimestamp(),
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      return {
        ...room,
        memberIds: isMember ? room.memberIds : [...room.memberIds, user.uid],
      };
    });

    return joinedRoom;
  } catch (err) {
    if (err instanceof Error && (err.message.includes('No existe') || err.message.includes('llena'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}`);
  }
}

export async function updateMyPlayerProfile(
  roomCode: string,
  uid: string,
  profile: PlayerProfile,
): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const playerRef = doc(firestore, 'rooms', code, 'players', uid);
  try {
    await updateDoc(playerRef, {
      name: sanitizePlayerName(profile.name, 'Jugador'),
      avatarEmoji: profile.avatarEmoji || '🦊',
      color: profile.color || '#d95d39',
      online: true,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}/players/${uid}`);
  }
}

export async function setMyPlayerPresence(
  roomCode: string,
  uid: string,
  online: boolean,
): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const playerRef = doc(firestore, 'rooms', code, 'players', uid);
  try {
    await updateDoc(playerRef, {
      online,
      lastSeen: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore transient presence write failures on tab close/rejoin
  }
}

export async function leaveUnifiedRoom(roomCode: string, uid: string): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const roomRef = doc(firestore, 'rooms', code);
  const playerRef = doc(firestore, 'rooms', code, 'players', uid);

  try {
    await runTransaction(firestore, async (tx) => {
      const roomSnap = await tx.get(roomRef);
      if (!roomSnap.exists()) return;
      const room = normalizeRoomDoc(roomSnap.data({ serverTimestamps: 'estimate' }), code);
      tx.delete(playerRef);
      if (room.memberIds.includes(uid) && room.hostUid !== uid) {
        tx.update(roomRef, {
          memberIds: room.memberIds.filter((id) => id !== uid),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch {
    // Best-effort cleanup if room was already deleted
    try {
      await deleteDoc(playerRef);
    } catch {
      // ignore
    }
  }
}

export async function kickPlayerFromRoom(
  roomCode: string,
  targetUid: string,
): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const roomRef = doc(firestore, 'rooms', code);
  const playerRef = doc(firestore, 'rooms', code, 'players', targetUid);

  try {
    await runTransaction(firestore, async (tx) => {
      const roomSnap = await tx.get(roomRef);
      if (!roomSnap.exists()) return;
      const room = normalizeRoomDoc(roomSnap.data({ serverTimestamps: 'estimate' }), code);
      if (targetUid === room.hostUid) return;
      tx.delete(playerRef);
      if (room.memberIds.includes(targetUid)) {
        tx.update(roomRef, {
          memberIds: room.memberIds.filter((id) => id !== targetUid),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}`);
  }
}

export async function selectRoomGame(roomCode: string, gameId: GameId | null): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const roomRef = doc(firestore, 'rooms', code);
  try {
    await updateDoc(roomRef, {
      activeGame: gameId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}`);
  }
}

export async function deleteUnifiedRoom(roomCode: string): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  try {
    const batch = writeBatch(firestore);
    const playersSnap = await getDocs(collection(firestore, 'rooms', code, 'players'));
    playersSnap.forEach((d) => batch.delete(d.ref));
    const gamesSnap = await getDocs(collection(firestore, 'rooms', code, 'games'));
    gamesSnap.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(firestore, 'rooms', code));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `rooms/${code}`);
  }
}

export function subscribeToRoom(
  roomCode: string,
  onData: (room: RoomDoc | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  return onSnapshot(
    doc(firestore, 'rooms', code),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(normalizeRoomDoc(snap.data({ serverTimestamps: 'estimate' }), code));
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeToRoomPlayers(
  roomCode: string,
  onData: (players: RoomPlayerDoc[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  return onSnapshot(
    collection(firestore, 'rooms', code, 'players'),
    (snap) => {
      const list = snap.docs
        .map((d) => normalizePlayerDoc(d.data({ serverTimestamps: 'estimate' }), d.id))
        .sort((a, b) => {
          if (a.isHost !== b.isHost) return a.isHost ? -1 : 1;
          if (a.joinedAt !== b.joinedAt) return a.joinedAt - b.joinedAt;
          return a.uid.localeCompare(b.uid);
        });
      onData(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export function subscribeToMyRooms(
  uid: string,
  onData: (rooms: RoomDoc[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const firestore = requireDb();
  const q = query(
    collection(firestore, 'rooms'),
    where('memberIds', 'array-contains', uid),
    limit(15),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => normalizeRoomDoc(d.data({ serverTimestamps: 'estimate' }), d.id))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      onData(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function ensureHostPlayerDoc(
  roomCode: string,
  user: User,
  profile: PlayerProfile,
): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const playerRef = doc(firestore, 'rooms', code, 'players', user.uid);
  const snap = await getDoc(playerRef);
  if (snap.exists()) {
    await setMyPlayerPresence(code, user.uid, true);
    return;
  }
  await setDoc(playerRef, {
    uid: user.uid,
    name: sanitizePlayerName(profile.name || user.displayName?.split(' ')[0] || 'Anfitrión', 'Anfitrión'),
    avatarEmoji: profile.avatarEmoji || '🦊',
    color: profile.color || '#d95d39',
    isHost: true,
    isAnonymous: false,
    online: true,
    lastSeen: serverTimestamp(),
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}
