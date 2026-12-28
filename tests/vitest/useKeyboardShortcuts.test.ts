import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useKeyboardShortcuts, type KeyboardShortcutHandlers } from '@/hooks/useKeyboardShortcuts';

function createHandlers(overrides?: Partial<KeyboardShortcutHandlers>): KeyboardShortcutHandlers {
  return {
    onLaunch: vi.fn(),
    onFinale: vi.fn(),
    onResetCamera: vi.fn(),
    onNewVillage: vi.fn(),
    onToggleMute: vi.fn(),
    onToggleHud: vi.fn(),
    onCloseShare: vi.fn(),
    shareOpen: false,
    ...overrides,
  };
}

describe('useKeyboardShortcuts', () => {
  it('handles Space, F, R, N, M, H, ?, and Escape', () => {
    const handlers = createHandlers({ shareOpen: true });
    renderHook(() => useKeyboardShortcuts(handlers));

    const spaceEvent = new KeyboardEvent('keydown', { key: ' ', code: 'Space', cancelable: true });
    window.dispatchEvent(spaceEvent);
    expect(spaceEvent.defaultPrevented).toBe(true);
    expect(handlers.onLaunch).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F' }));
    expect(handlers.onFinale).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r' }));
    expect(handlers.onResetCamera).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n' }));
    expect(handlers.onNewVillage).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm' }));
    expect(handlers.onToggleMute).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', shiftKey: true }));
    expect(handlers.onToggleHud).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(handlers.onCloseShare).toHaveBeenCalledTimes(1);
  });

  it('ignores shortcuts with ctrl/meta/alt modifiers and repeats', () => {
    const handlers = createHandlers();
    renderHook(() => useKeyboardShortcuts(handlers));

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', metaKey: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', altKey: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', repeat: true }));

    expect(handlers.onFinale).not.toHaveBeenCalled();
    expect(handlers.onResetCamera).not.toHaveBeenCalled();
    expect(handlers.onToggleMute).not.toHaveBeenCalled();
    expect(handlers.onNewVillage).not.toHaveBeenCalled();
  });

  it('ignores shortcuts inside editable fields and skips Space on buttons/links', () => {
    const handlers = createHandlers({ shareOpen: true });
    renderHook(() => useKeyboardShortcuts(handlers));

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }));
    expect(handlers.onFinale).not.toHaveBeenCalled();
    expect(handlers.onLaunch).not.toHaveBeenCalled();

    // Escape still closes share dialog from inside input
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(handlers.onCloseShare).toHaveBeenCalledTimes(1);
    input.remove();

    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    document.body.appendChild(editable);
    editable.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }));
    expect(handlers.onToggleMute).not.toHaveBeenCalled();
    editable.remove();

    const button = document.createElement('button');
    document.body.appendChild(button);
    const btnSpace = new KeyboardEvent('keydown', {
      key: ' ',
      code: 'Space',
      bubbles: true,
      cancelable: true,
    });
    button.dispatchEvent(btnSpace);
    expect(handlers.onLaunch).not.toHaveBeenCalled();
    expect(btnSpace.defaultPrevented).toBe(false);
    button.remove();
  });

  it('removes keydown listener on unmount', () => {
    const handlers = createHandlers();
    const { unmount } = renderHook(() => useKeyboardShortcuts(handlers));
    unmount();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f' }));
    expect(handlers.onFinale).not.toHaveBeenCalled();
  });
});
