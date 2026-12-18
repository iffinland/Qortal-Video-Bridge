import {
  Box,
  Button,
  Card,
  CardContent,
  Stack,
  Typography,
} from '@mui/material';
import type { VideoMetadata } from '../../types/video';
import { VideoCard } from '../VideoCard';

interface VideoLibraryCardProps {
  deletingVideoId: string | null;
  editingVideo: (video: VideoMetadata) => void;
  isLoadingLibrary: boolean;
  onAddVideo: () => void;
  onDelete: (video: VideoMetadata) => Promise<void>;
  primaryName?: string;
  videos: VideoMetadata[];
}

export const VideoLibraryCard = ({
  deletingVideoId,
  editingVideo,
  isLoadingLibrary,
  onAddVideo,
  onDelete,
  primaryName,
  videos,
}: VideoLibraryCardProps) => (
  <Card sx={{ borderRadius: 4 }}>
    <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
      <Box display="grid" gap={2}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1.5}
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          justifyContent="space-between"
        >
          <Typography variant="h5">Your video library</Typography>
          <Stack
            spacing={0.5}
            alignItems={{ xs: 'flex-start', sm: 'flex-end' }}
          >
            <Button
              variant="contained"
              onClick={onAddVideo}
              disabled={!primaryName}
            >
              Add video from your computer or Q-Tube
            </Button>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ maxWidth: 360, textAlign: { xs: 'left', sm: 'right' } }}
            >
              Works instantly without installing or running the local helper.
            </Typography>
          </Stack>
        </Stack>

        {!primaryName ? (
          <Typography color="text.secondary">
            Authenticate with a Qortal name to load your videos.
          </Typography>
        ) : isLoadingLibrary ? (
          <Typography color="text.secondary">
            Loading your published videos...
          </Typography>
        ) : videos.length === 0 ? (
          <Typography color="text.secondary">
            No published videos found yet. Import from a video site, upload a
            local video file, or add an existing QDN / Q-Tube video.
          </Typography>
        ) : (
          <Box
            sx={{
              display: 'grid',
              gap: 18,
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            }}
          >
            {videos.map((video) => (
              <VideoCard
                key={video.identifier}
                video={video}
                mode="dashboard"
                onDelete={onDelete}
                onEdit={editingVideo}
                deleteBusy={deletingVideoId === video.identifier}
              />
            ))}
          </Box>
        )}
      </Box>
    </CardContent>
  </Card>
);
