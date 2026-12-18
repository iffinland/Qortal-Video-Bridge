import LaunchRoundedIcon from '@mui/icons-material/LaunchRounded';
import PlayCircleOutlineRoundedIcon from '@mui/icons-material/PlayCircleOutlineRounded';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  IconButton,
  Snackbar,
  Stack,
  Typography,
} from '@mui/material';
import { formatDuration, useResourceStatus } from 'qapp-core';
import { lazy, Suspense, useState } from 'react';
import { PLATFORM_LABELS } from '../types/sources';
import type { VideoMetadata } from '../types/video';
import {
  buildChatLink,
  buildEmbedCode,
  buildQdnResourceUri,
  formatVideoDate,
} from '../utils/video';

const VideoPlayerModal = lazy(async () => ({
  default: (await import('./VideoPlayerModal')).VideoPlayerModal,
}));

interface VideoCardProps {
  mode?: 'feed' | 'dashboard';
  onDelete?: (video: VideoMetadata) => Promise<void> | void;
  onEdit?: (video: VideoMetadata) => void;
  deleteBusy?: boolean;
  video: VideoMetadata;
}

const truncateDescription = (value: string, maxLength = 200) => {
  const normalized = value.trim();

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength).trimEnd()}...`;
};

const canUseThumbnail = (value?: string) => {
  if (!value) {
    return false;
  }

  if (
    value.startsWith('data:') ||
    value.startsWith('blob:') ||
    value.startsWith('/')
  ) {
    return true;
  }

  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
};

const copyTextWithFallback = async (value: string) => {
  if (!value.trim()) {
    throw new Error('Nothing to copy.');
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);

  try {
    if (document.execCommand('copy')) {
      return;
    }
  } finally {
    document.body.removeChild(textarea);
  }

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  throw new Error('Clipboard access is not available.');
};

export const VideoCard = ({
  mode = 'feed',
  onDelete,
  onEdit,
  deleteBusy = false,
  video,
}: VideoCardProps) => {
  const [playerOpen, setPlayerOpen] = useState(false);
  const [feedback, setFeedback] = useState<{
    message: string;
    severity: 'success' | 'error' | 'info';
  } | null>(null);
  const { isReady, percentLoaded, status } = useResourceStatus({
    resource: video.qdn,
  });
  const embedCode = buildEmbedCode(video);
  const chatLink = buildChatLink(video);
  const qdnResourceUri = buildQdnResourceUri(video);
  const thumbnailUrl = canUseThumbnail(video.thumbnailUrl)
    ? video.thumbnailUrl
    : undefined;

  const copyToClipboard = async (value: string, successMessage: string) => {
    try {
      await copyTextWithFallback(value);
      setFeedback({
        message: successMessage,
        severity: 'success',
      });
    } catch (caughtError) {
      setFeedback({
        message:
          caughtError instanceof Error
            ? caughtError.message
            : 'Could not copy to clipboard.',
        severity: 'error',
      });
    }
  };

  const handleCopyEmbed = async () => {
    await copyToClipboard(embedCode, 'HTML embed copied.');
  };

  const handleCopyChatLink = async () => {
    await copyToClipboard(chatLink, 'CHAT link copied.');
  };

  const handleCopyQdnResourceUri = async () => {
    await copyToClipboard(qdnResourceUri, 'QDN resource URI copied.');
  };

  return (
    <>
      <Card
        variant="outlined"
        sx={{
          height: '100%',
          borderRadius: 4,
          overflow: 'hidden',
          background:
            'linear-gradient(180deg, var(--vb-surface), var(--vb-surface-strong))',
          borderColor: 'var(--vb-border)',
          boxShadow: 'var(--vb-card-glow)',
          position: 'relative',
          '&::before': {
            content: '""',
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background:
              'linear-gradient(180deg, rgba(255,255,255,0.035), transparent 28%, transparent 72%, rgba(255,255,255,0.02))',
          },
        }}
      >
        <Box
          sx={{
            position: 'relative',
            aspectRatio: '16 / 9',
            backgroundColor: 'var(--vb-surface-strong)',
            backgroundImage: thumbnailUrl ? `url(${thumbnailUrl})` : 'none',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            cursor: 'pointer',
          }}
          onClick={() => setPlayerOpen(true)}
        >
          <Box
            sx={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              background:
                'linear-gradient(180deg, rgba(31, 45, 63, 0.16), rgba(31, 45, 63, 0.72))',
            }}
          >
            <IconButton
              sx={{
                width: 72,
                height: 72,
                color: 'common.white',
                background:
                  'linear-gradient(135deg, var(--vb-red), var(--vb-blue))',
              }}
            >
              <PlayCircleOutlineRoundedIcon sx={{ fontSize: 42 }} />
            </IconButton>
          </Box>

          <Stack
            direction="row"
            spacing={1}
            sx={{ position: 'absolute', left: 12, right: 12, bottom: 12 }}
          >
            <Chip
              size="small"
              color={isReady ? 'success' : 'default'}
              label={isReady ? 'Ready' : `${Math.round(percentLoaded)}%`}
            />
            {video.duration ? (
              <Chip size="small" label={formatDuration(video.duration)} />
            ) : null}
          </Stack>
        </Box>

        <CardContent sx={{ p: 2.25 }}>
          <Stack spacing={1.25}>
            <Typography variant="h6" sx={{ wordBreak: 'break-word' }}>
              {video.title}
            </Typography>

            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              <Chip size="small" label={video.publisher.name} />
              {video.channelName ? (
                <Chip size="small" label={video.channelName} />
              ) : null}
              <Chip size="small" label={formatVideoDate(video.createdAt)} />
              {video.originalPublishDate ? (
                <Chip
                  size="small"
                  label={`${PLATFORM_LABELS[video.sourcePlatform ?? 'youtube'] ?? 'Source'}: ${formatVideoDate(video.originalPublishDate)}`}
                />
              ) : null}
              {video.qtube ? (
                <Chip
                  size="small"
                  color="primary"
                  variant="outlined"
                  clickable
                  component="a"
                  href={`qortal://APP/Q-Tube/video/${encodeURIComponent(video.publisher.name)}/${encodeURIComponent(video.qtube.metadataIdentifier)}`}
                  label="Also on Q-Tube"
                />
              ) : null}
            </Stack>

            <Typography variant="body2" color="text.secondary">
              {video.description
                ? truncateDescription(video.description)
                : 'No description provided.'}
            </Typography>

            {!isReady ? (
              <Alert
                severity={status === 'FAILED_TO_DOWNLOAD' ? 'warning' : 'info'}
              >
                {status === 'FAILED_TO_DOWNLOAD'
                  ? 'This node has not downloaded the video yet.'
                  : 'Video is syncing from QDN.'}
              </Alert>
            ) : null}

            <Stack
              direction="row"
              spacing={0.75}
              alignItems="center"
              useFlexGap
              flexWrap="wrap"
              sx={{
                mt: 0.5,
                pt: 1.25,
                borderTop: '1px solid var(--vb-border)',
              }}
            >
              <Button
                size="small"
                onClick={handleCopyEmbed}
                startIcon={<LaunchRoundedIcon />}
              >
                HTML Embed
              </Button>

              <Button size="small" onClick={handleCopyChatLink}>
                Post to CHAT
              </Button>

              <Button size="small" onClick={handleCopyQdnResourceUri}>
                QDN URI
              </Button>

              {mode === 'dashboard' && onEdit ? (
                <Button size="small" onClick={() => onEdit(video)}>
                  Edit
                </Button>
              ) : null}

              {mode === 'dashboard' && onDelete ? (
                <Button
                  size="small"
                  color="error"
                  onClick={() => onDelete(video)}
                  disabled={deleteBusy}
                >
                  {deleteBusy ? 'Deleting...' : 'Delete'}
                </Button>
              ) : null}
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <Suspense fallback={null}>
        {playerOpen ? (
          <VideoPlayerModal
            open={playerOpen}
            onClose={() => setPlayerOpen(false)}
            video={video}
          />
        ) : null}
      </Suspense>
      <Snackbar
        open={Boolean(feedback)}
        autoHideDuration={2800}
        onClose={() => setFeedback(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        sx={{
          top: { xs: 18, md: 28 },
          '& .MuiSnackbarContent-root': {
            minWidth: { xs: 'calc(100vw - 32px)', sm: 440 },
          },
        }}
      >
        <Alert
          onClose={() => setFeedback(null)}
          severity={feedback?.severity || 'info'}
          variant="filled"
          sx={{
            width: '100%',
            alignItems: 'center',
            borderRadius: 3,
            boxShadow: '0 22px 52px rgba(0, 0, 0, 0.38)',
            fontSize: '1rem',
            fontWeight: 800,
            px: 2,
            py: 1.5,
          }}
        >
          {feedback?.message}
        </Alert>
      </Snackbar>
    </>
  );
};
