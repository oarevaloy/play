import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BOT_ROSTER, generateBotClues, generateBotGuess } from './rules';
import { soundFx } from './sound';
import {
  advanceToNextTurn,
  applyCue1,
  applyCue2,
  applyGuess,
  createStartedMatch,
  finalizeTurn,
  requestScoringHandoff,
  resetMatchToSetup,
  skipActivePlayerTurn,
  updateMatchSettings,
} from './transitions';
import {
  INITIAL_MATCH_STATE,
  type GameSettings,
  type MatchState,
  type UnifiedPlayer,
} from './types';
import {
  ensureLoyolasGameDoc,
  mutateLoyolasMatch,
  subscribeToLoyolasGame,
} from './service';
import type { PlayerProfile, RoomPlayerDoc } from '../../types/room';

export interface GameEngine {
  mode: 'online' | 'practice';
  roomCode: string;
  isReady: boolean;
  isHost: boolean;
  me: UnifiedPlayer | null;
  players: UnifiedPlayer[];
  match: MatchState;
  isMyTurnToGiveCue: boolean;
  isMyTurnToGuess: boolean;
  activeGuesserId: string | null;
  canSeeSecretTarget: boolean;
  updateSettings: (patch: Partial<GameSettings>) => void;
  addBot: () => void;
  removeBot: (botId: string) => void;
  startGame: () => void;
  submitCue1: (targetCellId: string, cue1: string) => void;
  submitGuess: (cellId: string) => void;
  submitCue2: (cue2: string) => void;
  skipCue2: () => void;
  nextTurn: () => void;
  playAgain: () => void;
  skipPlayerTurn: (playerId: string) => void;
  removePlayer: (playerId: string) => void;
}

