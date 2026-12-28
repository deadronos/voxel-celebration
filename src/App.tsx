import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Hud } from './components/Hud';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { usePrefersReducedMotion } from './hooks/usePrefersReducedMotion';
import { soundEngine } from './utils/soundEngine';
import { generateRandomSeed, getSeedFromSearch, updateUrlParams } from './utils/urlParams';

const SceneCanvas = lazy(() => import('./SceneCanvas'));

export const DEFAULT_GREETING = 'Happy New Year';
export const MAX_GREETING_LENGTH = 80;

export function sanitizeGreeting(rawGreeting: string | null): string {
  if (typeof rawGreeting !== 'string') {
    return DEFAULT_GREETING;
  }

  const trimmedGreeting = rawGreeting.trim();

  if (!trimmedGreeting) {
    return DEFAULT_GREETING;
  }

  const normalizedGreeting = trimmedGreeting
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_GREETING_LENGTH)
    .trim();

  return normalizedGreeting || DEFAULT_GREETING;
}

export function getGreetingFromSearch(search: string): string {
  const searchParams = new URLSearchParams(search);
  return sanitizeGreeting(searchParams.get('greeting'));
}

function getInitialSeed(): number {
  if (typeof window === 'undefined') {
    return 1;
  }
  return getSeedFromSearch(window.location.search);
}

function getInitialGreeting(): string {
  if (typeof window === 'undefined') {
    return DEFAULT_GREETING;
  }
  return getGreetingFromSearch(window.location.search);
}

function getInitialHudExpanded(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  return window.innerWidth >= 640;
}

