import type {
  VideoEncoderOption,
  VideoTranscodePresetOption,
} from '../../types/video';

export const LIBRARY_PAGE_SIZE = 10;

export const ENCODER_OPTIONS: VideoEncoderOption[] = [
  {
    key: 'h264',
    label: 'Fast (H.264, recommended)',
    description:
      'Plays everywhere. Most YouTube videos need no conversion at all, so this is the fastest choice.',
  },
  {
    key: 'av1',
    label: 'Smaller files (AV1, slow)',
    description:
      'Smaller files on QDN, but converting can take many times longer than the video itself.',
  },
];

export const TRANSCODE_PRESET_OPTIONS: VideoTranscodePresetOption[] = [
  {
    key: 'small',
    label: 'Small (540p)',
    description: 'Lowest storage usage for long archive imports.',
  },
  {
    key: 'balanced',
    label: 'Balanced (720p)',
    description: 'Recommended default for most Qortal creator uploads.',
  },
  {
    key: 'high-quality',
    label: 'High Quality (1080p)',
    description: 'Larger frame size for premium releases. Bigger files.',
  },
];
