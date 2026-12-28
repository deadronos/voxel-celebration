import { useEffect, useRef } from 'react';

export interface KeyboardShortcutHandlers {
  onLaunch: () => void;
  onFinale: () => void;
  onResetCamera: () => void;
  onNewVillage: () => void;
  onToggleMute: () => void;
  onToggleHud: () => void;
  onCloseShare: () => void;
  shareOpen: boolean;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof Element === 'undefined' || !(target instanceof Element)) {
    return false;
  }

  const tagName = target.tagName;
  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true;
  }

  if ((target as HTMLElement).isContentEditable) {
    return true;
  }

  const contentEditableAncestor = target.closest('[contenteditable]');
  if (
    contentEditableAncestor &&
    contentEditableAncestor.getAttribute('contenteditable') !== 'false'
  ) {
    return true;
  }

  return false;
}

function isInteractiveActivationTarget(target: EventTarget | null): boolean {
  if (!target || typeof Element === 'undefined' || !(target instanceof Element)) {
    return false;
  }

  return target.closest('button, a, [role="button"]') !== null;
}

export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers): void {
  const handlersRef = useRef(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) {
        return;
      }

      if (isEditableTarget(event.target)) {
        if (event.key === 'Escape' && handlersRef.current.shareOpen) {
          event.preventDefault();
          handlersRef.current.onCloseShare();
        }
        return;
      }

      const key = event.key;
      const lower = key.toLowerCase();

      if (event.code === 'Space' || key === ' ') {
        if (isInteractiveActivationTarget(event.target)) {
          return;
        }
        event.preventDefault();
        handlersRef.current.onLaunch();
        return;
      }

      if (key === 'Escape') {
        if (handlersRef.current.shareOpen) {
          event.preventDefault();
          handlersRef.current.onCloseShare();
        }
        return;
      }

      if (key === '?' || lower === 'h') {
        handlersRef.current.onToggleHud();
        return;
      }

      switch (lower) {
        case 'f':
          handlersRef.current.onFinale();
          break;
        case 'r':
          handlersRef.current.onResetCamera();
          break;
        case 'n':
          handlersRef.current.onNewVillage();
          break;
        case 'm':
          handlersRef.current.onToggleMute();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);
}
