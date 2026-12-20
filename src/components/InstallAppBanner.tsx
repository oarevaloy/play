import { useEffect, useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';

const DISMISS_STORAGE_KEY = 'play_pwa_install_dismissed_v1';
const DISMISS_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches
  );
}

function isIosDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  const platform = window.navigator.platform || '';
  const isClassicIos = /iPad|iPhone|iPod/i.test(ua);
  const isIpadOs = platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  return isClassicIos || isIpadOs;
}

function isIosSafari(): boolean {
  if (!isIosDevice()) return false;
  const ua = window.navigator.userAgent || '';
  // Exclude third-party iOS browsers that cannot add directly to Home Screen like Safari
  return /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
}

function wasRecentlyDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

interface InstallAppBannerProps {
  /** Hide during active gameplay so boards and keyboards stay unobstructed */
  hidden?: boolean;
}

export function InstallAppBanner({ hidden = false }: InstallAppBannerProps) {
  const [dismissed, setDismissed] = useState<boolean>(() => wasRecentlyDismissed());
  const [standalone, setStandalone] = useState<boolean>(() => isRunningStandalone());
  const [ios, setIos] = useState<boolean>(() => isIosDevice());
  const [iosSafari, setIosSafari] = useState<boolean>(() => isIosSafari());
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosSteps, setShowIosSteps] = useState(false);

  useEffect(() => {
    setStandalone(isRunningStandalone());
    setIos(isIosDevice());
    setIosSafari(isIosSafari());

    const mq = window.matchMedia('(display-mode: standalone)');
    const onModeChange = () => setStandalone(isRunningStandalone());
    mq.addEventListener?.('change', onModeChange);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      mq.removeEventListener?.('change', onModeChange);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // ignore storage errors
    }
  };

  const handleNativeInstall = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setStandalone(true);
      }
      setDeferredPrompt(null);
    } catch {
      // ignore
    }
  };

  if (hidden || standalone || dismissed) return null;
  if (!ios && !deferredPrompt) return null;

  return (
    <aside
      aria-label="Sugerencia para instalar Play en tu pantalla de inicio"
      className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto w-full max-w-lg rounded-2xl border border-[#cfc7b8] bg-[#fffdf9]/98 p-3.5 text-[#18181b] shadow-xl backdrop-blur-md">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#18181b] text-white shadow-xs">
            <Smartphone className="h-5 w-5 text-amber-400" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-display text-sm font-bold leading-tight text-[#18181b]">
                  Instala Play en tu pantalla de inicio
                </p>
                <p className="mt-0.5 text-xs leading-snug text-[#57534e]">
                  Ábrelo a pantalla completa como app, sin barras del navegador.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDismiss}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#f1ede5] text-[#57534e] hover:bg-[#e8e2d6]"
                aria-label="Cerrar sugerencia de instalación"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {ios ? (
              <div className="mt-2.5">
                {iosSafari ? (
                  showIosSteps ? (
                    <ol className="space-y-1.5 rounded-xl border border-[#e5dfd3] bg-[#f8f6f1] p-2.5 text-xs text-[#18181b]">
                      <li className="flex items-center gap-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#18181b] text-[10px] font-bold text-white">
                          1
                        </span>
                        <span className="flex flex-wrap items-center gap-1">
                          Toca el botón{' '}
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-white px-1.5 py-0.5 font-semibold text-sky-700 ring-1 ring-[#e5dfd3]">
                            <Share className="h-3 w-3" />
                            Compartir
                          </span>{' '}
                          en la barra inferior de Safari.
                        </span>
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#18181b] text-[10px] font-bold text-white">
                          2
                        </span>
                        <span className="flex flex-wrap items-center gap-1">
                          Selecciona{' '}
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-white px-1.5 py-0.5 font-semibold text-[#18181b] ring-1 ring-[#e5dfd3]">
                            <PlusSquare className="h-3 w-3" />
                            Agregar a inicio
                          </span>
                          .
                        </span>
                      </li>
                    </ol>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowIosSteps(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#18181b] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#27272a]"
                      >
                        <Share className="h-3.5 w-3.5" />
                        Ver cómo instalar
                      </button>
                      <span className="text-[11px] text-[#57534e]">
                        Safari → Compartir → Agregar a inicio
                      </span>
                    </div>
                  )
                ) : (
                  <p className="rounded-xl border border-[#e5dfd3] bg-[#f8f6f1] px-2.5 py-2 text-xs text-[#57534e]">
                    Abre esta página en <strong className="text-[#18181b]">Safari</strong>, toca{' '}
                    <strong className="text-[#18181b]">Compartir</strong> y luego{' '}
                    <strong className="text-[#18181b]">Agregar a inicio</strong>.
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleNativeInstall()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#18181b] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#27272a]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Instalar app
                </button>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[#57534e] hover:bg-[#f1ede5]"
                >
                  Ahora no
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
