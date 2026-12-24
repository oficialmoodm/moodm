import { describe, expect, it } from 'vitest';
import {
  choosePreferredAlbumTitle,
  formatCountWithUnit,
  getSpanishGreeting,
  isNonMusicArtistName,
  isPromotionalOrNonMusicSession,
  normalizeAlbumCanonicalKey,
  sessionsToCsvWithBom,
} from './catalogSanitizer';

describe('catalogSanitizer', () => {
  it('filters promotional Spotify clips and commercial ad brands', () => {
    expect(isNonMusicArtistName('Telcel')).toBe(true);
    expect(isNonMusicArtistName('Mattel')).toBe(true);
    expect(isNonMusicArtistName('BBVA')).toBe(true);
    expect(isNonMusicArtistName('A$AP Rocky')).toBe(false);

    expect(
      isPromotionalOrNonMusicSession({
        Title: 'Descubre con qué te obsesionaste',
        Artist: 'Spotify',
        Album: '',
      }),
    ).toBe(true);

    expect(
      isPromotionalOrNonMusicSession({
        Title: 'Praise The Lord (Da Shine)',
        Artist: 'A$AP Rocky',
        Album: 'TESTING',
      }),
    ).toBe(false);
  });

  it('normalizes duplicate album editions and casing into one canonical key', () => {
    expect(normalizeAlbumCanonicalKey('A$AP Rocky', 'TESTING')).toBe(
      normalizeAlbumCanonicalKey('A$AP Rocky', 'Testing (Deluxe Edition)'),
    );
    expect(normalizeAlbumCanonicalKey('A$AP Rocky', 'LIVE.LOVE.A$AP')).toBe(
      normalizeAlbumCanonicalKey('A$AP Rocky', 'Live. Love. A$AP'),
    );
    expect(choosePreferredAlbumTitle('Testing (Deluxe Version)', 'TESTING')).toBe('TESTING');
  });

  it('returns correct Spanish greeting for night/early-morning hours (L-02)', () => {
    expect(getSpanishGreeting(new Date(2026, 11, 6, 2, 27))).toBe('Buenas noches');
    expect(getSpanishGreeting(new Date(2026, 11, 6, 8, 15))).toBe('Buenos días');
    expect(getSpanishGreeting(new Date(2026, 11, 6, 15, 0))).toBe('Buenas tardes');
    expect(getSpanishGreeting(new Date(2026, 11, 6, 21, 30))).toBe('Buenas noches');
  });

  it('formats counts with explicit space and generates UTF-8 BOM CSV', () => {
    expect(formatCountWithUnit(1, 'canción', 'canciones')).toBe('1 canción');
    expect(formatCountWithUnit(12, 'canción', 'canciones')).toBe('12 canciones');

    const csv = sessionsToCsvWithBom([
      {
        Id: 's1',
        Title: 'Praise The Lord, Da Shine',
        Artist: 'A$AP Rocky',
        Album: 'TESTING',
        Source: 'Spotify',
        StartedAt: '2026-12-05T02:00:00.000Z',
        EndedAt: '2026-12-05T02:03:58.000Z',
        ListenedMs: 205000,
        DurationMs: 205000,
        Completed: true,
        Excluded: false,
      } as any,
    ]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Praise The Lord, Da Shine"');
    expect(csv).toContain(',A$AP Rocky,TESTING,Spotify,205000,205000,true,false');
  });
});
