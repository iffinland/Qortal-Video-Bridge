import { describe, expect, it } from 'vitest';
import type { HelperHealthResponse } from '../types/helper.js';
import { detectHelperSystem, helperSetupState } from './helperSetup.js';

const health = (
  overrides: Partial<HelperHealthResponse> = {},
  tools: Partial<HelperHealthResponse['dependencies']> = {}
): HelperHealthResponse => ({
  ok: true,
  apiVersion: 2,
  helperVersion: '1.2.0',
  port: 3001,
  preparedDownloads: 0,
  activeJobs: 0,
  queuedJobs: 0,
  mode: 'local',
  maxVideoDurationSeconds: 7200,
  helperUrl: 'http://127.0.0.1:3001',
  defaultPreset: 'balanced',
  availablePresets: ['balanced'],
  dependencies: {
    ytDlp: { available: true, binary: 'yt-dlp', state: 'ready' },
    ffmpeg: { available: true, binary: 'ffmpeg', state: 'ready' },
    ...tools,
  },
  ...overrides,
});

describe('helperSetupState', () => {
  it('tells the steps apart', () => {
    expect(helperSetupState(null)).toBe('offline');
    expect(helperSetupState(health())).toBe('ready');
    expect(
      helperSetupState(
        health(
          {},
          {
            ytDlp: { available: false, binary: '', state: 'downloading' },
          }
        )
      )
    ).toBe('tools');
    expect(
      helperSetupState(
        health(
          {},
          { ffmpeg: { available: false, binary: '', state: 'missing' } }
        )
      )
    ).toBe('tools-missing');
  });

  it('spots helpers installed by hand', () => {
    expect(helperSetupState(health({ helperVersion: undefined }))).toBe(
      'outdated'
    );
    expect(
      helperSetupState(
        health(
          { helperVersion: undefined, apiVersion: undefined },
          { ytDlp: { available: false, binary: 'yt-dlp' } }
        )
      )
    ).toBe('outdated');
  });
});

describe('detectHelperSystem', () => {
  it('reads the user agent', () => {
    expect(
      detectHelperSystem('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Electron')
    ).toBe('windows');
    expect(detectHelperSystem('Mozilla/5.0 (X11; Linux x86_64) Electron')).toBe(
      'debian'
    );
    expect(
      detectHelperSystem('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)')
    ).toBe('mac');
  });
});
