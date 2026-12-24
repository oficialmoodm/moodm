import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  autoAlignLrcIntroOffset,
  clearMoodmLyricsCacheForTests,
  convertNeteaseYrcToEnhancedLrc,
  fetchMoodmLyrics,
} from './moodm-lyrics';

const candidate = (artist: string, duration: number, syncedLyrics: string) => ({
  trackName: 'Song',
  artistName: artist,
  duration,
  syncedLyrics,
  plainLyrics: null,
  instrumental: false,
});

beforeEach(() => clearMoodmLyricsCacheForTests());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Moodm lyrics lookup', () => {
  it('finds a matching song after the exact lookup returns 404', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(
        Response.json([
          candidate('Different Artist', 200, 'incorrect'),
          candidate('Artist', 260, 'wrong duration'),
          candidate('Artist', 201, '[00:01]correct'),
        ]),
      );
    vi.stubGlobal('fetch', fetcher);
    expect(await fetchMoodmLyrics('Song (Remastered)', 'Artist', 200000)).toMatchObject({
      syncedLyrics: '[00:01]correct',
      reason: 'ok',
    });
    expect(String(fetcher.mock.calls[1][0])).toContain('/api/search');
  });

  it('sends duration in seconds to LRCLIB and identifies Moodm version in User-Agent', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json(candidate('Artist', 200, '[00:01]matched')));
    vi.stubGlobal('fetch', fetcher);
    await fetchMoodmLyrics('Song', 'Artist', 200000);
    const [reqUrl, reqInit] = fetcher.mock.calls[0];
    expect((reqUrl as URL).searchParams.get('duration')).toBe('200');
    expect((reqInit as RequestInit).headers).toMatchObject({
      'User-Agent': expect.stringMatching(/^Moodm\/\d+\.\d+\.\d+/),
    });
  });

  it('removes featured artist metadata when searching for the same recording', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json([candidate('Artist', 200, 'matched')]));
    vi.stubGlobal('fetch', fetcher);
    expect(await fetchMoodmLyrics('Song (feat. Guest)', 'Artist', 200000)).toMatchObject({
      syncedLyrics: 'matched',
      reason: 'ok',
    });
  });

  it('does not select a different recording and caches not_found failures', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValue(Response.json([candidate('Other', 200, 'wrong')]));
    vi.stubGlobal('fetch', fetcher);
    const first = await fetchMoodmLyrics('Song', 'Artist', 200000);
    expect(first).toEqual({ syncedLyrics: null, plainLyrics: null, instrumental: false, reason: 'not_found' });
    const callsAfterFirst = fetcher.mock.calls.length;
    const second = await fetchMoodmLyrics('Song', 'Artist', 200000);
    expect(second).toEqual({ syncedLyrics: null, plainLyrics: null, instrumental: false, reason: 'not_found' });
    expect(fetcher).toHaveBeenCalledTimes(callsAfterFirst);

    fetcher.mockResolvedValueOnce(Response.json(candidate('Artist', 200, '[00:05]forced match')));
    const forced = await fetchMoodmLyrics('Song', 'Artist', 200000, { force: true });
    expect(forced).toMatchObject({ syncedLyrics: '[00:05]forced match', reason: 'ok' });
  });

  it('caches network errors briefly with network reason and retries after TTL expires', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-16T00:00:00Z'));
    const fetcher = vi.fn().mockRejectedValue(new Error('ETIMEDOUT'));
    vi.stubGlobal('fetch', fetcher);
    const first = await fetchMoodmLyrics('Offline Song', 'Artist', 200000);
    expect(first).toEqual({ syncedLyrics: null, plainLyrics: null, instrumental: false, reason: 'network' });
    const callsAfterFirst = fetcher.mock.calls.length;
    const cachedSecond = await fetchMoodmLyrics('Offline Song', 'Artist', 200000);
    expect(cachedSecond).toEqual({ syncedLyrics: null, plainLyrics: null, instrumental: false, reason: 'network' });
    expect(fetcher).toHaveBeenCalledTimes(callsAfterFirst);

    vi.advanceTimersByTime(130_000);
    fetcher.mockResolvedValueOnce(Response.json(candidate('Artist', 200, '[00:02]recovered')));
    const recovered = await fetchMoodmLyrics('Offline Song', 'Artist', 200000);
    expect(recovered).toMatchObject({ syncedLyrics: '[00:02]recovered', reason: 'ok' });
  });

  it('returns invalid reason without querying LRCLIB on empty inputs', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    expect(await fetchMoodmLyrics('   ', 'Artist', 200000)).toEqual({
      syncedLyrics: null,
      plainLyrics: null,
      instrumental: false,
      reason: 'invalid',
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('deduplicates concurrent lookups for the same song', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(candidate('Artist', 200, 'matched')));
    vi.stubGlobal('fetch', fetcher);
    const [a, b] = await Promise.all([
      fetchMoodmLyrics('Song', 'Artist', 200000),
      fetchMoodmLyrics('Song', 'Artist', 200000),
    ]);
    expect(a).toEqual(b);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('strips the album appended to a Windows artist before requesting lyrics', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(candidate('Artist', 200, 'matched')));
    vi.stubGlobal('fetch', fetcher);
    await fetchMoodmLyrics('Song', 'Artist — Album', 200000);
    expect((fetcher.mock.calls[0][0] as URL).searchParams.get('artist_name')).toBe('Artist');
  });

  it('converts NetEase YRC word-level format into Enhanced LRC and auto-aligns intro duration offsets', () => {
    const sampleYrc = [
      '[1000,2000](1000,500,0)First (1500,500,0)line',
      '[4000,2000](4000,600,0)Second (4600,600,0)line',
      '[8000,2000](8000,700,0)Third (8700,700,0)line',
    ].join('\n');
    const enhanced = convertNeteaseYrcToEnhancedLrc(sampleYrc);
    expect(enhanced).toContain('[00:01.00]<00:01.00>First <00:01.50>line');
    expect(enhanced).toContain('[00:08.00]<00:08.00>Third <00:08.70>line');

    const rawLrc = [
      '[00:05.00]Line 1',
      '[00:15.00]Line 2',
      '[00:30.00]Line 3',
      '[01:00.00]Line 4',
      '[02:30.00]Line 5',
    ].join('\n');
    const aligned = autoAlignLrcIntroOffset(rawLrc, 198, 200_000);
    expect(aligned.appliedOffsetMs).toBe(2000);
    expect(aligned.syncedLyrics).toContain('[00:07.00]Line 1');
    expect(aligned.syncedLyrics).toContain('[02:32.00]Line 5');
  });
});
