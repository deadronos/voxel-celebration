import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { Hud, type HudProps } from '@/components/Hud';

function makeProps(overrides?: Partial<HudProps>): HudProps {
  return {
    seed: 12345,
    greeting: 'Happy New Year',
    draftGreeting: 'Happy New Year',
    defaultGreeting: 'Happy New Year',
    maxGreetingLength: 80,
    autoRotate: true,
    muted: true,
    expanded: true,
    shareOpen: false,
    hasInteracted: false,
    reducedMotion: false,
    onDraftGreetingChange: vi.fn(),
    onCommitGreeting: vi.fn(),
    onResetGreeting: vi.fn(),
    onFinale: vi.fn(),
    onNewVillage: vi.fn(),
    onToggleAutoRotate: vi.fn(),
    onResetCamera: vi.fn(),
    onToggleMute: vi.fn(),
    onToggleExpanded: vi.fn(),
    onToggleShare: vi.fn(),
    onCloseShare: vi.fn(),
    ...overrides,
  };
}

describe('Hud', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders accessible toolbar region and toggles button labels/states', () => {
    const props = makeProps();
    const { getByRole } = render(<Hud {...props} />);

    expect(getByRole('region', { name: 'Scene controls' })).toBeTruthy();

    fireEvent.click(getByRole('button', { name: 'Grand Finale' }));
    expect(props.onFinale).toHaveBeenCalledTimes(1);

    fireEvent.click(getByRole('button', { name: 'New Village' }));
    expect(props.onNewVillage).toHaveBeenCalledTimes(1);

    const autoRotateBtn = getByRole('button', { name: 'Auto-rotate camera' });
    expect(autoRotateBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(autoRotateBtn);
    expect(props.onToggleAutoRotate).toHaveBeenCalledTimes(1);

    fireEvent.click(getByRole('button', { name: 'Reset camera' }));
    expect(props.onResetCamera).toHaveBeenCalledTimes(1);

    const muteBtn = getByRole('button', { name: 'Unmute audio' });
    expect(muteBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(muteBtn);
    expect(props.onToggleMute).toHaveBeenCalledTimes(1);
  });

  it('auto-fades hint pill after 6000ms and supports manual dismiss and reducedMotion', () => {
    vi.useFakeTimers();
    const onDismissHint = vi.fn();
    const { getByText } = render(<Hud {...makeProps({ onDismissHint, reducedMotion: true })} />);

    const pill = getByText(/Click to launch/i).parentElement!;
    expect(pill.className).toContain('transition-none');
    expect(pill.className).toContain('opacity-100');

    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(pill.className).toContain('opacity-0');

    // Manual dismiss
    cleanup();
    vi.useRealTimers();
    const r2 = render(<Hud {...makeProps({ onDismissHint })} />);
    fireEvent.click(r2.getByRole('button', { name: 'Dismiss interaction hint' }));
    expect(onDismissHint).toHaveBeenCalledTimes(1);
    expect(r2.getByRole('region', { name: 'Scene controls' })).toBeTruthy();
  });

  it('copies share link via clipboard API and resets "Copied!" after 2000ms', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    const props = makeProps({
      shareOpen: true,
      draftGreeting: 'Happy 2027',
      greeting: 'Happy 2027',
    });
    const { getByRole, getByText } = render(<Hud {...props} />);

    expect(getByRole('dialog', { name: /Share & Greeting/i })).toBeTruthy();
    expect(getByText('Seed 12345')).toBeTruthy();
    expect(getByText('10/80')).toBeTruthy();

    await act(async () => {
      fireEvent.click(getByRole('button', { name: /Copy Share Link/i }));
      await Promise.resolve();
    });

    expect(props.onCommitGreeting).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('seed=12345'));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('greeting=Happy+2027'));
    expect(getByText('Copied!')).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(getByText('Copy Share Link')).toBeTruthy();
  });

  it('shows fallback readonly URL field when clipboard API fails', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(() => Promise.reject(new Error('denied'))) },
    });

    const { getByRole, getByLabelText } = render(<Hud {...makeProps({ shareOpen: true })} />);
    fireEvent.click(getByRole('button', { name: /Copy Share Link/i }));

    await waitFor(() => {
      const fallback = getByLabelText(/Copy URL manually/i) as HTMLInputElement;
      expect(fallback).toHaveAttribute('readonly');
      expect(fallback.value).toContain('seed=12345');
    });
  });

  it('stops pointer/wheel propagation from toolbar and closes dialog on outside pointerdown', () => {
    const outerPointerDown = vi.fn();
    const outerWheel = vi.fn();
    const onCloseShare = vi.fn();
    const onCommitGreeting = vi.fn();

    const { getByRole } = render(
      <div onPointerDown={outerPointerDown} onWheel={outerWheel}>
        <Hud {...makeProps({ shareOpen: true, onCloseShare, onCommitGreeting })} />
      </div>
    );

    const region = getByRole('region', { name: 'Scene controls' });
    fireEvent.pointerDown(region);
    fireEvent.wheel(region);
    expect(outerPointerDown).not.toHaveBeenCalled();
    expect(outerWheel).not.toHaveBeenCalled();

    fireEvent.pointerDown(document.body);
    expect(onCommitGreeting).toHaveBeenCalledTimes(1);
    expect(onCloseShare).toHaveBeenCalledTimes(1);
  });

  it('sanitizes draftGreeting when copying share link and hides Reset Greeting for whitespace-only drafts', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    const { getByRole, queryByRole, rerender } = render(
      <Hud
        {...makeProps({
          shareOpen: true,
          greeting: 'Happy New Year',
          draftGreeting: '   ',
        })}
      />
    );
    expect(queryByRole('button', { name: /Reset Greeting/i })).toBeNull();

    rerender(
      <Hud
        {...makeProps({
          shareOpen: true,
          greeting: 'Happy New Year',
          draftGreeting: '<b>Happy\n2027</b>',
        })}
      />
    );

    await act(async () => {
      fireEvent.click(getByRole('button', { name: /Copy Share Link/i }));
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('greeting=bHappy2027%2Fb'));
    expect(writeText).not.toHaveBeenCalledWith(expect.stringContaining('%3Cb%3E'));
  });

  it('positions hint pill above toolbar on narrow screens and restores focus on Escape close', () => {
    const { getByText, getByRole, rerender } = render(<Hud {...makeProps({ shareOpen: true })} />);

    const pill = getByText(/Click to launch/i).parentElement!;
    expect(pill.className).toContain('bottom-20');
    expect(pill.className).toContain('sm:bottom-5');

    const shareTrigger = getByRole('button', { name: 'Share and greeting' });
    const focusSpy = vi.spyOn(shareTrigger, 'focus');

    // Escape key marks focus restoration, then shareOpen closing triggers focus()
    fireEvent.keyDown(document, { key: 'Escape' });
    rerender(<Hud {...makeProps({ shareOpen: false })} />);
    expect(focusSpy).toHaveBeenCalledTimes(1);
  });
});
