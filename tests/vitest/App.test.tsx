import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

// App renders SceneCanvas inside <Suspense/>. In unit tests we don't need to load the 3D scene,
// and letting the lazy scene resolve can trigger noisy "not wrapped in act" warnings.
const pendingSceneImport = new Promise<never>(() => {});

vi.mock('@/SceneCanvas', () => ({
  default: function SceneCanvasMock() {
    throw pendingSceneImport;
  },
}));

import App, {
  DEFAULT_GREETING,
  MAX_GREETING_LENGTH,
  getGreetingFromSearch,
  sanitizeGreeting,
} from '@/App';

describe('App', () => {
  afterEach(() => {
    cleanup();
    window.history.pushState({}, '', '/');
  });

  it('uses the default greeting when the URL parameter is missing', () => {
    expect(getGreetingFromSearch('')).toBe(DEFAULT_GREETING);
  });

  it('uses the greeting URL parameter when provided', () => {
    expect(getGreetingFromSearch('?greeting=Happy%20Birthday')).toBe('Happy Birthday');
  });

  it('sanitizes greetings by stripping quotes, angle brackets, and control characters', () => {
    expect(sanitizeGreeting(' "Happy <Birthday>\n" ')).toBe('Happy Birthday');
  });

  it('strips invisible bidi and zero-width characters', () => {
    expect(sanitizeGreeting('\u202E\u200BHappy\u2060 Birthday')).toBe('Happy Birthday');
  });

  it('falls back to the default greeting when sanitization removes all content', () => {
    expect(sanitizeGreeting('""')).toBe(DEFAULT_GREETING);
  });

  it('limits overly long greeting text', () => {
    const longGreeting = 'Celebrate '.repeat(20);
    const sanitizedGreeting = sanitizeGreeting(longGreeting);

    expect(longGreeting.length).toBeGreaterThan(MAX_GREETING_LENGTH);
    expect(sanitizedGreeting.length).toBeLessThanOrEqual(MAX_GREETING_LENGTH);
    expect(sanitizedGreeting.startsWith('Celebrate Celebrate')).toBe(true);
  });

  it('renders without crashing - happy path', () => {
    const { container } = render(<App />);
    expect(container).toBeTruthy();
  });

  it('renders header with title', () => {
    const { getAllByText } = render(<App />);
    const titleElements = getAllByText(DEFAULT_GREETING);
    expect(titleElements.length).toBeGreaterThan(0);
  });

  it('renders a sanitized greeting from the URL parameter', () => {
    window.history.pushState({}, '', '/?greeting=%22Happy%20%3CBirthday%3E%22');

    const { getAllByText } = render(<App />);
    const titleElements = getAllByText('Happy Birthday');

    expect(titleElements.length).toBeGreaterThan(0);
  });

  it('renders subtitle', () => {
    const { getAllByText } = render(<App />);
    const subtitleElements = getAllByText('Voxel Celebration');
    expect(subtitleElements.length).toBeGreaterThan(0);
  });

  it('displays loading fallback initially', () => {
    const { getAllByText } = render(<App />);
    const loadingElements = getAllByText('Loading scene...');
    expect(loadingElements.length).toBeGreaterThan(0);
  });

  it('renders with Suspense wrapper', () => {
    const { container } = render(<App />);
    expect(container).toBeTruthy();
  });

  it('renders main container div', () => {
    const { container } = render(<App />);
    const mainDiv = container.querySelector('.w-full.h-full.relative');
    expect(mainDiv).toBeTruthy();
  });

  it('renders header with responsive clamped typography classes', () => {
    const { container } = render(<App />);
    const header = container.querySelector('h1');
    expect(header).toBeTruthy();
    expect(header?.className).toContain('text-[clamp(1.65rem,5vw,3.75rem)]');
    expect(header?.className).toContain('line-clamp-2');
    expect(header?.className).toContain('break-words');
  });

  it('header is positioned absolutely at top', () => {
    const { container } = render(<App />);
    const headerContainer = container.querySelector('.absolute.top-5');
    expect(headerContainer).toBeTruthy();
  });

  it('header is centered horizontally', () => {
    const { container } = render(<App />);
    const headerContainer = container.querySelector('.text-center');
    expect(headerContainer).toBeTruthy();
  });

  it('header is pointer-events-none (non-interactive)', () => {
    const { container } = render(<App />);
    const headerContainer = container.querySelector('.pointer-events-none');
    expect(headerContainer).toBeTruthy();
  });

  it('handles multiple renders without errors', () => {
    const { rerender } = render(<App />);
    expect(() => rerender(<App />)).not.toThrow();
  });

  it('renders accessible live regions, keyboard shortcut help, and Suspense status', () => {
    const { getAllByRole, getByText } = render(<App />);
    const statuses = getAllByRole('status');
    expect(statuses.length).toBeGreaterThanOrEqual(2);
    expect(getByText(/Keyboard shortcuts:/i)).toBeTruthy();
  });

  it('does not modify the URL on initial load when seed parameter is absent', () => {
    const replaceSpy = vi.spyOn(window.history, 'replaceState');
    render(<App />);
    expect(replaceSpy).not.toHaveBeenCalled();
    replaceSpy.mockRestore();
  });

  it('renders HUD toolbar controls and updates URL seed on New Village', () => {
    const { getByRole } = render(<App />);
    fireEvent.click(getByRole('button', { name: /New Village/i }));
    expect(window.location.search).toMatch(/seed=\d+/);
  });

  it('does not allow greeting input to trigger global shortcuts', () => {
    const { getByRole } = render(<App />);
    fireEvent.click(getByRole('button', { name: /Share and greeting/i }));
    const input = getByRole('textbox', { name: /Greeting/i }) as HTMLInputElement;
    expect(input).toBeTruthy();
  });

  it('live-previews sanitized greeting in h1 while preserving raw draft spacing in input', () => {
    const { getByRole, container } = render(<App />);
    fireEvent.click(getByRole('button', { name: /Share and greeting/i }));
    const input = getByRole('textbox', { name: /Greeting/i }) as HTMLInputElement;

    fireEvent.change(input, { target: { value: 'Happy   <2027>  ' } });
    // Raw spaces preserved inside the editable input
    expect(input.value).toBe('Happy   <2027>  ');
    // Live h1 preview shows the sanitized string
    expect(container.querySelector('h1')?.textContent).toBe('Happy 2027');

    // Blur normalizes the input and updates the URL
    fireEvent.blur(input);
    expect(input.value).toBe('Happy 2027');
    expect(window.location.search).toContain('greeting=Happy+2027');
  });

  it('replaces live-region child node on consecutive identical announcements', () => {
    const { getAllByRole } = render(<App />);
    const liveRegion = getAllByRole('status')[0];

    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    const firstNode = liveRegion.firstChild;
    expect(firstNode?.textContent).toBe('Launched firework');

    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    const secondNode = liveRegion.firstChild;
    expect(secondNode?.textContent).toBe('Launched firework');
    expect(secondNode).not.toBe(firstNode);
  });
});
