import React from 'react';
import { Bot, HelpCircle, Play, Repeat, Trash2, UserX } from 'lucide-react';
import loyolasLogo from '../assets/loyolas-logo.webp';
import type { GameEngine } from '../useLoyolasEngine';

interface LoyolasSetupProps {
  engine: GameEngine;
  onOpenRules: () => void;
  onOpenGameSwitcher?: () => void;
}

export const LoyolasSetup: React.FC<LoyolasSetupProps> = ({
  engine,
  onOpenRules,
  onOpenGameSwitcher,
}) => {
  const {
    mode,
    match,
    players,
    isHost,
    updateSettings,
    addBot,
    removeBot,
    removePlayer,
    startGame,
  } = engine;

  const canStart = players.length >= 2;
  const totalTurns = players.length * match.settings.roundsPerPlayer;

  return (
    <div className="setup-container">
      <div className="setup-grid">
        {/* Left: Players & Bots */}
        <section className="studio-card">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 14,
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <img
                src={loyolasLogo}
                alt="Loyolas"
                style={{ width: 36, height: 36, borderRadius: 10, objectFit: 'cover' }}
              />
              <div>
                <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Loyolas</h2>
                <p className="studio-card-sub" style={{ margin: 0 }}>
                  Caja de 480 crayolas · {players.length} participantes
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenRules}
            >
              <HelpCircle size={15} />
              Reglas
            </button>
          </div>

          <div className="setup-players-list" style={{ marginBottom: 14 }}>
            {players.map((p) => {
              const isAbsent = !p.isBot && !p.isOnline;
              return (
                <div
                  key={p.id}
                  className={`score-row ${p.isMe ? 'is-me' : ''} ${isAbsent ? 'is-offline' : ''}`}
                >
                  <div className="player-identity">
                    <div className="player-avatar" style={{ backgroundColor: p.color }}>
                      {p.avatarEmoji || p.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="player-name-wrap">
                      <span className="player-name">{p.name}</span>
                      {p.isMe && <span className="tiny-tag you">Tú</span>}
                      {p.isHost && <span className="tiny-tag host">Anfitrión</span>}
                      {p.isBot && <span className="tiny-tag">Bot</span>}
                      {isAbsent && <span className="tiny-tag offline">Ausente</span>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {isHost && p.isBot && (
                      <button
                        type="button"
                        className="host-mini-btn danger"
                        onClick={() => removeBot(p.id)}
                        title={`Quitar a ${p.name}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    {isHost && mode === 'online' && !p.isBot && !p.isMe && (
                      <button
                        type="button"
                        className="host-mini-btn danger"
                        onClick={() => removePlayer(p.id)}
                        title={`Quitar a ${p.name}`}
                      >
                        <UserX size={13} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {isHost && (
            <button
              type="button"
              className="btn btn-secondary btn-full"
              disabled={match.bots.length >= 4 || players.length >= 12}
              onClick={addBot}
            >
              <Bot size={16} />
              Agregar Bot ({match.bots.length}/4)
            </button>
          )}
        </section>

        {/* Right: Settings & Start */}
        <section className="studio-card">
          <h2 style={{ marginBottom: 4 }}>Configuración de partida</h2>
          <p className="studio-card-sub" style={{ marginBottom: 18 }}>
            Ajusta los turnos y el ritmo antes de comenzar.
          </p>

          <div className="setting-group">
            <span className="setting-label">Turnos como guía por jugador</span>
            <div className="segmented">
              {[1, 2, 3].map((rounds) => (
                <button
                  key={rounds}
                  type="button"
                  disabled={!isHost}
                  className={match.settings.roundsPerPlayer === rounds ? 'active' : ''}
                  onClick={() => updateSettings({ roundsPerPlayer: rounds })}
                >
                  {rounds} {rounds === 1 ? 'vez' : 'veces'}
                </button>
              ))}
            </div>
            <p className="setting-hint">
              Total estimado: <strong>{totalTurns} turnos</strong> ({players.length} jugadores ×{' '}
              {match.settings.roundsPerPlayer}).
            </p>
          </div>

          <div className="setting-group">
            <span className="setting-label">Ritmo de adivinanza</span>
            <div className="segmented two-col">
              <button
                type="button"
                disabled={!isHost}
                className={match.settings.turnMode === 'sequential' ? 'active' : ''}
                onClick={() => updateSettings({ turnMode: 'sequential' })}
              >
                Clásico por turnos
              </button>
              <button
                type="button"
                disabled={!isHost}
                className={match.settings.turnMode === 'simultaneous' ? 'active' : ''}
                onClick={() => updateSettings({ turnMode: 'simultaneous' })}
              >
                Simultáneo rápido
              </button>
            </div>
          </div>

          {isHost ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 18 }}>
              <button
                id="loyolas-start-btn"
                type="button"
                className="btn btn-primary btn-full"
                disabled={!canStart}
                onClick={startGame}
              >
                <Play size={16} />
                {canStart
                  ? `Iniciar Loyolas (${players.length} jugadores)`
                  : 'Agrega al menos 1 jugador o bot'}
              </button>
              {mode === 'online' && onOpenGameSwitcher && (
                <button
                  type="button"
                  className="btn btn-secondary btn-full"
                  onClick={onOpenGameSwitcher}
                >
                  <Repeat size={15} />
                  Elegir otro juego
                </button>
              )}
            </div>
          ) : (
            <p className="turn-desc" style={{ textAlign: 'center', padding: '12px 0' }}>
              Esperando a que el anfitrión inicie la partida de Loyolas…
            </p>
          )}
        </section>
      </div>
    </div>
  );
};