function useSharedEngineController(params: {
  mode: 'online' | 'practice';
  roomCode: string;
  isReady: boolean;
  isHost: boolean;
  myId: string;
  players: UnifiedPlayer[];
  match: MatchState;
  commitMatch: (updater: (current: MatchState) => MatchState) => void;
  onRemoveHumanPlayer?: (playerId: string) => void;
}): GameEngine {
  const {
    mode,
    roomCode,
    isReady,
    isHost,
    myId,
    players,
    match,
    commitMatch,
    onRemoveHumanPlayer,
  } = params;

  const playersRef = useRef(players);
  playersRef.current = players;
  const matchRef = useRef(match);
  matchRef.current = match;

  const me = useMemo(() => players.find((p) => p.id === myId) ?? null, [players, myId]);

  const activeGuesserId = useMemo(() => {
    if (match.phase !== 'guess1' && match.phase !== 'guess2') return null;
    if (match.settings.turnMode === 'sequential') {
      return match.guessQueue[match.activeGuesserIndex] ?? null;
    }
    return null;
  }, [match.phase, match.settings.turnMode, match.guessQueue, match.activeGuesserIndex]);

  const isMyTurnToGiveCue =
    (match.phase === 'cue1' || match.phase === 'cue2') && match.cueGiverId === myId;

  const isMyTurnToGuess = useMemo(() => {
    if (match.phase !== 'guess1' && match.phase !== 'guess2') return false;
    if (match.cueGiverId === myId) return false;
    const round: 1 | 2 = match.phase === 'guess1' ? 1 : 2;
    const alreadyPlaced = match.markers.some((m) => m.playerId === myId && m.round === round);
    if (alreadyPlaced) return false;
    if (match.settings.turnMode === 'sequential') {
      return activeGuesserId === myId;
    }
    return match.guessQueue.includes(myId);
  }, [match, myId, activeGuesserId]);

  const canSeeSecretTarget =
    match.cueGiverId === myId || match.phase === 'reveal' || match.phase === 'gameover';

  // Sound cues on phase & turn transitions
  const prevPhaseRef = useRef(match.phase);
  const prevMyTurnRef = useRef(false);
  useEffect(() => {
    const isNowMyTurn = isMyTurnToGiveCue || isMyTurnToGuess;
    if (match.phase === 'reveal' && prevPhaseRef.current !== 'reveal') {
      soundFx.playReveal();
    } else if (isNowMyTurn && !prevMyTurnRef.current) {
      soundFx.playYourTurn();
    }
    prevPhaseRef.current = match.phase;
    prevMyTurnRef.current = isNowMyTurn;
  }, [match.phase, isMyTurnToGiveCue, isMyTurnToGuess]);

  // Host-only bot automation
  useEffect(() => {
    if (!isHost) return;
    if (match.phase === 'setup' || match.phase === 'reveal' || match.phase === 'gameover') {
      return;
    }

    const botIds = new Set(match.bots.map((b) => b.id));
    if (botIds.size === 0) return;

    const activeIds = new Set(playersRef.current.map((p) => p.id));

    if (match.phase === 'cue1' && botIds.has(match.cueGiverId)) {
      const timer = window.setTimeout(() => {
        const cur = matchRef.current;
        if (cur.phase !== 'cue1' || !botIds.has(cur.cueGiverId)) return;
        const chosenTarget =
          cur.cardChoices[Math.floor(Math.random() * cur.cardChoices.length)] ??
          cur.cardChoices[0];
        if (!chosenTarget) return;
        const { cue1 } = generateBotClues(chosenTarget);
        commitMatch((latest) => applyCue1(latest, chosenTarget, cue1));
      }, 1250);
      return () => window.clearTimeout(timer);
    }

    if (match.phase === 'cue2' && botIds.has(match.cueGiverId)) {
      const timer = window.setTimeout(() => {
        const cur = matchRef.current;
        if (cur.phase !== 'cue2' || !botIds.has(cur.cueGiverId) || !cur.targetCellId) return;
        const { cue2 } = generateBotClues(cur.targetCellId);
        commitMatch((latest) => applyCue2(latest, cue2));
      }, 1250);
      return () => window.clearTimeout(timer);
    }

    if (match.phase === 'guess1' || match.phase === 'guess2') {
      const round: 1 | 2 = match.phase === 'guess1' ? 1 : 2;
      const placedThisRound = new Set(
        match.markers.filter((m) => m.round === round).map((m) => m.playerId),
      );

      let nextBotId: string | null = null;
      if (match.settings.turnMode === 'sequential') {
        const currentGuesser = match.guessQueue[match.activeGuesserIndex];
        if (currentGuesser && botIds.has(currentGuesser) && !placedThisRound.has(currentGuesser)) {
          nextBotId = currentGuesser;
        }
      } else {
        nextBotId =
          match.guessQueue.find((id) => botIds.has(id) && !placedThisRound.has(id)) ?? null;
      }

      if (nextBotId && match.targetCellId) {
        const botToPlay = nextBotId;
        const delay = match.settings.turnMode === 'sequential' ? 1050 : 950;
        const timer = window.setTimeout(() => {
          commitMatch((latest) => {
            if (!latest.targetCellId) return latest;
            const occupied = new Set(latest.markers.map((m) => m.cellId));
            const cellId = generateBotGuess(latest.targetCellId, round, occupied);
            return applyGuess(latest, botToPlay, cellId, activeIds);
          });
        }, delay);
        return () => window.clearTimeout(timer);
      }
    }
  }, [isHost, match, commitMatch]);

  // Host-adjudicated authoritative scoring when non-host triggers end of round 2 or skips cue 2
  useEffect(() => {
    if (!isHost || match.phase !== 'scoring') return;
    const timer = window.setTimeout(() => {
      commitMatch((latest) => (latest.phase === 'scoring' ? finalizeTurn(latest) : latest));
    }, 120);
    return () => window.clearTimeout(timer);
  }, [isHost, match.phase, commitMatch]);

  // Host auto-recovery when a player explicitly left or was kicked mid-turn (both sequential & simultaneous)
  useEffect(() => {
    if (!isHost || mode !== 'online') return;
    const activeIds = new Set(players.map((p) => p.id));

    if ((match.phase === 'cue1' || match.phase === 'cue2') && !activeIds.has(match.cueGiverId)) {
      const timer = window.setTimeout(() => {
        const ids = playersRef.current.map((p) => p.id);
        commitMatch((latest) =>
          latest.phase === 'cue2'
            ? finalizeTurn(latest)
            : advanceToNextTurn(latest, ids),
        );
      }, 900);
      return () => window.clearTimeout(timer);
    }

    if (match.phase === 'guess1' || match.phase === 'guess2') {
      const departedGuesser = match.guessQueue.find((id) => !activeIds.has(id));
      if (departedGuesser) {
        const timer = window.setTimeout(() => {
          const ids = playersRef.current.map((p) => p.id);
          commitMatch((latest) => skipActivePlayerTurn(latest, departedGuesser, ids));
        }, 600);
        return () => window.clearTimeout(timer);
      }
    }
  }, [isHost, mode, players, match, commitMatch]);

  const updateSettings = useCallback(
    (patch: Partial<GameSettings>) => {
      if (!isHost) return;
      commitMatch((cur) => updateMatchSettings(cur, patch));
    },
    [isHost, commitMatch],
  );

  const addBot = useCallback(() => {
    if (!isHost) return;
    commitMatch((cur) => {
      if (cur.bots.length >= 4 || playersRef.current.length >= 12) return cur;
      const existingIds = new Set(cur.bots.map((b) => b.id));
      const nextBot = BOT_ROSTER.find((b) => !existingIds.has(b.id));
      if (!nextBot) return cur;
      return { ...cur, bots: [...cur.bots, nextBot] };
    });
  }, [isHost, commitMatch]);

  const removeBot = useCallback(
    (botId: string) => {
      if (!isHost) return;
      commitMatch((cur) => ({
        ...cur,
        bots: cur.bots.filter((b) => b.id !== botId),
      }));
    },
    [isHost, commitMatch],
  );

  const startGame = useCallback(() => {
    if (!isHost) return;
    const participantIds = playersRef.current.map((p) => p.id).slice(0, 12);
    if (participantIds.length < 2) return;
    commitMatch((cur) => createStartedMatch(cur, participantIds));
  }, [isHost, commitMatch]);

  const submitCue1 = useCallback(
    (targetCellId: string, cue1: string) => {
      soundFx.playCueSubmitted();
      commitMatch((cur) => applyCue1(cur, targetCellId, cue1));
    },
    [commitMatch],
  );

  const submitGuess = useCallback(
    (cellId: string) => {
      soundFx.playPlaceMarker();
      const deferScoring = mode === 'online' && !isHost;
      // Non-host guesses do not filter guessQueue by local activeIds so rules remain deterministic;
      // host auto-recovery removes departed players cleanly.
      const activeIds = deferScoring ? undefined : new Set(playersRef.current.map((p) => p.id));
      commitMatch((cur) => applyGuess(cur, myId, cellId, activeIds, deferScoring));
    },
    [commitMatch, myId, mode, isHost],
  );

  const submitCue2 = useCallback(
    (cue2: string) => {
      soundFx.playCueSubmitted();
      commitMatch((cur) => applyCue2(cur, cue2));
    },
    [commitMatch],
  );

  const skipCue2 = useCallback(() => {
    commitMatch((cur) =>
      mode === 'online' && !isHost ? requestScoringHandoff(cur) : finalizeTurn(cur),
    );
  }, [commitMatch, mode, isHost]);

  const nextTurn = useCallback(() => {
    if (!isHost) return;
    const ids = playersRef.current.map((p) => p.id);
    commitMatch((cur) => advanceToNextTurn(cur, ids));
  }, [isHost, commitMatch]);

  const playAgain = useCallback(() => {
    if (!isHost) return;
    commitMatch((cur) => resetMatchToSetup(cur));
  }, [isHost, commitMatch]);

  const skipPlayerTurn = useCallback(
    (playerId: string) => {
      if (!isHost) return;
      const ids = playersRef.current.map((p) => p.id);
      commitMatch((cur) => skipActivePlayerTurn(cur, playerId, ids));
    },
    [isHost, commitMatch],
  );

  const removePlayer = useCallback(
    (playerId: string) => {
      if (!isHost || playerId === myId) return;
      const remainingIds = playersRef.current
        .filter((p) => p.id !== playerId)
        .map((p) => p.id);
      commitMatch((cur) => skipActivePlayerTurn(cur, playerId, remainingIds));
      onRemoveHumanPlayer?.(playerId);
    },
    [isHost, myId, commitMatch, onRemoveHumanPlayer],
  );

  return {
    mode,
    roomCode,
    isReady,
    isHost,
    me,
    players,
    match,
    isMyTurnToGiveCue,
    isMyTurnToGuess,
    activeGuesserId,
    canSeeSecretTarget,
    updateSettings,
    addBot,
    removeBot,
    startGame,
    submitCue1,
    submitGuess,
    submitCue2,
    skipCue2,
    nextTurn,
    playAgain,
    skipPlayerTurn,
    removePlayer,
  };
}

