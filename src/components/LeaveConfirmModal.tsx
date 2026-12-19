import { LogOut, X } from 'lucide-react';

interface LeaveConfirmModalProps {
  open: boolean;
  roomCode: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function LeaveConfirmModal({
  open,
  roomCode,
  onCancel,
  onConfirm,
}: LeaveConfirmModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-[#e5dfd3] bg-[#fffdf9] p-6 text-[#18181b] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">¿Salir de la sala {roomCode}?</h2>
          <button
            type="button"
            onClick={onCancel}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#f1ede5] text-[#57534e]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-sm leading-relaxed text-[#57534e]">
          Si solo cambias de pestaña o bloqueas tu teléfono, conservas tu lugar y puntaje
          automáticamente. Salir te desconectará de la sala actual.
        </p>
        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl border border-[#cfc7b8] bg-white py-2.5 text-sm font-bold text-[#18181b] hover:bg-[#f1ede5]"
          >
            Quedarme
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 text-sm font-bold text-white hover:bg-rose-700"
          >
            <LogOut className="h-4 w-4" />
            Salir
          </button>
        </div>
      </div>
    </div>
  );
}
