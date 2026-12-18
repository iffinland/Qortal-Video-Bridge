import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  LinearProgress,
  Stack,
  Typography,
} from '@mui/material';
import type { ImportQueueItem } from '../../hooks/useImportQueue';

interface ImportQueueCardProps {
  activeItemId?: string;
  isPaused: boolean;
  items: ImportQueueItem[];
  onClearCompleted: () => void;
  onPauseChange: (isPaused: boolean) => void;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
}

const statusLabels: Record<ImportQueueItem['status'], string> = {
  queued: 'Queued',
  processing: 'Processing',
  'waiting-for-approval': 'Waiting for Qortal approval',
  publishing: 'Publishing metadata',
  completed: 'Completed',
  failed: 'Failed',
  'skipped-duplicate': 'Duplicate',
};

const statusColors: Record<
  ImportQueueItem['status'],
  'default' | 'primary' | 'secondary' | 'success' | 'error' | 'warning' | 'info'
> = {
  queued: 'default',
  processing: 'primary',
  'waiting-for-approval': 'warning',
  publishing: 'secondary',
  completed: 'success',
  failed: 'error',
  'skipped-duplicate': 'warning',
};

const isActiveStatus = (status: ImportQueueItem['status']) =>
  status === 'processing' ||
  status === 'waiting-for-approval' ||
  status === 'publishing';

export const ImportQueueCard = ({
  activeItemId,
  isPaused,
  items,
  onClearCompleted,
  onPauseChange,
  onRemove,
  onRetry,
}: ImportQueueCardProps) => {
  const completedCount = items.filter(
    (item) => item.status === 'completed'
  ).length;
  const failedCount = items.filter((item) => item.status === 'failed').length;
  const queuedCount = items.filter((item) => item.status === 'queued').length;

  return (
    <Card sx={{ borderRadius: 4 }}>
      <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
        <Stack spacing={2}>
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            spacing={1.5}
            justifyContent="space-between"
            alignItems={{ xs: 'stretch', md: 'center' }}
          >
            <Box>
              <Typography variant="h5">Import queue</Typography>
              <Typography variant="body2" color="text.secondary">
                One video is processed at a time. Qortal approval is requested
                for each completed local transcode.
              </Typography>
            </Box>

            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              <Button
                size="small"
                variant="outlined"
                onClick={() => onPauseChange(!isPaused)}
              >
                {isPaused ? 'Resume Queue' : 'Pause Queue'}
              </Button>
              <Button size="small" onClick={onClearCompleted}>
                Clear Completed
              </Button>
            </Stack>
          </Stack>

          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            <Chip label={`Queued: ${queuedCount}`} />
            <Chip label={`Completed: ${completedCount}`} color="success" />
            <Chip label={`Failed: ${failedCount}`} color="error" />
            <Chip label={`Total: ${items.length}/20`} variant="outlined" />
          </Stack>

          {items.length === 0 ? (
            <Typography color="text.secondary">
              Add YouTube links above to build an import queue.
            </Typography>
          ) : (
            <Stack spacing={1.25}>
              {items.map((item) => {
                const isActive =
                  item.id === activeItemId || isActiveStatus(item.status);

                return (
                  <Box
                    key={item.id}
                    sx={{
                      border: '1px solid var(--vb-border)',
                      borderRadius: 3,
                      p: 1.5,
                      backgroundColor: 'var(--vb-surface-soft)',
                    }}
                  >
                    <Stack spacing={1}>
                      <Stack
                        direction={{ xs: 'column', md: 'row' }}
                        spacing={1}
                        justifyContent="space-between"
                      >
                        <Box sx={{ minWidth: 0 }}>
                          <Typography
                            variant="body2"
                            sx={{ fontWeight: 700, wordBreak: 'break-word' }}
                          >
                            {item.videoTitle || item.url}
                          </Typography>
                          {item.videoTitle ? (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{ wordBreak: 'break-word' }}
                            >
                              {item.url}
                            </Typography>
                          ) : null}
                        </Box>

                        <Chip
                          size="small"
                          color={statusColors[item.status]}
                          label={statusLabels[item.status]}
                          sx={{ alignSelf: { xs: 'flex-start', md: 'center' } }}
                        />
                      </Stack>

                      {isActive ? <LinearProgress /> : null}

                      <Stack
                        direction="row"
                        spacing={1}
                        useFlexGap
                        flexWrap="wrap"
                      >
                        <Chip
                          size="small"
                          label={`Format: ${item.encoder === 'av1' ? 'AV1' : 'H.264'}`}
                        />
                        <Chip
                          size="small"
                          label={`Preset: ${item.transcodePreset}`}
                        />
                      </Stack>

                      {item.message ? (
                        <Typography variant="body2" color="text.secondary">
                          {item.message}
                        </Typography>
                      ) : null}
                      {item.error ? (
                        <Typography variant="body2" color="error">
                          {item.error}
                        </Typography>
                      ) : null}

                      <Stack
                        direction="row"
                        spacing={1}
                        useFlexGap
                        flexWrap="wrap"
                      >
                        {item.status === 'failed' ? (
                          <Button size="small" onClick={() => onRetry(item.id)}>
                            Retry
                          </Button>
                        ) : null}
                        {!isActiveStatus(item.status) ? (
                          <Button
                            size="small"
                            onClick={() => onRemove(item.id)}
                          >
                            Remove
                          </Button>
                        ) : null}
                      </Stack>
                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
};