export function useOnlineLoyolasEngine(params: {
  roomCode: string;
  myUid: string;
  isHost: boolean;
  roomPlayers: RoomPlayerDoc[];
  onKickPlayer: (targetUid: string) => Promise<void>;
}): GameEngine {
  const { roomCode, myUid, isHost, roomPlayers, onKickPlayer } = params;
  const [match, setMatch] = useState<MatchState>(INITIAL_MATCH_STATE);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let initialized = false;
    const unsub = subscribeToLoyolasGame(
      roomCode,
      (nextState, exists) => {
        setMatch(nextState);
        setIsReady(true);
        if (!exists && isHost && !initialized) {
          initialized = true;
          void ensureLoyolasGameDoc(roomCode).catch(() => {});
        }
      },
      () => {
        setIsReady(true);
      },
    );
    return () => unsub();
  }, [roomCode, isHost]);

  const players: UnifiedPlayer[] = useMemo(() => {
    const humans: UnifiedPlayer[] = roomPlayers.map((p) => ({
      id: p.uid,
      name: p.name,
      color: p.color,
      avatarEmoji: p.avatarEmoji,
      isBot: false,
      isMe: p.uid === myUid,
      isHost: p.isHost,
      isOnline: p.online,
    }));
    const bots: UnifiedPlayer[] = match.bots.map((b) => ({
      id: b.id,
      name: b.name,
      color: b.color,
      avatarEmoji: b.avatarEmoji,
      isBot: true,
      isMe: false,
      isHost: false,
      isOnline: true,
    }));
    return [...humans, ...bots];
  }, [roomPlayers, myUid, match.bots]);

  const commitMatch = useCallback(
    (updater: (current: MatchState) => MatchState) => {
      void mutateLoyolasMatch(roomCode, updater).catch((err) => {
        console.error('Error actualizando Loyolas:', err);
      });
    },
    [roomCode],
  );

  const handleRemoveHuman = useCallback(
    (playerId: string) => {
      void onKickPlayer(playerId).catch(() => {});
    },
    [onKickPlayer],
  );

  return useSharedEngineController({
    mode: 'online',
    roomCode,
    isReady,
    isHost,
    myId: myUid,
    players,
    match,
    commitMatch,
    onRemoveHumanPlayer: handleRemoveHuman,
  });
}

