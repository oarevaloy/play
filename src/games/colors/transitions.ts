import { dealColorCard } from './colorBoard';
import { buildGuessQueue, calculateRoundScores } from './rules';
import type { GameSettings, MatchState, PlayerMarker } from './types';

export function createStartedMatch(
  current: MatchState,
  participantIds: string[],
): MatchState {
  const capped = participantIds.slice(0, 12);
  if (capped.length < 2) return current;

  const scores: Record<string, number> = {};
  const exactHitCounts: Record<string, number> = {};
  const cueGiverPoints: Record<string, number> = {};

  for (const id of capped) {
    scores[id] = 0;
    exactHitCounts[id] = 0;
    cueGiverPoints[id] = 0;
  }

  const totalTurns = capped.length * current.settings.roundsPerPlayer;
  const firstCueGiver = capped[0];

  return {
    ...current,
    phase: 'cue1',
    playerOrder: capped,
    turnIndex: 0,
    totalTurns,
    cueGiverId: firstCueGiver,
    cardChoices: dealColorCard([]),
    targetCellId: null,
    cue1: '',
    cue2: '',
    guessQueue: [],
    placedThisRound: [],
    activeGuesserIndex: 0,
    markers: [],
    occupiedCells: [],
    scores,
    exactHitCounts,
    cueGiverPoints,
    lastSummary: null,
    usedTargets: [],
  };
}

export function applyCue1(
  current: MatchState,
  targetCellId: string,
  cue1: string,
): MatchState {
  if (current.phase !== 'cue1') return current;
  const guessQueue = buildGuessQueue(current.playerOrder, current.cueGiverId, 1);

  return {
    ...current,
    phase: 'guess1',
    targetCellId,
    cue1: cue1.trim(),
    cue2: '',
    guessQueue,
    placedThisRound: [],
    activeGuesserIndex: 0,
    markers: [],
    occupiedCells: [],
  };
}

export function applyCue2(current: MatchState, cue2: string): MatchState {
  if (current.phase !== 'cue2') return current;
  // Reverse the surviving Round 1 guessQueue so Round 2 stays consistent even after a Round 1 skip
  const guessQueue =
    current.guessQueue.length > 0
      ? [...current.guessQueue].reverse()
      : buildGuessQueue(current.playerOrder, current.cueGiverId, 2);

  return {
    ...current,
    phase: 'guess2',
    cue2: cue2.trim(),
    guessQueue,
    placedThisRound: [],
    activeGuesserIndex: 0,
  };
}

export function requestScoringHandoff(current: MatchState): MatchState {
  if (current.phase !== 'cue2') return current;
  return {
    ...current,
    phase: 'scoring',
  };
}

export function finalizeTurn(current: MatchState): MatchState {
  if (!current.targetCellId) return current;

  const summary = calculateRoundScores(
    current.turnIndex + 1,
    current.cueGiverId,
    current.targetCellId,
    current.cue1,
    current.cue2,
    current.markers,
  );

  const nextScores = { ...current.scores };
  for (const [playerId, pts] of Object.entries(summary.pointsAwarded)) {
    nextScores[playerId] = (nextScores[playerId] || 0) + pts;
  }

  const nextExactHits = { ...current.exactHitCounts };
  for (const hitPlayerId of summary.exactHits) {
    nextExactHits[hitPlayerId] = (nextExactHits[hitPlayerId] || 0) + 1;
  }

  const nextCueGiverPoints = { ...current.cueGiverPoints };
  const giverEarned = summary.pointsAwarded[current.cueGiverId] || 0;
  if (giverEarned > 0) {
    nextCueGiverPoints[current.cueGiverId] =
      (nextCueGiverPoints[current.cueGiverId] || 0) + giverEarned;
  }

  return {
    ...current,
    phase: 'reveal',
    placedThisRound: [],
    scores: nextScores,
    exactHitCounts: nextExactHits,
    cueGiverPoints: nextCueGiverPoints,
    lastSummary: summary,
    usedTargets: [...current.usedTargets, current.targetCellId],
  };
}

