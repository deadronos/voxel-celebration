import {
  type FC,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { buildShareUrl, sanitizeGreeting } from '@/utils/urlParams';

export interface HudProps {
  seed: number;
  greeting: string;
  draftGreeting: string;
  defaultGreeting: string;
  maxGreetingLength: number;
  autoRotate: boolean;
  muted: boolean;
  expanded: boolean;
  shareOpen: boolean;
  hasInteracted: boolean;
  reducedMotion: boolean;
  onDraftGreetingChange: (value: string) => void;
  onCommitGreeting: () => void;
  onResetGreeting: () => void;
  onFinale: () => void;
  onNewVillage: () => void;
  onToggleAutoRotate: () => void;
  onResetCamera: () => void;
  onToggleMute: () => void;
  onToggleExpanded: () => void;
  onToggleShare: () => void;
  onCloseShare: () => void;
  onDismissHint?: () => void;
}

const HINT_AUTO_FADE_MS = 6000;
const COPIED_RESET_MS = 2000;

const stopBubble = (event: SyntheticEvent) => {
  event.stopPropagation();
};

const stopAndRun = (handler: () => void) => (event: ReactMouseEvent<HTMLButtonElement>) => {
  event.stopPropagation();
  handler();
};

const iconBtnClass =
  'inline-flex items-center justify-center w-9 h-9 rounded-lg border border-transparent text-indigo-100/90 hover:text-white hover:bg-indigo-300/15 hover:border-indigo-200/20 active:scale-95 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300/80';

const activeBtnClass = 'bg-indigo-400/25 border-indigo-200/35 text-white';

const SHORTCUT_ITEMS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'Space', label: 'Launch rocket' },
  { key: 'F', label: 'Grand finale' },
  { key: 'R', label: 'Reset camera' },
  { key: 'N', label: 'New village' },
  { key: 'M', label: 'Toggle audio' },
  { key: 'H / ?', label: 'Toggle controls' },
  { key: 'Esc', label: 'Close dialog' },
];

