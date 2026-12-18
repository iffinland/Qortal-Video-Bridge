import CloudUploadRoundedIcon from '@mui/icons-material/CloudUploadRounded';
import {
  Button,
  Card,
  CardContent,
  Checkbox,
  CircularProgress,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { QTUBE_CATEGORIES } from '../../utils/qtube';
import type {
  QtubeCategoryChoice,
  VideoEncoder,
  VideoEncoderOption,
  VideoTranscodePreset,
  VideoTranscodePresetOption,
} from '../../types/video';
import { ENCODER_OPTIONS, TRANSCODE_PRESET_OPTIONS } from './constants';

const uploaderHeroCardSx = {
  borderRadius: 5,
  color: 'var(--vb-text-main)',
  background:
    'radial-gradient(circle at top left, var(--vb-red-soft), transparent 34%), radial-gradient(circle at top right, var(--vb-blue-soft), transparent 36%), linear-gradient(135deg, var(--vb-surface), var(--vb-surface-strong))',
  boxShadow: 'var(--vb-card-glow)',
  position: 'relative',
  overflow: 'hidden',
  '&::before': {
    content: '""',
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    background:
      'linear-gradient(180deg, rgba(255,255,255,0.04), transparent 28%, transparent 70%, rgba(255,255,255,0.03))',
  },
} as const;

interface UploaderHeroProps {
  availablePresets?: VideoTranscodePreset[];
  canPublish: boolean;
  healthOk: boolean;
  isBusy: boolean;
  onProcessVideo: () => void;
  presetSummary: VideoTranscodePresetOption;
  qtube: boolean;
  qtubeCategory: QtubeCategoryChoice;
  queueFull: boolean;
  setQtube: (value: boolean) => void;
  setQtubeCategory: (value: QtubeCategoryChoice) => void;
  setEncoder: (mode: VideoEncoder) => void;
  setTranscodePreset: (preset: VideoTranscodePreset) => void;
  setUrl: (value: string) => void;
  encoder: VideoEncoder;
  encoderSummary: VideoEncoderOption;
  transcodePreset: VideoTranscodePreset;
  url: string;
}

export const UploaderHero = ({
  availablePresets,
  canPublish,
  healthOk,
  isBusy,
  onProcessVideo,
  presetSummary,
  qtube,
  qtubeCategory,
  queueFull,
  setQtube,
  setQtubeCategory,
  setEncoder,
  setTranscodePreset,
  setUrl,
  encoder,
  encoderSummary,
  transcodePreset,
  url,
}: UploaderHeroProps) => (
  <Card sx={uploaderHeroCardSx}>
    <CardContent sx={{ p: { xs: 3, md: 4 } }}>
      <Stack spacing={2.5}>
        <Typography variant="overline" sx={{ letterSpacing: '0.18em' }}>
          LOCAL CREATOR TOOL
        </Typography>

        <Typography variant="h3">Qortal Video Bridge</Typography>

        <Typography variant="body1" sx={{ maxWidth: 760, opacity: 0.88 }}>
          Import videos to QDN from your own NODE. Paste links from YouTube,
          Rumble, Odysee, BitChute, PeerTube and many other sites, let your
          local helper prepare them, then approve the Qortal publish flow.
        </Typography>

        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <TextField
            fullWidth
            multiline
            minRows={2}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            label="Video links"
            placeholder={`https://www.youtube.com/watch?v=...\nhttps://odysee.com/...\nhttps://www.bitchute.com/video/...`}
            variant="filled"
            InputProps={{ disableUnderline: true }}
            sx={{
              '& .MuiFilledInput-root': {
                borderRadius: 3,
                backgroundColor: 'var(--vb-surface-soft)',
              },
            }}
          />

          <Button
            variant="contained"
            size="large"
            onClick={onProcessVideo}
            disabled={!canPublish || !healthOk || queueFull}
            startIcon={!isBusy ? <CloudUploadRoundedIcon /> : undefined}
            sx={{
              px: 4,
              borderRadius: 3,
              minWidth: { xs: '100%', md: 240 },
              background:
                'linear-gradient(135deg, var(--vb-red), var(--vb-blue))',
              color: 'white',
              '&:hover': {
                background:
                  'linear-gradient(135deg, var(--vb-red-dark), var(--vb-blue-dark))',
              },
            }}
          >
            {isBusy ? (
              <Stack direction="row" spacing={1} alignItems="center">
                <CircularProgress size={18} color="inherit" />
                <span>Add More</span>
              </Stack>
            ) : (
              'Add to Queue'
            )}
          </Button>
        </Stack>

        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <FormControl fullWidth>
            <InputLabel id="encoder-label">Video format</InputLabel>
            <Select
              labelId="encoder-label"
              value={encoder}
              label="Video format"
              onChange={(event) =>
                setEncoder(event.target.value as VideoEncoder)
              }
            >
              {ENCODER_OPTIONS.map((option) => (
                <MenuItem key={option.key} value={option.key}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl fullWidth>
            <InputLabel id="transcode-preset-label">
              Transcode preset
            </InputLabel>
            <Select
              labelId="transcode-preset-label"
              value={transcodePreset}
              label="Transcode preset"
              onChange={(event) =>
                setTranscodePreset(event.target.value as VideoTranscodePreset)
              }
            >
              {TRANSCODE_PRESET_OPTIONS.filter(
                (option) =>
                  !availablePresets || availablePresets.includes(option.key)
              ).map((option) => (
                <MenuItem key={option.key} value={option.key}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Stack>

        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <Stack
            justifyContent="center"
            sx={{
              flex: 1,
              px: 2,
              py: 1.5,
              borderRadius: 3,
              backgroundColor: 'var(--vb-surface-soft)',
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {encoderSummary.label}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {encoderSummary.description}
            </Typography>
          </Stack>

          <Stack
            justifyContent="center"
            sx={{
              flex: 1,
              px: 2,
              py: 1.5,
              borderRadius: 3,
              backgroundColor: 'var(--vb-surface-soft)',
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {presetSummary.label}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {presetSummary.description}
            </Typography>
          </Stack>
        </Stack>

        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={2}
          alignItems={{ md: 'center' }}
          sx={{
            px: 2,
            py: 1.5,
            borderRadius: 3,
            backgroundColor: 'var(--vb-surface-soft)',
          }}
        >
          <Stack sx={{ flex: 1 }}>
            <FormControlLabel
              control={
                <Checkbox
                  checked={qtube}
                  onChange={(event) => setQtube(event.target.checked)}
                />
              }
              label="Also show it on Q-Tube right away"
            />
            <Typography variant="body2" color="text.secondary">
              The video is uploaded once and appears both here and in Q-Tube,
              with its title, description, cover and preview frames. This adds
              one more QDN entry, so the publish fee is a little higher.
            </Typography>
          </Stack>

          <FormControl sx={{ minWidth: 240 }} disabled={!qtube}>
            <InputLabel id="qtube-category-label">Q-Tube category</InputLabel>
            <Select
              labelId="qtube-category-label"
              value={String(qtubeCategory)}
              label="Q-Tube category"
              onChange={(event) =>
                setQtubeCategory(
                  event.target.value === 'auto'
                    ? 'auto'
                    : Number(event.target.value)
                )
              }
            >
              <MenuItem value="auto">Automatic (from the source site)</MenuItem>
              {QTUBE_CATEGORIES.map((category) => (
                <MenuItem key={category.id} value={String(category.id)}>
                  {category.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Stack>
      </Stack>
    </CardContent>
  </Card>
);
