import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import type { MouseEvent } from 'react';
import { useEffect, useState } from 'react';
import type {
  ManualVideoForm,
  ManualVideoSourceType,
} from '../hooks/useManualVideoPublish';

interface AddVideoDialogProps {
  isPublishing: boolean;
  onClose: () => void;
  onPublish: (form: ManualVideoForm) => Promise<void>;
  open: boolean;
}

const initialForm: ManualVideoForm = {
  description: '',
  sourceType: 'upload',
  sourceUrl: '',
  thumbnailUrl: '',
  title: '',
  videoFile: null,
};

export const AddVideoDialog = ({
  isPublishing,
  onClose,
  onPublish,
  open,
}: AddVideoDialogProps) => {
  const [form, setForm] = useState<ManualVideoForm>(initialForm);
  const [error, setError] = useState<string | null>(null);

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
        caughtError instanceof Error ? caughtError.message : 'Failed to add video.'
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
            'radial-gradient(circle at top left, rgba(207, 73, 82, 0.1), transparent 28%), radial-gradient(circle at top right, rgba(47, 121, 200, 0.12), transparent 32%), linear-gradient(180deg, rgba(20, 27, 39, 0.98), rgba(14, 20, 31, 0.98))',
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
            <ToggleButton value="upload">Upload file</ToggleButton>
            <ToggleButton value="qdn-link">QDN / Q-Tube link</ToggleButton>
          </ToggleButtonGroup>

          <Typography variant="body2" color="text.secondary">
            Upload publishes a VIDEO resource and Bridge metadata. QDN / Q-Tube
            link only adds Bridge metadata and reuses an existing video resource.
          </Typography>

          {form.sourceType === 'upload' ? (
            <Stack spacing={0.75}>
              <Button variant="outlined" component="label" disabled={isPublishing}>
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
                The file is published as-is. Use the YouTube import flow when you
                need helper transcoding.
              </Typography>
            </Stack>
          ) : (
            <TextField
              label="QDN or Q-Tube video link"
              value={form.sourceUrl}
              onChange={(event) => updateForm('sourceUrl', event.target.value)}
              placeholder="qortal://VIDEO/Qortal-Video-Bridge/qvb-example"
              fullWidth
            />
          )}

          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <TextField
              label="Title"
              value={form.title}
              onChange={(event) => updateForm('title', event.target.value)}
              fullWidth
              required
            />
            <TextField
              label="Thumbnail URL"
              value={form.thumbnailUrl}
              onChange={(event) => updateForm('thumbnailUrl', event.target.value)}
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
