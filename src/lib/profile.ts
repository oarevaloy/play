import type { ActiveRoomSession, PlayerProfile } from '../types/room';

const PROFILE_STORAGE_KEY = 'play_player_profile_v1';
const ACTIVE_SESSION_KEY = 'play_active_room_v1';
const ACTIVE_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export const AVATAR_CHOICES = [
  '🦊',
  '🦉',
  '🐸',
  '🐝',
  '🐙',
  '🦋',
  '🐢',
  '🦩',
  '🐼',
  '🦁',
  '🐳',
  '🦄',
] as const;

export const PLAYER_COLOR_CHOICES = [
  '#d95d39', // terracotta
  '#10b981', // emerald
  '#0ea5e9', // sky
  '#f59e0b', // amber
  '#8b5cf6', // violet
  '#ec4899', // pink
  '#14b8a6', // teal
  '#e11d48', // rose
  '#3b82f6', // blue
  '#84cc16', // lime
] as const;

export function createRandomProfile(fallbackName = ''): PlayerProfile {
  const avatarEmoji = AVATAR_CHOICES[Math.floor(Math.random() * AVATAR_CHOICES.length)];
  const color = PLAYER_COLOR_CHOICES[Math.floor(Math.random() * PLAYER_COLOR_CHOICES.length)];
  return {
    name: fallbackName,
    avatarEmoji,
    color,
  };
}

export function loadStoredProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      return {
        name: typeof parsed.name === 'string' ? parsed.name.slice(0, 24) : '',
        avatarEmoji:
          typeof parsed.avatarEmoji === 'string' && parsed.avatarEmoji.length > 0
            ? parsed.avatarEmoji
            : AVATAR_CHOICES[0],
        color:
          typeof parsed.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.color)
            ? parsed.color
            : PLAYER_COLOR_CHOICES[0],
      };
    }
  } catch {
    // ignore storage errors
  }
  return createRandomProfile('');
}

export function saveStoredProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({
        name: profile.name.slice(0, 24),
        avatarEmoji: profile.avatarEmoji,
        color: profile.color,
      }),
    );
  } catch {
    // ignore storage errors
  }
}

export function saveActiveRoomSession(session: Omit<ActiveRoomSession, 'savedAt'>): void {
  try {
    const payload: ActiveRoomSession = {
      ...session,
      savedAt: Date.now(),
    };
    localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function loadActiveRoomSession(): ActiveRoomSession | null {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveRoomSession>;
    if (
      typeof parsed.roomCode !== 'string' ||
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > ACTIVE_SESSION_TTL_MS
    ) {
      localStorage.removeItem(ACTIVE_SESSION_KEY);
      return null;
    }
    return {
      roomCode: sanitizeRoomCode(parsed.roomCode),
      isCreator: Boolean(parsed.isCreator),
      joinedAt: typeof parsed.joinedAt === 'number' ? parsed.joinedAt : Date.now(),
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

export function clearActiveRoomSession(): void {
  try {
    localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function sanitizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function sanitizePlayerName(raw: string, fallback = 'Jugador'): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
  return cleaned.length > 0 ? cleaned : fallback;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 6): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

export function getInviteCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const searchParams = new URLSearchParams(window.location.search);
  const fromQuery = searchParams.get('sala');
  if (fromQuery) return sanitizeRoomCode(fromQuery);

  const hash = window.location.hash.replace(/^#/, '');
  if (hash) {
    const hashParams = new URLSearchParams(hash);
    const fromHash = hashParams.get('sala');
    if (fromHash) return sanitizeRoomCode(fromHash);
  }
  return '';
}

export function setRoomUrlParam(code: string | null): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (code) {
    url.searchParams.set('sala', sanitizeRoomCode(code));
    url.hash = '';
  } else {
    url.searchParams.delete('sala');
    url.hash = '';
  }
  window.history.replaceState({}, '', url.toString());
}

export function buildInviteUrl(code: string): string {
  if (typeof window === 'undefined') return `?sala=${sanitizeRoomCode(code)}`;
  const url = new URL(window.location.origin + window.location.pathname);
  url.searchParams.set('sala', sanitizeRoomCode(code));
  return url.toString();
}
