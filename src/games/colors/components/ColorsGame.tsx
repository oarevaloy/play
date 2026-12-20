import React, { useEffect, useState } from 'react';
import { HelpCircle, Users, X } from 'lucide-react';
import '../colors.css';
import { soundFx } from '../sound';
import {
  useOnlineColorsEngine,
  usePracticeColorsEngine,
  type GameEngine,
} from '../useColorsEngine';
import { ColorBoard } from './ColorBoard';
import { GameOverModal } from './GameOverModal';
import { ColorsSetup } from './ColorsSetup';
import { RulesModal } from './RulesModal';
import { Scoreboard } from './Scoreboard';
import { TurnPanel } from './TurnPanel';
import type { PlayerProfile, RoomPlayerDoc } from '../../../types/room';

interface ColorsViewProps {
  engine: GameEngine;
  muted: boolean;
  onOpenGameSwitcher?: () => void;
}

const ColorsView: React.FC<ColorsViewProps> = ({
  engine,
  muted,
  onOpenGameSwitcher,
}) => {
  const { match, players, isReady, submitGuess } = engine;
  const [selectedCellId, setSelectedCellId] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showMobileScores, setShowMobileScores] = useState(false);

  useEffect(() => {
    soundFx.enabled = !muted;
  }, [muted]);

  useEffect(() => {
    setSelectedCellId(null);
  }, [match.phase, match.turnIndex]);

  const cueGiver = players.find((p) => p.id === match.cueGiverId);

  const handleQuickConfirm = (cellId: string) => {
    submitGuess(cellId);
    setSelectedCellId(null);
  };

  if (!isReady) {
    return (
      <div className="colors-scope">
        <div style={{ padding: '4rem 1rem', textAlign: 'center', color: 'var(--ink-secondary)' }}>
          Cargando Colors…
        </div>
      </div>
    );
  }

  return (
    <div className="colors-scope">
      <div className="game-shell">
        {match.phase === 'setup' ? (
          <ColorsSetup
            engine={engine}
            onOpenRules={() => setShowRules(true)}
            onOpenGameSwitcher={onOpenGameSwitcher}
          />
        ) : (
          <div style={{ maxWidth: 1460, width: '100%', margin: '0 auto' }}>
            {/* Compact sub-toolbar for Colors turn info, rules & mobile scores */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '10px 18px',
                background: 'var(--bg-surface)',
                borderBottom: '1px solid var(--border-hairline)',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="turn-badge">
                  Turno {Math.min(match.turnIndex + 1, Math.max(1, match.totalTurns))} /{' '}
                  {Math.max(1, match.totalTurns)}
                </span>
                {cueGiver && (
                  <span style={{ fontSize: '0.84rem', color: 'var(--ink-secondary)' }}>
                    Pistas: <strong style={{ color: 'var(--ink-primary)' }}>{cueGiver.name}</strong>
                  </span>
                )}
                {match.cue1 && (
                  <span className="tiny-tag">
                    «{match.cue1}»{match.cue2 ? ` · «${match.cue2}»` : ''}
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="mobile-players-btn"
                  onClick={() => setShowMobileScores(true)}
                >
                  <Users size={14} />
                  <span>Puntos ({players.length})</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowRules(true)}
                  title="Reglas de Colors"
                >
                  <HelpCircle size={14} />
                  <span>Reglas</span>
                </button>
              </div>
            </div>

            <div className="play-workspace">
              <div className="board-column">
                <ColorBoard
                  engine={engine}
                  selectedCellId={selectedCellId}
                  onSelectCell={(id) => setSelectedCellId(id)}
                  onQuickConfirmCell={handleQuickConfirm}
                />
              </div>

              <aside className="side-rail">
                <TurnPanel
                  engine={engine}
                  selectedCellId={selectedCellId}
                  onSelectCell={(id) => setSelectedCellId(id)}
                />
                <div className="desktop-scoreboard-slot">
                  <Scoreboard engine={engine} />
                </div>
              </aside>
            </div>
          </div>
        )}

        {showRules && <RulesModal onClose={() => setShowRules(false)} />}

        {match.phase === 'gameover' && (
          <GameOverModal engine={engine} onOpenGameSwitcher={onOpenGameSwitcher} />
        )}

        {showMobileScores && (
          <div
            className="modal-backdrop"
            style={{ alignItems: 'flex-end', padding: 0 }}
            onClick={() => setShowMobileScores(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Marcador de Colors"
          >
            <div className="drawer-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header" style={{ marginBottom: 10 }}>
                <h3 style={{ margin: 0 }}>Jugadores y puntos</h3>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setShowMobileScores(false)}
                >
                  <X size={18} />
                </button>
              </div>
              <Scoreboard engine={engine} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export interface OnlineColorsGameProps {
  roomCode: string;
  myUid: string;
  isHost: boolean;
  roomPlayers: RoomPlayerDoc[];
  muted: boolean;
  onKickPlayer: (targetUid: string) => Promise<void>;
  onOpenGameSwitcher: () => void;
}

export const OnlineColorsGame: React.FC<OnlineColorsGameProps> = ({
  roomCode,
  myUid,
  isHost,
  roomPlayers,
  muted,
  onKickPlayer,
  onOpenGameSwitcher,
}) => {
  const engine = useOnlineColorsEngine({
    roomCode,
    myUid,
    isHost,
    roomPlayers,
    onKickPlayer,
  });

  return (
    <ColorsView
      engine={engine}
      muted={muted}
      onOpenGameSwitcher={onOpenGameSwitcher}
    />
  );
};

export interface PracticeColorsGameProps {
  profile: PlayerProfile;
  muted: boolean;
}

export const PracticeColorsGame: React.FC<PracticeColorsGameProps> = ({
  profile,
  muted,
}) => {
  const engine = usePracticeColorsEngine(profile);
  return <ColorsView engine={engine} muted={muted} />;
};
