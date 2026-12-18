import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import type { MouseEvent } from 'react';
import { useEffect, useMemo, useState } from 'react';
import type {
  ManualVideoForm,
  ManualVideoSourceType,
} from '../hooks/useManualVideoPublish';

interface AddVideoDialogProps {
  isPublishing: boolean;
  onClose: () => void;
  onPublish: (form: ManualVideoForm) => Promise<void>;
  open: boolean;
  playlists: string[];
}

const initialForm: ManualVideoForm = {
  description: '',
  newPlaylist: '',
  performer: '',
  playlist: '',
  publishedDate: '',
  sourceType: 'upload',
  sourceUrl: '',
  thumbnailFile: null,
  title: '',
  videoFile: null,
};

export const AddVideoDialog = ({
  isPublishing,
  onClose,
  onPublish,
  open,
  playlists,
}: AddVideoDialogProps) => {
  const [form, setForm] = useState<ManualVideoForm>(initialForm);
  const [error, setError] = useState<string | null>(null);
  const playlistOptions = useMemo(
    () =>
      Array.from(new Set(playlists.filter(Boolean))).sort((a, b) =>
        a.localeCompare(b)
      ),
    [playlists]
  );

  useEffect(() => {
    if (!open) {
      setForm(initialForm);
      setError(null);
    }
  }, [open]);

  const updateForm = <TKey extends keyof ManualVideoForm>(
    key: TKey,
    value: ManualVideoForm[TKey]
  ) => {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));
  };

  const handleSourceTypeChange = (
    _event: MouseEvent<HTMLElement>,
    nextSourceType: ManualVideoSourceType | null
  ) => {
    if (!nextSourceType) {
      return;
    }

    setForm((current) => ({
      ...current,
      sourceType: nextSourceType,
      sourceUrl: nextSourceType === 'upload' ? '' : current.sourceUrl,
      videoFile: nextSourceType === 'upload' ? current.videoFile : null,
    }));
  };

  const handleSubmit = async () => {
    setError(null);

    try {
      await onPublish(form);
      setForm(initialForm);
      onClose();
    } catch (caughtError) {
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : 'Failed to add video.'
      );
    }
  };

  return (
    <Dialog
      open={open}
      onClose={isPublishing ? undefined : onClose}
      fullWidth
      maxWidth="md"
      PaperProps={{
        sx: {
          background:
            'radial-gradient(circle at top left, var(--vb-red-soft), transparent 28%), radial-gradient(circle at top right, var(--vb-blue-soft), transparent 32%), linear-gradient(180deg, var(--vb-surface), var(--vb-surface-strong))',
          color: 'var(--vb-text-main)',
          border: '1px solid var(--vb-border)',
        },
      }}
    >
      <DialogTitle>Add video to dashboard</DialogTitle>
      <DialogContent>
        <Stack spacing={2.25} sx={{ pt: 1 }}>
          <ToggleButtonGroup
            exclusive
            value={form.sourceType}
            onChange={handleSourceTypeChange}
            color="primary"
            sx={{
              alignSelf: 'flex-start',
              flexWrap: 'wrap',
              '& .MuiToggleButton-root': {
                borderColor: 'var(--vb-border)',
                color: 'var(--vb-text-main)',
                px: 2,
              },
            }}
          >
            <ToggleButton value="qtube">Q-Tube link</ToggleButton>
            <ToggleButton value="bridge">Qortal Video Bridge</ToggleButton>
            <ToggleButton value="upload">Upload file</ToggleButton>
          </ToggleButtonGroup>

          <Typography variant="body2" color="text.secondary">
            Upload publishes a VIDEO resource and Bridge metadata. Q-Tube and
            Bridge links add Bridge metadata and reuse an existing video
            resource.
          </Typography>

          {form.sourceType === 'upload' ? (
            <Stack spacing={0.75}>
              <Button
                variant="outlined"
                component="label"
                disabled={isPublishing}
              >
                {form.videoFile ? form.videoFile.name : 'Choose video file'}
                <input
                  hidden
                  type="file"
                  accept="video/*"
                  onChange={(event) =>
                    updateForm('videoFile', event.target.files?.[0] || null)
                  }
                />
              </Button>
              <Typography variant="caption" color="text.secondary">
                The file is published as-is. Use the link import above when you
                need the helper to prepare a video.
              </Typography>
            </Stack>
          ) : (
            <TextField
              label={
                form.sourceType === 'bridge'
                  ? 'Qortal Video Bridge QDN URI'
                  : 'Q-Tube video link'
              }
              value={form.sourceUrl}
              onChange={(event) => updateForm('sourceUrl', event.target.value)}
              placeholder={
                form.sourceType === 'bridge'
                  ? 'qortal://VIDEO/Qortal-Video-Bridge/qvb-example'
                  : 'qortal://APP/Q-Tube/video/name/identifier'
              }
              fullWidth
            />
          )}

          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <Stack spacing={0.75} sx={{ flex: 1 }}>
              <Button
                variant="outlined"
                component="label"
                disabled={isPublishing}
              >
                {form.thumbnailFile
                  ? form.thumbnailFile.name
                  : 'Choose thumbnail image'}
                <input
                  hidden
                  type="file"
                  accept="image/*"
                  onChange={(event) =>
                    updateForm('thumbnailFile', event.target.files?.[0] || null)
                  }
                />
              </Button>
              <Typography variant="caption" color="text.secondary">
                Optional image file published to QDN as the video thumbnail.
              </Typography>
            </Stack>
            <TextField
              label="Published date"
              type="date"
              value={form.publishedDate}
              onChange={(event) =>
                updateForm('publishedDate', event.target.value)
              }
              fullWidth
              InputLabelProps={{ shrink: true }}
            />
          </Stack>

          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <TextField
              label="Title"
              value={form.title}
              onChange={(event) => updateForm('title', event.target.value)}
              fullWidth
              required
            />
            <TextField
              label="Performer"
              value={form.performer}
              onChange={(event) => updateForm('performer', event.target.value)}
              placeholder="Performer or creator"
              fullWidth
            />
          </Stack>

          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <TextField
              label="Playlist"
              value={form.playlist}
              onChange={(event) => updateForm('playlist', event.target.value)}
              fullWidth
              select
            >
              <MenuItem value="">No playlist</MenuItem>
              {playlistOptions.map((playlist) => (
                <MenuItem key={playlist} value={playlist}>
                  {playlist}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="New playlist"
              value={form.newPlaylist}
              onChange={(event) =>
                updateForm('newPlaylist', event.target.value)
              }
              placeholder="Create a playlist"
              fullWidth
            />
          </Stack>

          <TextField
            label="Description"
            value={form.description}
            onChange={(event) => updateForm('description', event.target.value)}
            fullWidth
            multiline
            minRows={5}
          />

          {error ? <Alert severity="error">{error}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 3 }}>
        <Button onClick={onClose} disabled={isPublishing}>
          Cancel
        </Button>
        <Button
          onClick={() => void handleSubmit()}
          variant="contained"
          disabled={isPublishing}
        >
          {isPublishing ? 'Publishing...' : 'Add Video'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
