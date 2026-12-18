import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import {
  Box,
  Dialog,
  DialogContent,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import { useResourceStatus } from 'qapp-core';
import type { VideoMetadata } from '../types/video';

interface VideoPlayerModalProps {
  onClose: () => void;
  open: boolean;
  video: VideoMetadata | null;
}

export const VideoPlayerModal = ({
  onClose,
  open,
  video,
}: VideoPlayerModalProps) => {
  const { isReady, resourceUrl } = useResourceStatus({
    resource: video?.qdn || null,
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="lg"
      PaperProps={{
        sx: {
          borderRadius: 4,
          background:
            'radial-gradient(circle at top left, var(--vb-red-soft), transparent 30%), radial-gradient(circle at top right, var(--vb-blue-soft), transparent 34%), linear-gradient(180deg, var(--vb-surface), var(--vb-surface-strong))',
          color: 'var(--vb-text-main)',
          border: '1px solid var(--vb-border)',
        },
      }}
    >
      <DialogContent sx={{ p: { xs: 2, md: 3 } }}>
        <Stack spacing={2}>
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
          >
            <Box>
              <Typography variant="h5">{video?.title}</Typography>
              {video?.channelName ? (
                <Typography variant="body2" color="text.secondary">
                  {video.channelName}
                </Typography>
              ) : null}
            </Box>

            <IconButton onClick={onClose} sx={{ color: 'var(--vb-text-main)' }}>
              <CloseRoundedIcon />
            </IconButton>
          </Stack>

          {isReady && resourceUrl ? (
            <Box
              component="video"
              controls
              preload="metadata"
              src={resourceUrl}
              sx={{
                width: '100%',
                maxHeight: '70vh',
                borderRadius: 3,
                backgroundColor: 'black',
              }}
            />
          ) : (
            <Box
              sx={{
                borderRadius: 3,
                minHeight: 320,
                display: 'grid',
                placeItems: 'center',
                background: 'var(--vb-surface-soft)',
              }}
            >
              <Typography color="text.secondary">
                Video is syncing from QDN.
              </Typography>
            </Box>
          )}
        </Stack>
      </DialogContent>
    </Dialog>
  );
};
