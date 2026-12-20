import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Crown,
  Flame,
  Play,
  Repeat,
  RotateCw,
  SkipForward,
  Trophy,
  Users,
} from 'lucide-react';
import '../wordaround.css';
import { getActiveWord, RING_META, type DifficultyMode } from '../words';
import type { WordARoundState } from '../types';
import {
  advanceWordARoundRound,
  claimWordARoundWin,
  createWaitingWordARoundState,
  ensureWordARoundDoc,
  startWordARoundMatch,
  subscribeToWordARound,
  updateWordARoundSettings,
} from '../service';
import {
  playNewCardSound,
  playVictoryFanfare,
  playWinChime,
} from '../sounds';
import { WordRingCard } from './WordRingCard';
import { useScreenWakeLock } from '../../../lib/wakeLock';
import type { RoomPlayerDoc } from '../../../types/room';

interface WordARoundGameProps {
  roomCode: string;
  myUid: string;
  myName: string;
  isHost: boolean;
  hostName: string;
  roomPlayers: RoomPlayerDoc[];
  muted: boolean;
  onOpenGameSwitcher: () => void;
}

export const WordARoundGame: React.FC<WordARoundGameProps> = ({
  roomCode,
  myUid,
  myName,
  isHost,
  hostName,
  roomPlayers,
  muted,
  onOpenGameSwitcher,
}) => {
  const [game, setGame] = useState<WordARoundState>(() => createWaitingWordARoundState());
  const [ready, setReady] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [actionBusy, setActionBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const claimingRoundRef = useRef<number | null>(null);
  const prevRoundIndexRef = useRef<number>(0);
  const prevRoundStatusRef = useRef<string>('');
  const prevStatusRef = useRef<string>('');

  // Keep mobile screen awake while actively playing
  useScreenWakeLock(game.status === 'playing');

  useEffect(() => {
    let initialized = false;
    const unsub = subscribeToWordARound(
      roomCode,
      (nextState, exists) => {
        setGame(nextState);
        setReady(true);
        if (!exists && isHost && !initialized) {
          initialized = true;
          void ensureWordARoundDoc(roomCode, 10, 'mixto').catch(() => {});
        }
      },
      () => setReady(true),
    );
    return () => unsub();
  }, [roomCode, isHost]);

  const activeWord = getActiveWord(game.currentCard);
  const activeMeta = RING_META[game.currentCard.activeRing];

  // Audio cues on state changes
  useEffect(() => {
    if (game.status === 'playing' && game.roundIndex !== prevRoundIndexRef.current) {
      claimingRoundRef.current = null;
      if (prevRoundIndexRef.current > 0) {
        playNewCardSound(muted);
      }
      prevRoundIndexRef.current = game.roundIndex;
    }

    if (game.roundStatus === 'won' && prevRoundStatusRef.current !== 'won') {
      playWinChime(muted);
    }

    if (game.status === 'finished' && prevStatusRef.current !== 'finished') {
      playVictoryFanfare(muted);
    }

    prevRoundStatusRef.current = game.roundStatus;
    prevStatusRef.current = game.status;
  }, [game.status, game.roundIndex, game.roundStatus, muted]);

  // Live elapsed timer
  useEffect(() => {
    if (game.status !== 'playing' || game.roundStatus !== 'active') return;
    const startedMs = game.roundStartedAt || Date.now();
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startedMs) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [game.status, game.roundStatus, game.roundStartedAt]);

  // Host auto-advance after 3.8s
  useEffect(() => {
    if (!isHost) return;
    if (game.status !== 'playing' || game.roundStatus === 'active') return;
    const timer = window.setTimeout(() => {
      void advanceWordARoundRound(roomCode).catch(() => {});
    }, 3800);
    return () => window.clearTimeout(timer);
  }, [isHost, game.status, game.roundStatus, game.roundIndex, roomCode]);

  const handleRingSolve = useCallback(async () => {
    if (game.status !== 'playing' || game.roundStatus !== 'active') return;
    if (claimingRoundRef.current === game.roundIndex) return;
    claimingRoundRef.current = game.roundIndex;
    try {
      const res = await claimWordARoundWin(roomCode, myUid, myName);
      if (!res.won) {
        claimingRoundRef.current = null;
      }
    } catch {
      claimingRoundRef.current = null;
    }
  }, [game.status, game.roundStatus, game.roundIndex, roomCode, myUid, myName]);

  const handleStartOrRestart = async () => {
    if (!isHost || actionBusy) return;
    setActionBusy(true);
    setErrorMsg(null);
    try {
      await startWordARoundMatch(roomCode, game.totalRounds, game.difficulty);
      playNewCardSound(muted);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo iniciar la partida.');
    } finally {
      setActionBusy(false);
    }
  };

  const rankedPlayers = useMemo(() => {
    return roomPlayers
      .map((p) => {
        const s = game.scores[p.uid] || { score: 0, cardsWon: 0, streak: 0 };
        return {
          ...p,
          score: s.score,
          cardsWon: s.cardsWon,
          streak: s.streak,
        };
      })
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.cardsWon !== a.cardsWon) return b.cardsWon - a.cardsWon;
        return a.joinedAt - b.joinedAt;
      });
  }, [roomPlayers, game.scores]);

  if (!ready) {
    return (
      <div className="wordaround-scope">
        <div className="centered-state">
          <div className="spinner-ring" aria-hidden="true" />
          <p>Cargando WordARound…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="wordaround-scope">
      <div className="app-shell" style={{ minHeight: 'calc(100dvh - 56px)', paddingTop: 12 }}>
        {errorMsg && (
          <div role="alert" className="round-banner is-skipped">
            <strong>{errorMsg}</strong>
          </div>
        )}

        <main className="room-layout">
          <div className="room-topbar" style={{ padding: '10px 14px' }}>
            <div className="room-topbar-left">
              <div className="brand-emblem" aria-hidden="true">
                <span className="emblem-ring r1" />
                <span className="emblem-ring r2" />
                <span className="emblem-ring r3" />
              </div>
              <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
                WordARound
              </strong>
            </div>

            <div className="room-topbar-right">
              {game.status === 'playing' && (
                <>
                  <span className="round-badge">
                    Ronda {game.roundIndex}/{game.totalRounds}
                  </span>
                  <span className="timer-badge">
                    <Clock size={14} />
                    <span>{elapsedSec}s</span>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="room-body-grid">
            <section className="room-stage">
              {game.status === 'waiting' && (
                <div className="waiting-card">
                  <p className="eyebrow-label">CONFIGURACIÓN · WORDAROUND</p>
                  <h1>¡Prepárate para tocar!</h1>
                  <p className="waiting-subtitle">
                    Encuentra la palabra oculta en el anillo activo y toca su{' '}
                    <strong>1.ª y 2.ª letra</strong> en sentido horario antes que nadie.
                  </p>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                      gap: 12,
                      width: '100%',
                      maxWidth: 420,
                      margin: '16px auto',
                      textAlign: 'left',
                    }}
                  >
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem', fontWeight: 700 }}>
                      Rondas
                      <select
                        disabled={!isHost}
                        value={game.totalRounds}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setGame((prev) => ({ ...prev, totalRounds: val }));
                          if (isHost) void updateWordARoundSettings(roomCode, { totalRounds: val });
                        }}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 12,
                          border: '1px solid var(--border-strong)',
                          background: '#fff',
                          fontWeight: 600,
                        }}
                      >
                        {[5, 10, 15, 20].map((n) => (
                          <option key={n} value={n}>
                            {n} rondas
                          </option>
                        ))}
                      </select>
                    </label>

                    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem', fontWeight: 700 }}>
                      Anillos / dificultad
                      <select
                        disabled={!isHost}
                        value={game.difficulty}
                        onChange={(e) => {
                          const val = e.target.value as DifficultyMode;
                          setGame((prev) => ({ ...prev, difficulty: val }));
                          if (isHost) void updateWordARoundSettings(roomCode, { difficulty: val });
                        }}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 12,
                          border: '1px solid var(--border-strong)',
                          background: '#fff',
                          fontWeight: 600,
                        }}
                      >
                        <option value="mixto">Mixto (3 anillos)</option>
                        <option value="facil">Fácil (Interior · 5-6 letras)</option>
                        <option value="medio">Medio (Central · 7-8 letras)</option>
                        <option value="dificil">Difícil (Exterior · 9-11 letras)</option>
                      </select>
                    </label>
                  </div>

                  <div className="waiting-meta-row">
                    <span>
                      <Users size={15} /> {roomPlayers.length}{' '}
                      {roomPlayers.length === 1 ? 'jugador listo' : 'jugadores listos'}
                    </span>
                    <span>·</span>
                    <span>{game.totalRounds} rondas</span>
                    <span>·</span>
                    <span>Modo {game.difficulty}</span>
                  </div>

                  {isHost ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
                      <button
                        type="button"
                        id="btn-start-wordaround"
                        className="btn-primary btn-lg"
                        disabled={actionBusy}
                        onClick={() => void handleStartOrRestart()}
                      >
                        <Play size={18} />
                        <span>{actionBusy ? 'Iniciando...' : '¡Empezar partida!'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={onOpenGameSwitcher}
                      >
                        <Repeat size={15} />
                        <span>Cambiar de juego</span>
                      </button>
                    </div>
                  ) : (
                    <p className="waiting-host-note">
                      Esperando a que <strong>{hostName}</strong> inicie la partida...
                    </p>
                  )}
                </div>
              )}

              {game.status === 'playing' && (
                <>
                  <div className="card-status-slot">
                    {game.roundStatus === 'won' ? (
                      <div className="round-banner is-won" role="status">
                        <Trophy size={20} className="banner-icon" />
                        <div className="banner-copy">
                          <strong>
                            ¡{game.roundWinnerName} acertó «{game.roundWinWord}»!
                          </strong>
                          <span>
                            +{game.roundWinPoints} pts ({activeMeta.basePoints} base +{' '}
                            {Math.max(0, game.roundWinPoints - activeMeta.basePoints)} rapidez) ·
                            Siguiente tarjeta...
                          </span>
                        </div>
                      </div>
                    ) : game.roundStatus === 'skipped' ? (
                      <div className="round-banner is-skipped" role="status">
                        <SkipForward size={20} className="banner-icon" />
                        <div className="banner-copy">
                          <strong>La palabra era «{game.roundWinWord}»</strong>
                          <span>Pasando a la siguiente tarjeta...</span>
                        </div>
                      </div>
                    ) : (
                      <div
                        className="ring-instruction-bar"
                        style={{ borderLeftColor: activeMeta.hex }}
                      >
                        <span
                          className="ring-color-dot"
                          style={{ backgroundColor: activeMeta.hex }}
                          aria-hidden="true"
                        />
                        <span className="status-slot-text">
                          <strong>{activeMeta.label}</strong>: toca las 2 primeras letras ·{' '}
                          {activeMeta.basePoints} base +{' '}
                          {Math.max(0, Math.round(50 * Math.max(0, 1 - elapsedSec / 20)))} rapidez
                        </span>
                      </div>
                    )}
                  </div>

                  <WordRingCard
                    card={game.currentCard}
                    isSolved={game.roundStatus !== 'active'}
                    solvedWord={game.roundWinWord || activeWord}
                    roundKey={game.roundIndex}
                    onRingSolve={() => void handleRingSolve()}
                  />

                  {isHost && game.roundStatus !== 'active' && (
                    <div className="host-controls-bar">
                      <button
                        type="button"
                        id="btn-host-next-wordaround"
                        className="btn-primary"
                        onClick={() => void advanceWordARoundRound(roomCode).catch(() => {})}
                      >
                        <Play size={15} />
                        <span>
                          {game.roundIndex >= game.totalRounds
                            ? 'Ver podio final'
                            : 'Siguiente tarjeta ahora'}
                        </span>
                      </button>
                    </div>
                  )}
                </>
              )}

              {game.status === 'finished' && (
                <div className="podium-card">
                  <Trophy size={42} className="podium-trophy-icon" />
                  <p className="eyebrow-label">PARTIDA FINALIZADA</p>
                  <h1>
                    {rankedPlayers[0]
                      ? `¡${rankedPlayers[0].name} gana la partida!`
                      : '¡Gran partida!'}
                  </h1>
                  <p className="waiting-subtitle">
                    Clasificación final tras {game.totalRounds} tarjetas.
                  </p>

                  <ol className="podium-list">
                    {rankedPlayers.map((p, idx) => (
                      <li key={p.uid} className={`podium-row ${idx === 0 ? 'is-winner' : ''}`}>
                        <span className="podium-rank">#{idx + 1}</span>
                        <span className="avatar-badge" style={{ backgroundColor: p.color }}>
                          {p.avatarEmoji || p.name.charAt(0).toUpperCase()}
                        </span>
                        <div className="podium-player-info">
                          <strong>{p.name}</strong>
                          <small>
                            {p.cardsWon} {p.cardsWon === 1 ? 'tarjeta' : 'tarjetas'}
                          </small>
                        </div>
                        <strong className="podium-score">{p.score} pts</strong>
                      </li>
                    ))}
                  </ol>

                  <div className="podium-actions">
                    {isHost ? (
                      <>
                        <button
                          type="button"
                          id="btn-play-again-wordaround"
                          className="btn-primary btn-lg"
                          disabled={actionBusy}
                          onClick={() => void handleStartOrRestart()}
                        >
                          <RotateCw size={17} />
                          <span>Jugar otra partida</span>
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          onClick={onOpenGameSwitcher}
                        >
                          <Repeat size={15} />
                          <span>Cambiar de juego</span>
                        </button>
                      </>
                    ) : (
                      <p className="waiting-host-note">
                        El anfitrión ({hostName}) puede iniciar una revancha o cambiar de juego.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </section>

            <aside className="scoreboard-panel" aria-label="Marcador de jugadores">
              <div className="panel-card">
                <div className="panel-heading">
                  <Crown size={18} />
                  <h2>Marcador ({rankedPlayers.length})</h2>
                </div>

                <ul className="scoreboard-list">
                  {rankedPlayers.map((player, index) => {
                    const isMe = player.uid === myUid;
                    return (
                      <li
                        key={player.uid}
                        className={`scoreboard-row ${isMe ? 'is-me' : ''} ${
                          game.roundWinnerId === player.uid ? 'is-round-winner' : ''
                        }`}
                      >
                        <span className="score-pos">{index + 1}</span>
                        <span className="avatar-badge" style={{ backgroundColor: player.color }}>
                          {player.avatarEmoji || player.name.charAt(0).toUpperCase()}
                        </span>
                        <div className="score-player-meta">
                          <div className="score-player-name-line">
                            <strong>
                              {player.name}
                              {isMe ? ' (Tú)' : ''}
                            </strong>
                            {player.isHost && <span className="host-tag">Anfitrión</span>}
                          </div>
                          <div className="score-player-sub">
                            <span>{player.cardsWon} aciertos</span>
                            {player.streak >= 2 && (
                              <span className="mini-streak">
                                <Flame size={12} /> {player.streak}
                              </span>
                            )}
                          </div>
                        </div>
                        <strong className="score-points">{player.score}</strong>
                      </li>
                    );
                  })}
                </ul>

                <div className="scoreboard-scoring-note">
                  <strong>Puntuación:</strong> Base del anillo (Exterior 100 · Medio 80 · Interior
                  60) + bono de rapidez de hasta <strong>+50 pts</strong> en los primeros 20 s.
                </div>
              </div>
            </aside>
          </div>
        </main>
      </div>
    </div>
  );
};
