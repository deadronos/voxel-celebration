import { Suspense, lazy } from 'react';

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

function App() {
  const greeting =
    typeof window === 'undefined'
      ? DEFAULT_GREETING
      : getGreetingFromSearch(window.location.search);

  return (
    <div className="w-full h-full relative">
      <div className="absolute top-5 left-0 right-0 z-10 text-center pointer-events-none">
        <h1 className="text-4xl md:text-6xl font-bold text-white tracking-widest uppercase drop-shadow-[0_2px_14px_rgba(5,5,16,0.95)] font-sans">
          {greeting}
        </h1>
        <p className="text-blue-200 mt-2 text-sm tracking-wider opacity-90 drop-shadow-[0_1px_8px_rgba(5,5,16,0.95)]">
          Voxel Celebration
        </p>
      </div>

      <Suspense
        fallback={
          <div className="w-full h-full relative overflow-hidden bg-gradient-to-b from-[#050510] via-[#0b0026] to-[#0f1730]">
            <div className="absolute inset-0 opacity-60 [background:radial-gradient(circle_at_50%_20%,rgba(90,120,255,0.25),transparent_55%)]" />
            <div className="absolute bottom-0 left-0 right-0 h-1/3 bg-[#0f1528]" />
            <div className="absolute bottom-0 left-0 right-0 h-24 bg-gradient-to-t from-[#0a0d17] to-transparent" />
            <div className="absolute inset-0 flex items-center justify-center text-blue-100/80 text-xs tracking-[0.3em] uppercase">
              Loading scene...
            </div>
          </div>
        }
      >
        <SceneCanvas />
      </Suspense>
    </div>
  );
}

export default App;