export function applyGuess(
  current: MatchState,
  playerId: string,
  cellId: string,
  activeIds?: Set<string>,
  deferScoring = false,
): MatchState {
  if (current.phase !== 'guess1' && current.phase !== 'guess2') return current;

  const round: 1 | 2 = current.phase === 'guess1' ? 1 : 2;

  // Enforce unique squares: no two cones on the same cell
  if (
    current.occupiedCells.includes(cellId) ||
    current.markers.some((m) => m.cellId === cellId)
  ) {
    return current;
  }

  // Prevent duplicate guess in same round
  if (
    current.placedThisRound.includes(playerId) ||
    current.markers.some((m) => m.playerId === playerId && m.round === round)
  ) {
    return current;
  }

  if (current.settings.turnMode === 'sequential') {
    const expectedPlayerId = current.guessQueue[current.activeGuesserIndex];
    if (expectedPlayerId !== playerId) return current;
  } else {
    if (!current.guessQueue.includes(playerId)) return current;
  }

  const newMarker: PlayerMarker = {
    playerId,
    cellId,
    round,
    placedAt: Date.now(),
  };

  const nextMarkers = [...current.markers, newMarker];
  const nextOccupiedCells = [...current.occupiedCells, cellId];
  const nextPlacedThisRound = [...current.placedThisRound, playerId];
  const placedSet = new Set(nextPlacedThisRound);

  // Filter queue by still-connected players ONLY when caller provides activeIds (host/local)
  const eligibleQueue = activeIds
    ? current.guessQueue.filter((id) => activeIds.has(id))
    : current.guessQueue;

  const allPlaced = eligibleQueue.every((id) => placedSet.has(id));

  if (allPlaced) {
    if (round === 1) {
      return {
        ...current,
        markers: nextMarkers,
        occupiedCells: nextOccupiedCells,
        placedThisRound: nextPlacedThisRound,
        phase: 'cue2',
      };
    }
    if (deferScoring) {
      return {
        ...current,
        markers: nextMarkers,
        occupiedCells: nextOccupiedCells,
        placedThisRound: nextPlacedThisRound,
        phase: 'scoring',
      };
    }
    return finalizeTurn({
      ...current,
      markers: nextMarkers,
      occupiedCells: nextOccupiedCells,
      placedThisRound: nextPlacedThisRound,
    });
  }

  // In simultaneous mode, wait until all eligible guessers have placed
  if (current.settings.turnMode === 'simultaneous') {
    return {
      ...current,
      markers: nextMarkers,
      occupiedCells: nextOccupiedCells,
      placedThisRound: nextPlacedThisRound,
    };
  }

  // Find next guesser in sequential order
  let nextIndex = current.activeGuesserIndex + 1;
  while (
    nextIndex < current.guessQueue.length &&
    (placedSet.has(current.guessQueue[nextIndex]) ||
      (activeIds && !activeIds.has(current.guessQueue[nextIndex])))
  ) {
    nextIndex += 1;
  }

  if (nextIndex >= current.guessQueue.length) {
    if (round === 1) {
      return {
        ...current,
        markers: nextMarkers,
        occupiedCells: nextOccupiedCells,
        placedThisRound: nextPlacedThisRound,
        phase: 'cue2',
      };
    }
    if (deferScoring) {
      return {
        ...current,
        markers: nextMarkers,
        occupiedCells: nextOccupiedCells,
        placedThisRound: nextPlacedThisRound,
        phase: 'scoring',
      };
    }
    return finalizeTurn({
      ...current,
      markers: nextMarkers,
      occupiedCells: nextOccupiedCells,
      placedThisRound: nextPlacedThisRound,
    });
  }

  return {
    ...current,
    markers: nextMarkers,
    occupiedCells: nextOccupiedCells,
    placedThisRound: nextPlacedThisRound,
    activeGuesserIndex: nextIndex,
  };
}