export const Hud: FC<HudProps> = ({
  seed,
  greeting,
  draftGreeting,
  defaultGreeting,
  maxGreetingLength,
  autoRotate,
  muted,
  expanded,
  shareOpen,
  hasInteracted,
  reducedMotion,
  onDraftGreetingChange,
  onCommitGreeting,
  onResetGreeting,
  onFinale,
  onNewVillage,
  onToggleAutoRotate,
  onResetCamera,
  onToggleMute,
  onToggleExpanded,
  onToggleShare,
  onCloseShare,
  onDismissHint,
}) => {
  const [hintDismissed, setHintDismissed] = useState(false);
  const [hintTimedOut, setHintTimedOut] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showFallbackUrl, setShowFallbackUrl] = useState(false);

  const shareTriggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const fallbackInputRef = useRef<HTMLInputElement>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasShareOpenRef = useRef(shareOpen);
  const restoreFocusOnCloseRef = useRef(false);

  const showHint = !hintDismissed && !hintTimedOut && !hasInteracted;

  useEffect(() => {
    if (hintDismissed || hasInteracted) {
      return;
    }

    const timerId = setTimeout(() => {
      setHintTimedOut(true);
    }, HINT_AUTO_FADE_MS);

    return () => {
      clearTimeout(timerId);
    };
  }, [hintDismissed, hasInteracted]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!shareOpen) {
      setShowFallbackUrl(false);
      if (wasShareOpenRef.current && restoreFocusOnCloseRef.current) {
        shareTriggerRef.current?.focus();
      }
      restoreFocusOnCloseRef.current = false;
    }
    wasShareOpenRef.current = shareOpen;
  }, [shareOpen]);

  // Close popover on outside pointerdown without stealing focus from clicked elements
  useEffect(() => {
    if (!shareOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) {
        return;
      }
      if (dialogRef.current?.contains(target) || shareTriggerRef.current?.contains(target)) {
        return;
      }
      restoreFocusOnCloseRef.current = false;
      onCommitGreeting();
      onCloseShare();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        restoreFocusOnCloseRef.current = true;
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onCloseShare, onCommitGreeting, shareOpen]);

  const shareUrl = useMemo(() => {
    const baseHref = typeof window !== 'undefined' ? window.location.href : 'https://localhost/';
    return buildShareUrl(baseHref, {
      greeting,
      seed,
      defaultGreeting,
    });
  }, [defaultGreeting, greeting, seed]);

  const handleDismissHint = useCallback(() => {
    setHintDismissed(true);
    onDismissHint?.();
  }, [onDismissHint]);

  const handleCopyShareLink = useCallback(async () => {
    onCommitGreeting();

    const sanitizedDraft = sanitizeGreeting(draftGreeting);
    const baseHref = typeof window !== 'undefined' ? window.location.href : 'https://localhost/';
    const urlToCopy = buildShareUrl(baseHref, {
      greeting: sanitizedDraft,
      seed,
      defaultGreeting,
    });

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(urlToCopy);
        setShowFallbackUrl(false);
        setCopied(true);
        if (copiedTimerRef.current !== null) {
          clearTimeout(copiedTimerRef.current);
        }
        copiedTimerRef.current = setTimeout(() => {
          setCopied(false);
          copiedTimerRef.current = null;
        }, COPIED_RESET_MS);
        return;
      }
      throw new Error('Clipboard API unavailable');
    } catch {
      setCopied(false);
      setShowFallbackUrl(true);
      requestAnimationFrame(() => {
        fallbackInputRef.current?.select();
      });
    }
  }, [defaultGreeting, draftGreeting, onCommitGreeting, seed]);

  const handleFormSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      void handleCopyShareLink();
    },
    [handleCopyShareLink]
  );

  const handleCloseButton = useCallback(() => {
    restoreFocusOnCloseRef.current = true;
    onCommitGreeting();
    onCloseShare();
  }, [onCloseShare, onCommitGreeting]);

  const sanitizedDraftGreeting = sanitizeGreeting(draftGreeting);
  const isGreetingCustomized =
    greeting !== defaultGreeting || sanitizedDraftGreeting !== defaultGreeting;
  const fadeClass = reducedMotion ? 'transition-none' : 'transition-opacity duration-500';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Auto-fading bottom-center hint pill */}
      <div
        aria-hidden={!showHint}
        onPointerDown={stopBubble}
        onPointerUp={stopBubble}
        onWheel={stopBubble}
        className={`absolute bottom-20 sm:bottom-5 left-1/2 -translate-x-1/2 max-w-[calc(100vw-2rem)] flex items-center gap-2 sm:gap-2.5 px-3 sm:px-3.5 py-1.5 rounded-full bg-[#0a0f24]/70 backdrop-blur-md border border-indigo-200/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)] text-indigo-100/90 text-[10px] sm:text-[11px] tracking-wider whitespace-nowrap ${fadeClass} ${
          showHint ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <span>Click to launch · Drag to orbit · Scroll to zoom</span>
        <button
          type="button"
          aria-label="Dismiss interaction hint"
          title="Dismiss hint"
          tabIndex={showHint ? 0 : -1}
          onClick={stopAndRun(handleDismissHint)}
          className="inline-flex items-center justify-center w-5 h-5 rounded-full text-indigo-200/80 hover:text-white hover:bg-indigo-300/20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300/80"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="w-3 h-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>

      {/* Bottom-right Share popover + collapsible toolbar */}
      <div
        onPointerDown={stopBubble}
        onPointerUp={stopBubble}
        onWheel={stopBubble}
        className="absolute bottom-5 right-5 flex flex-col items-end gap-2.5 pointer-events-auto"
      >
        {shareOpen && (
          <div
            ref={dialogRef}
            id="share-greeting-dialog"
            role="dialog"
            aria-labelledby="share-dialog-title"
            className="w-[min(20rem,calc(100vw-2.5rem))] rounded-2xl p-4 bg-[#0a0f24]/85 backdrop-blur-md border border-indigo-200/15 shadow-[0_8px_32px_rgba(0,0,0,0.55)] text-indigo-50"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 min-w-0">
                <h2
                  id="share-dialog-title"
                  className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-100"
                >
                  Share &amp; Greeting
                </h2>
                <span className="px-1.5 py-0.5 rounded bg-indigo-300/15 border border-indigo-200/15 text-[10px] font-mono text-indigo-200/90 tabular-nums shrink-0">
                  Seed {seed}
                </span>
              </div>
              <button
                type="button"
                aria-label="Close share dialog"
                title="Close (Esc)"
                onClick={stopAndRun(handleCloseButton)}
                className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-indigo-200/80 hover:text-white hover:bg-indigo-300/15 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300/80"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  className="w-3.5 h-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                >
                  <path d="M4 4l8 8M12 4l-8 8" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-3">
              <div>
                <div className="flex items-baseline justify-between mb-1">
                  <label
                    htmlFor="greeting-input"
                    className="text-[11px] font-medium tracking-wider uppercase text-indigo-200/80"
                  >
                    Greeting
                  </label>
                  <span className="text-[10px] font-mono text-indigo-200/60 tabular-nums">
                    {draftGreeting.length}/{maxGreetingLength}
                  </span>
                </div>
                <input
                  id="greeting-input"
                  type="text"
                  maxLength={maxGreetingLength}
                  value={draftGreeting}
                  onChange={(event) => onDraftGreetingChange(event.target.value)}
                  onBlur={onCommitGreeting}
                  placeholder={defaultGreeting}
                  className="w-full px-3 py-2 rounded-lg bg-[#050816]/80 border border-indigo-200/20 text-sm text-white placeholder:text-indigo-200/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300/80"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  onClick={stopBubble}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-400/25 hover:bg-indigo-400/35 border border-indigo-200/25 text-xs font-medium tracking-wide text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300/80"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    className="w-3.5 h-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    {copied ? (
                      <path d="M3.5 8.5l3 3 6-6.5" />
                    ) : (
                      <>
                        <rect x="5" y="5" width="8" height="8" rx="1.5" />
                        <path d="M3 10.5V4a1.5 1.5 0 0 1 1.5-1.5H11" />
                      </>
                    )}
                  </svg>
                  <span>{copied ? 'Copied!' : 'Copy Share Link'}</span>
                </button>

                {isGreetingCustomized && (
                  <button
                    type="button"
                    onClick={stopAndRun(onResetGreeting)}
                    className="px-2.5 py-2 rounded-lg border border-indigo-200/15 text-xs text-indigo-200/85 hover:text-white hover:bg-indigo-300/15 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300/80"
                  >
                    Reset Greeting
                  </button>
                )}
              </div>

              {showFallbackUrl && (
                <div className="space-y-1">
                  <label
                    htmlFor="share-url-fallback"
                    className="block text-[10px] tracking-wider uppercase text-indigo-200/75"
                  >
                    Copy URL manually
                  </label>
                  <input
                    ref={fallbackInputRef}
                    id="share-url-fallback"
                    type="text"
                    readOnly
                    value={shareUrl}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#050816]/90 border border-indigo-200/20 text-[11px] font-mono text-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300/80"
                  />
                </div>
              )}
            </form>

            <div className="mt-3.5 pt-3 border-t border-indigo-200/10">
              <p className="text-[10px] uppercase tracking-[0.16em] text-indigo-200/60 mb-2">
                Shortcuts
              </p>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                {SHORTCUT_ITEMS.map(({ key, label }) => (
                  <div key={key} className="flex items-center justify-between gap-1.5">
                    <dt className="text-indigo-100/80 truncate">{label}</dt>
                    <dd className="px-1.5 py-0.5 rounded bg-indigo-200/10 border border-indigo-200/15 font-mono text-[10px] text-indigo-100/95 shrink-0">
                      {key}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        )}

        <div
          role="region"
          aria-label="Scene controls"
          className="flex items-center gap-1 p-1.5 rounded-2xl bg-[#0a0f24]/70 backdrop-blur-md border border-indigo-200/15 shadow-[0_8px_32px_rgba(0,0,0,0.45)] text-indigo-50"
        >
          {expanded && (
            <div
              id="hud-toolbar-panel"
              className="flex items-center gap-1 pr-1 border-r border-indigo-200/15"
            >
              <button
                type="button"
                aria-label="Grand Finale"
                title="Grand Finale (F)"
                onClick={stopAndRun(onFinale)}
                className={iconBtnClass}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M10 2.5v3M10 14.5v3M2.5 10h3M14.5 10h3M4.7 4.7l2.1 2.1M13.2 13.2l2.1 2.1M15.3 4.7l-2.1 2.1M6.8 13.2l-2.1 2.1" />
                  <circle cx="10" cy="10" r="1.4" fill="currentColor" />
                </svg>
              </button>

              <button
                type="button"
                aria-label="New Village"
                title="New Village (N)"
                onClick={stopAndRun(onNewVillage)}
                className={iconBtnClass}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="3" width="14" height="14" rx="2.5" />
                  <circle cx="7.2" cy="7.2" r="1" fill="currentColor" />
                  <circle cx="12.8" cy="12.8" r="1" fill="currentColor" />
                  <circle cx="10" cy="10" r="1" fill="currentColor" />
                </svg>
              </button>

              <button
                ref={shareTriggerRef}
                type="button"
                aria-label="Share and greeting"
                title="Share & Greeting"
                aria-expanded={shareOpen}
                aria-controls="share-greeting-dialog"
                onClick={stopAndRun(onToggleShare)}
                className={`${iconBtnClass} ${shareOpen ? activeBtnClass : ''}`}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="14.5" cy="4.5" r="2" />
                  <circle cx="5.5" cy="10" r="2" />
                  <circle cx="14.5" cy="15.5" r="2" />
                  <path d="M7.3 9l5.4-3.4M7.3 11l5.4 3.4" />
                </svg>
              </button>

              <button
                type="button"
                aria-label="Auto-rotate camera"
                title={autoRotate ? 'Pause Auto-Rotate' : 'Resume Auto-Rotate'}
                aria-pressed={autoRotate}
                onClick={stopAndRun(onToggleAutoRotate)}
                className={`${iconBtnClass} ${autoRotate ? activeBtnClass : ''}`}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M16 10a6 6 0 1 1-1.7-4.2" />
                  <path d="M16 3.5v3h-3" />
                </svg>
              </button>

              <button
                type="button"
                aria-label="Reset camera"
                title="Reset Camera (R)"
                onClick={stopAndRun(onResetCamera)}
                className={iconBtnClass}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 10.2L10 4l7 6.2" />
                  <path d="M5.2 9.5V16a1 1 0 0 0 1 1h7.6a1 1 0 0 0 1-1V9.5" />
                </svg>
              </button>

              <button
                type="button"
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                title={muted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
                aria-pressed={!muted}
                onClick={stopAndRun(onToggleMute)}
                className={`${iconBtnClass} ${!muted ? activeBtnClass : ''}`}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3.5 8H6.5L10.5 4.5v11L6.5 12H3.5z" />
                  {muted ? (
                    <path d="M13.5 7.5l4 5M17.5 7.5l-4 5" />
                  ) : (
                    <>
                      <path d="M13.5 7.5a3.5 3.5 0 0 1 0 5" />
                      <path d="M15.8 5.2a6.5 6.5 0 0 1 0 9.6" />
                    </>
                  )}
                </svg>
              </button>
            </div>
          )}

          <button
            type="button"
            aria-label={expanded ? 'Collapse controls' : 'Expand controls'}
            title={expanded ? 'Hide Controls (H / ?)' : 'Show Controls (H / ?)'}
            aria-expanded={expanded}
            aria-controls="hud-toolbar-panel"
            onClick={stopAndRun(onToggleExpanded)}
            className={iconBtnClass}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {expanded ? (
                <path d="M8 5l5 5-5 5" />
              ) : (
                <>
                  <path d="M4 6h12M4 10h12M4 14h12" />
                </>
              )}
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
};