function App() {
  const prefersReducedMotion = usePrefersReducedMotion();

  const [seed, setSeed] = useState<number>(getInitialSeed);
  const [greeting, setGreeting] = useState<string>(getInitialGreeting);
  const [draftGreeting, setDraftGreeting] = useState<string>(greeting);
  const [muted, setMuted] = useState<boolean>(true);
  const [autoRotateOverride, setAutoRotateOverride] = useState<boolean | null>(null);
  const [shareOpen, setShareOpen] = useState<boolean>(false);
  const [hudExpanded, setHudExpanded] = useState<boolean>(getInitialHudExpanded);
  const [hasInteracted, setHasInteracted] = useState<boolean>(false);
  const [announcement, setAnnouncement] = useState<string>('');
  const [launchSignal, setLaunchSignal] = useState<number>(0);
  const [finaleSignal, setFinaleSignal] = useState<number>(0);
  const [cameraResetSignal, setCameraResetSignal] = useState<number>(0);

  const autoRotate = autoRotateOverride ?? !prefersReducedMotion;

  useEffect(() => {
    soundEngine.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    return () => {
      soundEngine.dispose();
    };
  }, []);

  const handleFirstInteract = useCallback(() => {
    setHasInteracted(true);
  }, []);

  const handleLaunch = useCallback(() => {
    setLaunchSignal((s) => s + 1);
    setHasInteracted(true);
    setAnnouncement('Launched firework');
  }, []);

  const handleFinale = useCallback(() => {
    setFinaleSignal((s) => s + 1);
    setHasInteracted(true);
    setAnnouncement('Launching grand finale');
  }, []);

  const handleResetCamera = useCallback(() => {
    setCameraResetSignal((s) => s + 1);
    setAnnouncement('Camera reset to default view');
  }, []);

  const handleNewVillage = useCallback(() => {
    const nextSeed = generateRandomSeed();
    setSeed(nextSeed);
    updateUrlParams({ seed: nextSeed, defaultGreeting: DEFAULT_GREETING });
    setAnnouncement(`Generated new village seed ${nextSeed}`);
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
    setAnnouncement(next ? 'Audio muted' : 'Audio unmuted');
  }, [muted]);

  const handleToggleAutoRotate = useCallback(() => {
    const next = !autoRotate;
    setAutoRotateOverride(next);
    setAnnouncement(next ? 'Auto-rotate enabled' : 'Auto-rotate paused');
  }, [autoRotate]);

  const handleToggleHud = useCallback(() => {
    const next = !hudExpanded;
    setHudExpanded(next);
    setAnnouncement(next ? 'Controls expanded' : 'Controls collapsed');
  }, [hudExpanded]);

  const handleCommitGreeting = useCallback(() => {
    const sanitized = sanitizeGreeting(draftGreeting);
    setGreeting(sanitized);
    setDraftGreeting(sanitized);
    updateUrlParams({ greeting: sanitized, defaultGreeting: DEFAULT_GREETING });
  }, [draftGreeting]);

  const handleResetGreeting = useCallback(() => {
    setGreeting(DEFAULT_GREETING);
    setDraftGreeting(DEFAULT_GREETING);
    updateUrlParams({ greeting: DEFAULT_GREETING, defaultGreeting: DEFAULT_GREETING });
    setAnnouncement('Greeting reset to default');
  }, []);

  const handleToggleShare = useCallback(() => {
    if (shareOpen) {
      const sanitized = sanitizeGreeting(draftGreeting);
      setGreeting(sanitized);
      setDraftGreeting(sanitized);
      updateUrlParams({ greeting: sanitized, defaultGreeting: DEFAULT_GREETING });
      setShareOpen(false);
    } else {
      setShareOpen(true);
    }
  }, [draftGreeting, shareOpen]);

  const handleCloseShare = useCallback(() => {
    const sanitized = sanitizeGreeting(draftGreeting);
    setGreeting(sanitized);
    setDraftGreeting(sanitized);
    updateUrlParams({ greeting: sanitized, defaultGreeting: DEFAULT_GREETING });
    setShareOpen(false);
  }, [draftGreeting]);

  useKeyboardShortcuts({
    onLaunch: handleLaunch,
    onFinale: handleFinale,
    onResetCamera: handleResetCamera,
    onNewVillage: handleNewVillage,
    onToggleMute: handleToggleMute,
    onToggleHud: handleToggleHud,
    onCloseShare: handleCloseShare,
    shareOpen,
  });

  return (
    <div className="w-full h-full relative">
      <div className="absolute top-5 left-0 right-0 z-10 text-center pointer-events-none">
        <div className="max-w-3xl mx-auto px-4">
          <h1 className="text-[clamp(1.65rem,5vw,3.75rem)] leading-tight line-clamp-2 break-words font-bold text-white tracking-widest uppercase drop-shadow-[0_2px_14px_rgba(5,5,16,0.95)] font-sans">
            {greeting}
          </h1>
          <p className="text-blue-200 mt-2 text-sm tracking-wider opacity-90 drop-shadow-[0_1px_8px_rgba(5,5,16,0.95)]">
            Voxel Celebration
          </p>
        </div>
      </div>

      <p className="sr-only">
        Keyboard shortcuts: Space to launch a firework, F for grand finale, R to reset camera, N for
        new village, M to toggle audio, H or question mark to toggle controls, Escape to close
        dialog.
      </p>

      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      <Suspense
        fallback={
          <div
            role="status"
            aria-live="polite"
            className="w-full h-full relative overflow-hidden bg-gradient-to-b from-[#050510] via-[#0b0026] to-[#0f1730]"
          >
            <div className="absolute inset-0 opacity-60 [background:radial-gradient(circle_at_50%_20%,rgba(90,120,255,0.25),transparent_55%)]" />
            <div className="absolute bottom-0 left-0 right-0 h-1/3 bg-[#0f1528]" />
            <div className="absolute bottom-0 left-0 right-0 h-24 bg-gradient-to-t from-[#0a0d17] to-transparent" />
            <div className="absolute inset-0 flex items-center justify-center text-blue-100/80 text-xs tracking-[0.3em] uppercase">
              Loading scene...
            </div>
          </div>
        }
      >
        <SceneCanvas
          seed={seed}
          autoRotate={autoRotate}
          reducedMotion={prefersReducedMotion}
          cameraResetSignal={cameraResetSignal}
          finaleSignal={finaleSignal}
          launchSignal={launchSignal}
          onFirstInteract={handleFirstInteract}
        />
      </Suspense>

      <Hud
        seed={seed}
        greeting={greeting}
        draftGreeting={draftGreeting}
        defaultGreeting={DEFAULT_GREETING}
        maxGreetingLength={MAX_GREETING_LENGTH}
        autoRotate={autoRotate}
        muted={muted}
        expanded={hudExpanded}
        shareOpen={shareOpen}
        hasInteracted={hasInteracted}
        reducedMotion={prefersReducedMotion}
        onDraftGreetingChange={setDraftGreeting}
        onCommitGreeting={handleCommitGreeting}
        onResetGreeting={handleResetGreeting}
        onFinale={handleFinale}
        onNewVillage={handleNewVillage}
        onToggleAutoRotate={handleToggleAutoRotate}
        onResetCamera={handleResetCamera}
        onToggleMute={handleToggleMute}
        onToggleExpanded={handleToggleHud}
        onToggleShare={handleToggleShare}
        onCloseShare={handleCloseShare}
      />
    </div>
  );
}

export default App;
