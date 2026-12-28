import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildShareUrl,
  generateRandomSeed,
  getSeedFromSearch,
  parseSeed,
  updateUrlParams,
} from '@/utils/urlParams';

describe('urlParams', () => {
  afterEach(() => {
    window.history.replaceState({}, '', '/');
    vi.restoreAllMocks();
  });

  it('parseSeed accepts strict unsigned 32-bit decimal integers and rejects invalid strings', () => {
    expect(parseSeed('0')).toBe(0);
    expect(parseSeed('42')).toBe(42);
    expect(parseSeed('4294967295')).toBe(0xffffffff);

    expect(parseSeed(null)).toBeNull();
    expect(parseSeed('')).toBeNull();
    expect(parseSeed('-1')).toBeNull();
    expect(parseSeed('12.34')).toBeNull();
    expect(parseSeed('12abc')).toBeNull();
    expect(parseSeed(' 12')).toBeNull();
    expect(parseSeed('4294967296')).toBeNull();
  });

  it('generateRandomSeed returns an integer in [0, 0xffffffff]', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(generateRandomSeed()).toBe(0x80000000);

    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(generateRandomSeed()).toBe(0);
  });

  it('getSeedFromSearch reads a valid seed param or falls back to random generation', () => {
    expect(getSeedFromSearch('?seed=12345')).toBe(12345);

    vi.spyOn(Math, 'random').mockReturnValue(0.25);
    expect(getSeedFromSearch('?seed=invalid')).toBe(0x40000000);
    expect(getSeedFromSearch('')).toBe(0x40000000);
  });

  it('buildShareUrl always includes seed and omits greeting when empty or default', () => {
    const withCustom = buildShareUrl('https://example.com/app?foo=bar', {
      greeting: 'Cheers 2027',
      seed: 99,
      defaultGreeting: 'Happy New Year',
    });
    expect(withCustom).toBe('https://example.com/app?foo=bar&seed=99&greeting=Cheers+2027');

    const withDefault = buildShareUrl('https://example.com/app?greeting=Old&seed=1', {
      greeting: 'Happy New Year',
      seed: 77,
      defaultGreeting: 'Happy New Year',
    });
    expect(withDefault).toBe('https://example.com/app?seed=77');

    const withEmpty = buildShareUrl('https://example.com/app?greeting=Old', {
      greeting: '   ',
      seed: 5,
      defaultGreeting: 'Happy New Year',
    });
    expect(withEmpty).toBe('https://example.com/app?seed=5');
  });

  it('updateUrlParams calls history.replaceState safely', () => {
    const replaceSpy = vi.spyOn(window.history, 'replaceState');

    updateUrlParams({ seed: 321, greeting: 'Hello', defaultGreeting: 'Happy New Year' });
    expect(replaceSpy).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('?seed=321&greeting=Hello');

    updateUrlParams({ greeting: 'Happy New Year', defaultGreeting: 'Happy New Year' });
    expect(window.location.search).toBe('?seed=321');
  });
});
