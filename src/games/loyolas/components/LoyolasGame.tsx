import React, { useEffect, useState } from 'react';
import { HelpCircle, Users, X } from 'lucide-react';
import '../loyolas.css';
import { soundFx } from '../sound';
import {
  useOnlineLoyolasEngine,
  usePracticeLoyolasEngine,
  type GameEngine,
} from '../useLoyolasEngine';
import { ColorBoard } from './ColorBoard';
import { GameOverModal } from './GameOverModal';
import { LoyolasSetup } from './LoyolasSetup';
import { RulesModal } from './RulesModal';
import { Scoreboard } from './Scoreboard';
import { TurnPanel } from './TurnPanel';
import type { PlayerProfile, RoomPlayerDoc } from '../../../types/room';

interface LoyolasViewProps {
  engine: GameEngine;
  muted: boolean;
  onOpenGameSwitcher?: () => void;
}

const LoyolasView: React.FC<LoyolasViewProps> = ({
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
      <div className="loyolas-scope">
        <div style={{ padding: '4rem 1rem', textAlign: 'center', color: 'var(--ink-secondary)' }}>
          Cargando Loyolas…
        </div>
      </div>
    );
  }

  return (
    <div className="loyolas-scope">
      <div className="game-shell">
        {match.phase === 'setup' ? (
          <LoyolasSetup
            engine={engine}
            onOpenRules={() => setShowRules(true)}
            onOpenGameSwitcher={onOpenGameSwitcher}
          />
        ) : (
          <div style={{ maxWidth: 1460, width: '100%', margin: '0 auto' }}>
            {/* Compact sub-toolbar for Loyolas turn info, rules & mobile scores */}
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
                  title="Reglas de Loyolas"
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
            aria-label="Marcador de Loyolas"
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

export interface OnlineLoyolasGameProps {
  roomCode: string;
  myUid: string;
  isHost: boolean;
  roomPlayers: RoomPlayerDoc[];
  muted: boolean;
  onKickPlayer: (targetUid: string) => Promise<void>;
  onOpenGameSwitcher: () => void;
}

export const OnlineLoyolasGame: React.FC<OnlineLoyolasGameProps> = ({
  roomCode,
  myUid,
  isHost,
  roomPlayers,
  muted,
  onKickPlayer,
  onOpenGameSwitcher,
}) => {
  const engine = useOnlineLoyolasEngine({
    roomCode,
    myUid,
    isHost,
    roomPlayers,
    onKickPlayer,
  });

  return (
    <LoyolasView
      engine={engine}
      muted={muted}
      onOpenGameSwitcher={onOpenGameSwitcher}
    />
  );
};

export interface PracticeLoyolasGameProps {
  profile: PlayerProfile;
  muted: boolean;
}

export const PracticeLoyolasGame: React.FC<PracticeLoyolasGameProps> = ({
  profile,
  muted,
}) => {
  const engine = usePracticeLoyolasEngine(profile);
  return <LoyolasView engine={engine} muted={muted} />;
};
