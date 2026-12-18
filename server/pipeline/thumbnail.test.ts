import { describe, expect, it } from 'vitest';
import { extractTimestamps, frameSeekSeconds } from './thumbnail.js';

describe('extractTimestamps', () => {
  it('spreads four frames over the video', () => {
    expect(extractTimestamps(100)).toEqual([20, 40, 60, 80]);
    expect(extractTimestamps(151)).toEqual([30.2, 60.4, 90.6, 120.8]);
  });

  it('takes one middle frame from very short videos', () => {
    expect(extractTimestamps(3)).toEqual([1.5]);
  });

  it('uses the first frame when the length is unknown', () => {
    expect(extractTimestamps(0)).toEqual([0]);
    expect(extractTimestamps(Number.NaN)).toEqual([0]);
  });
});

describe('frameSeekSeconds', () => {
  it('stays inside the video', () => {
    expect(frameSeekSeconds(0)).toBe(0);
    expect(frameSeekSeconds(1)).toBe(0.5);
    expect(frameSeekSeconds(100)).toBe(10);
    expect(frameSeekSeconds(3600)).toBe(60);
  });
});