export function usePracticeLoyolasEngine(profile: PlayerProfile): GameEngine {
  const [match, setMatch] = useState<MatchState>(() => ({
    ...INITIAL_MATCH_STATE,
    settings: {
      roundsPerPlayer: 1,
      turnMode: 'sequential',
    },
    bots: BOT_ROSTER.slice(0, 3),
  }));

  const players: UnifiedPlayer[] = useMemo(() => {
    const me: UnifiedPlayer = {
      id: 'local-player',
      name: profile.name.trim() || 'Tú',
      color: profile.color,
      avatarEmoji: profile.avatarEmoji,
      isBot: false,
      isMe: true,
      isHost: true,
      isOnline: true,
    };
    const bots: UnifiedPlayer[] = match.bots.map((b) => ({
      id: b.id,
      name: b.name,
      color: b.color,
      avatarEmoji: b.avatarEmoji,
      isBot: true,
      isMe: false,
      isHost: false,
      isOnline: true,
    }));
    return [me, ...bots];
  }, [profile, match.bots]);

  const commitMatch = useCallback((updater: (current: MatchState) => MatchState) => {
    setMatch((cur) => updater(cur));
  }, []);

  return useSharedEngineController({
    mode: 'practice',
    roomCode: 'PRÁCTICA',
    isReady: true,
    isHost: true,
    myId: 'local-player',
    players,
    match,
    commitMatch,
  });
}
