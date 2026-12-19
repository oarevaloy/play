import { Check, LayoutGrid, X } from 'lucide-react';
import { GAME_CATALOG } from '../games/catalog';
import type { GameId } from '../types/room';

interface GameSwitcherModalProps {
  open: boolean;
  currentGame: GameId | null;
  onClose: () => void;
  onSelectGame: (gameId: GameId | null) => Promise<void>;
}

export function GameSwitcherModal({
  open,
  currentGame,
  onClose,
  onSelectGame,
}: GameSwitcherModalProps) {
  if (!open) return null;

  const handlePick = async (gameId: GameId | null) => {
    await onSelectGame(gameId);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl border border-[#e5dfd3] bg-[#fffdf9] p-6 text-[#18181b] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-xl font-bold">Cambiar de juego</h2>
            <p className="text-xs text-[#57534e]">
              Todos los jugadores seguirán en esta misma sala automáticamente.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f1ede5] text-[#57534e] hover:bg-[#e8e2d6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {GAME_CATALOG.map((game) => {
            const active = currentGame === game.id;
            return (
              <button
                key={game.id}
                type="button"
                onClick={() => void handlePick(game.id)}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                  active
                    ? 'border-[#18181b] bg-[#f8f6f1] ring-2 ring-[#18181b]/10'
                    : 'border-[#e5dfd3] bg-white hover:bg-[#f8f6f1]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className="h-10 w-2.5 shrink-0 rounded-full"
                    style={{
                      background: `linear-gradient(180deg, ${game.accentFrom}, ${game.accentTo})`,
                    }}
                  />
                  <div>
                    <div className="font-display text-base font-bold text-[#18181b]">
                      {game.name}
                    </div>
                    <div className="text-xs text-[#57534e]">
                      {game.subtitle} · {game.playersLabel}
                    </div>
                  </div>
                </div>
                {active ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#18181b] px-2.5 py-1 text-[11px] font-bold text-white">
                    <Check className="h-3 w-3" />
                    Actual
                  </span>
                ) : (
                  <span className="text-xs font-bold text-[#d95d39]">Cambiar →</span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => void handlePick(null)}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#cfc7b8] bg-[#f8f6f1] px-4 py-3 text-xs font-bold text-[#57534e] transition hover:bg-[#efe8da] hover:text-[#18181b]"
          >
            <LayoutGrid className="h-4 w-4" />
            Volver al selector de juegos de la sala
          </button>
        </div>
      </div>
    </div>
  );
}
