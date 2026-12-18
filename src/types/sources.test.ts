import { describe, expect, it } from 'vitest';
import {
  checkSourceUrl,
  detectSource,
  sourceFingerprint,
  sourceIdentifierPart,
} from './sources.js';
import { buildIdentifier } from './video.js';

const platformOf = (url: string) => detectSource(url)?.platform;
const idOf = (url: string) => detectSource(url)?.sourceId;

describe('detectSource', () => {
  it.each([
    ['https://www.youtube.com/watch?v=SkVqJ1SGeL0', 'SkVqJ1SGeL0'],
    ['https://youtu.be/SkVqJ1SGeL0?t=10', 'SkVqJ1SGeL0'],
    ['https://m.youtube.com/watch?v=SkVqJ1SGeL0&list=x', 'SkVqJ1SGeL0'],
    ['https://www.youtube.com/shorts/abcDEF12345', 'abcDEF12345'],
    ['https://www.youtube.com/live/abcDEF12345', 'abcDEF12345'],
  ])('reads YouTube %s', (url, id) => {
    expect(platformOf(url)).toBe('youtube');
    expect(idOf(url)).toBe(id);
  });

  it('reads the other known sites', () => {
    expect(
      detectSource('https://rumble.com/v6abcd-some-title.html')
    ).toMatchObject({ platform: 'rumble', sourceId: 'v6abcd' });
    expect(
      detectSource(
        'https://odysee.com/FutureofOdyseeVideo:05dbe782f1d8588251b80365610eda80920d8278'
      )
    ).toMatchObject({
      platform: 'odysee',
      sourceId: '05dbe782f1d8588251b80365610eda80920d8278',
    });
    expect(
      detectSource('https://odysee.com/@Odysee:8/some-video:a1b')
    ).toMatchObject({ platform: 'odysee', sourceId: 'a1b' });
    expect(
      detectSource('https://www.bitchute.com/video/vja4gSAY4TOo/')
    ).toMatchObject({ platform: 'bitchute', sourceId: 'vja4gSAY4TOo' });
    expect(
      detectSource('https://framatube.org/w/4Tg9KUhgBQSYB383W7VUKV')
    ).toMatchObject({
      platform: 'peertube',
      sourceId: 'framatube.org-4Tg9KUhgBQSYB383W7VUKV',
    });
    expect(
      detectSource('https://tube.example.org/videos/watch/1234-abcd')
    ).toMatchObject({ platform: 'peertube' });
    expect(detectSource('https://vimeo.com/76979871')).toMatchObject({
      platform: 'vimeo',
      sourceId: '76979871',
    });
    expect(
      detectSource('https://www.dailymotion.com/video/x8j7xy0_some-title')
    ).toMatchObject({ platform: 'dailymotion', sourceId: 'x8j7xy0' });
    expect(
      detectSource('https://author.substack.com/p/my-video-post')
    ).toMatchObject({ platform: 'substack', sourceId: 'author-my-video-post' });
  });

  it('treats any other public site as web', () => {
    expect(detectSource('https://example.com/videos/42/')).toMatchObject({
      platform: 'web',
      sourceId: 'example.com/videos/42',
    });
  });

  it('refuses YouTube and Rumble pages that are not one video', () => {
    expect(checkSourceUrl('https://www.youtube.com/@somechannel').ok).toBe(
      false
    );
    expect(checkSourceUrl('https://rumble.com/c/Rumble').ok).toBe(false);
  });
});

describe('checkSourceUrl refuses local and odd links', () => {
  it.each([
    'http://localhost:24991/admin/info',
    'http://127.0.0.1:12391/',
    'http://192.168.1.10/video.mp4',
    'http://10.0.0.5/a',
    'http://172.20.0.1/a',
    'http://169.254.169.254/latest/meta-data',
    'http://[::1]/a',
    'http://intranet/a',
    'http://printer.local/a',
    'file:///etc/passwd',
    'ftp://example.com/a.mp4',
    'https://user:pass@example.com/a',
    'not a link',
  ])('%s', (url) => {
    expect(checkSourceUrl(url).ok).toBe(false);
  });
});

describe('identifiers and fingerprints', () => {
  it('keeps the old identifier form for YouTube', () => {
    expect(buildIdentifier('https://youtu.be/SkVqJ1SGeL0')).toMatch(
      /^qvb-skvqj1sgel0-\d{13}$/
    );
  });

  it('adds a platform code for other sites and stays within QDN limits', () => {
    const id = buildIdentifier(
      'https://odysee.com/FutureofOdyseeVideo:05dbe782f1d8588251b80365610eda80920d8278'
    );
    expect(id).toMatch(/^qvb-od-05dbe782f1d8588251b80365610eda80-\d{13}$/);
    expect(id.length).toBeLessThanOrEqual(64);

    const web = buildIdentifier(
      `https://example.com/${'very-long-path-'.repeat(10)}`
    );
    expect(web.length).toBeLessThanOrEqual(64);
    expect(web.startsWith('qvb-wb-')).toBe(true);
  });

  it('gives the same fingerprint for every link to one video', () => {
    expect(sourceFingerprint('https://youtu.be/SkVqJ1SGeL0')).toBe(
      sourceFingerprint('https://www.youtube.com/watch?v=SkVqJ1SGeL0&t=5')
    );
    expect(
      sourceFingerprint('https://www.bitchute.com/embed/vja4gSAY4TOo/')
    ).toBe(sourceFingerprint('https://www.bitchute.com/video/vja4gSAY4TOo'));
  });

  it('builds the identifier part', () => {
    const source = detectSource('https://vimeo.com/76979871');
    expect(source && sourceIdentifierPart(source)).toBe('vm-76979871');
  });
});
