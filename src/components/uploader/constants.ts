import type {
  VideoSourceQualityModeOption,
  VideoTranscodePresetOption,
} from '../../types/video';

export const LIBRARY_PAGE_SIZE = 10;

export const SOURCE_QUALITY_MODE_OPTIONS: VideoSourceQualityModeOption[] = [
  {
    key: 'compatibility',
    label: 'Compatibility source',
    description: 'Uses the current stable YouTube import strategy.',
  },
  {
    key: 'best-1080p',
    label: 'Best source up to 1080p',
    description: 'Downloads the best available YouTube source up to 1080p.',
  },
];

export const TRANSCODE_PRESET_OPTIONS: VideoTranscodePresetOption[] = [
  {
    key: 'small',
    label: 'Small',
    description: 'Lowest storage usage for long archive imports.',
  },
  {
    key: 'balanced',
    label: 'Balanced',
    description: 'Recommended default for most Qortal creator uploads.',
  },
  {
    key: 'high-quality',
    label: 'High Quality',
    description: 'Higher bitrate and frame size for premium releases.',
  },
];
