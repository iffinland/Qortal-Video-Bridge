import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isAllowedHostHeader,
  isLoopbackOrigin,
  normalizeOrigin,
  OriginPolicy,
} from './origins.js';
import {
  ffmpegTarget,
  parseChecksums,
  pickFfmpegAsset,
  ytDlpAssetName,
} from './tools.js';

describe('tool downloads', () => {
  it('picks the yt-dlp build for each computer', () => {
    expect(ytDlpAssetName('linux', 'x64')).toBe('yt-dlp_linux');
    expect(ytDlpAssetName('linux', 'arm64')).toBe('yt-dlp_linux_aarch64');
    expect(ytDlpAssetName('win32', 'x64')).toBe('yt-dlp.exe');
    expect(ytDlpAssetName('win32', 'ia32')).toBeNull();
    expect(ffmpegTarget('win32', 'x64')).toBe('win64');
    expect(ffmpegTarget('darwin', 'arm64')).toBeNull();
  });

  it('reads checksum lists', () => {
    const sums = parseChecksums(
      `${'a'.repeat(64)}  yt-dlp_linux\n${'B'.repeat(64)} *yt-dlp.exe\nnoise\n`
    );
    expect(sums.get('yt-dlp_linux')).toBe('a'.repeat(64));
    expect(sums.get('yt-dlp.exe')).toBe('b'.repeat(64));
    expect(sums.size).toBe(2);
  });

  it('chooses the newest stable ffmpeg build', () => {
    const names = [
      'ffmpeg-master-latest-linux64-gpl.tar.xz',
      'ffmpeg-n8.1-latest-linux64-gpl-8.1.tar.xz',
      'ffmpeg-n9.1-latest-linux64-gpl-9.1.tar.xz',
      'ffmpeg-n9.1-latest-linux64-gpl-shared-9.1.tar.xz',
      'ffmpeg-n9.1-latest-linux64-lgpl-9.1.tar.xz',
      'ffmpeg-n10.0-latest-win64-gpl-10.0.zip',
      'ffmpeg-n9.1-latest-win64-gpl-9.1.zip',
    ];
    expect(pickFfmpegAsset(names, 'linux64')).toBe(
      'ffmpeg-n9.1-latest-linux64-gpl-9.1.tar.xz'
    );
    expect(pickFfmpegAsset(names, 'win64')).toBe(
      'ffmpeg-n10.0-latest-win64-gpl-10.0.zip'
    );
    expect(pickFfmpegAsset(names, 'linuxarm64')).toBeNull();
  });
});

describe('origins', () => {
  it('normalizes origins', () => {
    expect(normalizeOrigin('HTTP://LocalHost:24991/render/APP')).toBe(
      'http://localhost:24991'
    );
    expect(normalizeOrigin('file:///x')).toBeNull();
    expect(normalizeOrigin('http://user:pw@localhost')).toBeNull();
    expect(normalizeOrigin('nonsense')).toBeNull();
  });

  it('treats only this computer as loopback', () => {
    expect(isLoopbackOrigin('http://127.0.0.1:12391')).toBe(true);
    expect(isLoopbackOrigin('http://127.4.5.6')).toBe(true);
    expect(isLoopbackOrigin('http://[::1]:12391')).toBe(true);
    expect(isLoopbackOrigin('http://localhost.evil.example')).toBe(false);
    expect(isLoopbackOrigin('http://192.168.1.5:12391')).toBe(false);
  });

  it('checks the Host header', () => {
    expect(isAllowedHostHeader('127.0.0.1:3001', 3001)).toBe(true);
    expect(isAllowedHostHeader('localhost:3001', 3001)).toBe(true);
    expect(isAllowedHostHeader('evil.example:3001', 3001)).toBe(false);
    expect(isAllowedHostHeader('127.0.0.1:3002', 3001)).toBe(false);
    expect(isAllowedHostHeader(undefined, 3001)).toBe(false);
  });

  it('allows Hub nodes and remembers approvals', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'qvb-origins-'));
    const policy = new OriginPolicy(dir, ['https://node.example.org/']);
    await policy.load();
    expect(policy.allows('https://ext-node.qortal.link')).toBe(true);
    expect(policy.allows('https://node.example.org')).toBe(true);
    expect(policy.allows('http://192.168.1.5:12391')).toBe(false);

    policy.noteRefused('http://192.168.1.5:12391');
    expect(policy.summary.refused).toEqual(['http://192.168.1.5:12391']);
    await policy.approve('http://192.168.1.5:12391');
    expect(policy.summary.refused).toEqual([]);

    const reloaded = new OriginPolicy(dir);
    await reloaded.load();
    expect(reloaded.allows('http://192.168.1.5:12391')).toBe(true);
    expect(
      JSON.parse(await readFile(path.join(dir, 'allowed-origins.json'), 'utf8'))
    ).toEqual({ origins: ['http://192.168.1.5:12391'] });

    await reloaded.revoke('http://192.168.1.5:12391');
    expect(reloaded.allows('http://192.168.1.5:12391')).toBe(false);
  });
});