export function advanceToNextTurn(
  current: MatchState,
  activeParticipantIds: string[],
): MatchState {
  const nextTurnIndex = current.turnIndex + 1;
  const cappedActive = activeParticipantIds.slice(0, 12);

  if (nextTurnIndex >= current.totalTurns || cappedActive.length < 2) {
    return {
      ...current,
      phase: 'gameover',
    };
  }

  const activeSet = new Set(cappedActive);
  const validOrder = current.playerOrder.filter((id) => activeSet.has(id));
  const order = validOrder.length >= 2 ? validOrder : cappedActive;

  const nextCueGiver = order[nextTurnIndex % order.length];

  return {
    ...current,
    phase: 'cue1',
    playerOrder: order,
    turnIndex: nextTurnIndex,
    cueGiverId: nextCueGiver,
    cardChoices: dealColorCard(current.usedTargets),
    targetCellId: null,
    cue1: '',
    cue2: '',
    guessQueue: [],
    placedThisRound: [],
    activeGuesserIndex: 0,
    markers: [],
    occupiedCells: [],
    lastSummary: null,
  };
}

export function skipActivePlayerTurn(
  current: MatchState,
  targetPlayerId: string,
  activeParticipantIds: string[],
): MatchState {
  if (current.phase === 'cue1' && current.cueGiverId === targetPlayerId) {
    return advanceToNextTurn(current, activeParticipantIds);
  }

  if (current.phase === 'cue2' && current.cueGiverId === targetPlayerId) {
    return finalizeTurn(current);
  }

  if (current.phase === 'guess1' || current.phase === 'guess2') {
    const round: 1 | 2 = current.phase === 'guess1' ? 1 : 2;
    const removedIdx = current.guessQueue.indexOf(targetPlayerId);
    if (removedIdx === -1) return current;

    const nextQueue = current.guessQueue.filter((id) => id !== targetPlayerId);
    const nextPlaced = current.placedThisRound.filter((id) => id !== targetPlayerId);
    const placedThisRound = new Set(
      current.markers.filter((m) => m.round === round).map((m) => m.playerId),
    );
    const activeSet = new Set(activeParticipantIds);

    const eligibleRemaining = nextQueue.filter((id) => activeSet.has(id));
    if (
      eligibleRemaining.length === 0 ||
      eligibleRemaining.every((id) => placedThisRound.has(id))
    ) {
      if (round === 1) {
        return {
          ...current,
          guessQueue: nextQueue,
          placedThisRound: nextPlaced,
          activeGuesserIndex: 0,
          phase: 'cue2',
        };
      }
      return finalizeTurn({
        ...current,
        guessQueue: nextQueue,
        placedThisRound: nextPlaced,
        activeGuesserIndex: 0,
      });
    }

    let nextIndex = current.activeGuesserIndex;
    if (removedIdx < nextIndex) {
      nextIndex = Math.max(0, nextIndex - 1);
    }
    while (
      nextIndex < nextQueue.length &&
      (placedThisRound.has(nextQueue[nextIndex]) || !activeSet.has(nextQueue[nextIndex]))
    ) {
      nextIndex += 1;
    }

    if (nextIndex >= nextQueue.length) {
      if (round === 1) {
        return {
          ...current,
          guessQueue: nextQueue,
          placedThisRound: nextPlaced,
          activeGuesserIndex: 0,
          phase: 'cue2',
        };
      }
      return finalizeTurn({
        ...current,
        guessQueue: nextQueue,
        placedThisRound: nextPlaced,
        activeGuesserIndex: 0,
      });
    }

    return {
      ...current,
      guessQueue: nextQueue,
      placedThisRound: nextPlaced,
      activeGuesserIndex: nextIndex,
    };
  }

  return current;
}

export function updateMatchSettings(
  current: MatchState,
  patch: Partial<GameSettings>,
): MatchState {
  return {
    ...current,
    settings: {
      ...current.settings,
      ...patch,
    },
  };
}

export function resetMatchToSetup(current: MatchState): MatchState {
  return {
    ...current,
    phase: 'setup',
    playerOrder: [],
    turnIndex: 0,
    totalTurns: 0,
    cueGiverId: '',
    cardChoices: [],
    targetCellId: null,
    cue1: '',
    cue2: '',
    guessQueue: [],
    placedThisRound: [],
    activeGuesserIndex: 0,
    markers: [],
    occupiedCells: [],
    scores: {},
    exactHitCounts: {},
    cueGiverPoints: {},
    lastSummary: null,
    usedTargets: [],
  };
}
