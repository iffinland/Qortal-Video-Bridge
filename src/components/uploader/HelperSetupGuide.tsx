import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  LinearProgress,
  Stack,
  Step,
  StepContent,
  StepLabel,
  Stepper,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useMemo, useState } from 'react';
import type { HelperSystem } from '../../config/helper';
import { HELPER_DOWNLOADS, helperDownloadUrl } from '../../config/helper';
import type {
  HelperDependencyStatus,
  HelperHealthResponse,
} from '../../types/helper';
import type { HelperSetupState } from '../../utils/helperSetup';
import { detectHelperSystem } from '../../utils/helperSetup';

interface HelperSetupGuideProps {
  health: HelperHealthResponse | null;
  state: Exclude<HelperSetupState, 'ready'>;
  helperUrl: string;
}

const CopyButton = ({ text }: { text: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="small"
      variant="outlined"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => setCopied(true));
      }}
    >
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
};

const CopyableLine = ({ text }: { text: string }) => (
  <Stack direction="row" spacing={1} alignItems="center" sx={{ my: 1 }}>
    <Box
      component="code"
      sx={{
        px: 1,
        py: 0.5,
        borderRadius: 1,
        backgroundColor: 'action.hover',
        wordBreak: 'break-all',
        fontSize: 13,
      }}
    >
      {text}
    </Box>
    <CopyButton text={text} />
  </Stack>
);

const openFileHelp: Record<'windows' | 'debian' | 'linux', string> = {
  windows:
    'Open the downloaded QortalVideoBridge-Setup.exe and click Install. If Windows says "Windows protected your PC", click "More info" and then "Run anyway": the helper is not signed with a paid certificate yet.',
  debian:
    'Open the downloaded .deb file. Your software installer opens: click Install and enter your password. (Or in a terminal: sudo apt install ./qortal-video-bridge_amd64.deb)',
  linux:
    'Allow the downloaded .AppImage file to run (right-click, Properties, Permissions, "Allow executing file as program"), then double-click it. It installs the helper for you only; no administrator password is needed.',
};

const ToolProgress = ({
  label,
  tool,
}: {
  label: string;
  tool: HelperDependencyStatus;
}) => (
  <Box>
    <Typography variant="body2">
      {label}:{' '}
      {tool.available
        ? `ready${tool.version ? ` (${tool.version})` : ''}`
        : tool.state === 'downloading'
          ? 'downloading…'
          : tool.state === 'missing'
            ? 'could not be installed'
            : 'checking…'}
    </Typography>
    {!tool.available && tool.state !== 'missing' ? (
      <LinearProgress
        variant={tool.progress !== undefined ? 'determinate' : 'indeterminate'}
        value={(tool.progress ?? 0) * 100}
        sx={{ mt: 0.5, borderRadius: 1 }}
      />
    ) : null}
    {tool.state === 'missing' && tool.error ? (
      <Typography variant="body2" color="error">
        {tool.error}
      </Typography>
    ) : null}
  </Box>
);

/** One-time setup of the helper, step by step, for people new to it. */
export const HelperSetupGuide = ({
  health,
  state,
  helperUrl,
}: HelperSetupGuideProps) => {
  const detected = useMemo(() => detectHelperSystem(navigator.userAgent), []);
  const [system, setSystem] = useState<HelperSystem>(detected);
  const download =
    system === 'windows' || system === 'debian' || system === 'linux'
      ? HELPER_DOWNLOADS[system]
      : null;

  if (state === 'tools' || state === 'tools-missing') {
    return (
      <Card sx={{ borderRadius: 4 }}>
        <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
          <Stack spacing={2}>
            <Typography variant="h5">
              The helper is setting itself up
            </Typography>
            <Typography variant="body2" color="text.secondary">
              It downloads its video tools once and checks them. This takes a
              few minutes; this page continues by itself when they are ready.
            </Typography>
            {health ? (
              <>
                <ToolProgress
                  label="Video downloader (yt-dlp)"
                  tool={health.dependencies.ytDlp}
                />
                <ToolProgress
                  label="Video converter (ffmpeg)"
                  tool={health.dependencies.ffmpeg}
                />
              </>
            ) : null}
            {state === 'tools-missing' ? (
              <Alert severity="warning">
                Open the helper page in your web browser and press "Try again"
                there:
                <CopyableLine text={helperUrl} />
              </Alert>
            ) : null}
          </Stack>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card sx={{ borderRadius: 4 }}>
      <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
        <Stack spacing={2}>
          <Box>
            <Typography variant="h5">
              {state === 'outdated'
                ? 'Install the new helper'
                : 'Set up the helper (one time)'}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {state === 'outdated'
                ? 'Your helper was installed by hand. The new helper installs with a few clicks, starts by itself and keeps its tools up to date. Install it, then stop the old one (close its terminal window).'
                : 'Videos are prepared by a small helper program on your own computer. Install it once; after that it starts by itself.'}
            </Typography>
          </Box>

          <Stepper orientation="vertical" nonLinear activeStep={-1}>
            <Step active>
              <StepLabel>Download the helper for your computer</StepLabel>
              <StepContent>
                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={system}
                  onChange={(_event, value: HelperSystem | null) => {
                    if (value) setSystem(value);
                  }}
                  sx={{ flexWrap: 'wrap', my: 1 }}
                >
                  {(['windows', 'debian', 'linux'] as const).map((key) => (
                    <ToggleButton key={key} value={key}>
                      {HELPER_DOWNLOADS[key].label}
                    </ToggleButton>
                  ))}
                  <ToggleButton value="mac">macOS</ToggleButton>
                </ToggleButtonGroup>
                {download ? (
                  <>
                    <Typography variant="body2">
                      Copy this address into your web browser (Qortal Hub does
                      not open web pages):
                    </Typography>
                    <CopyableLine text={helperDownloadUrl(download.file)} />
                  </>
                ) : (
                  <Typography variant="body2">
                    There is no macOS installer yet. The README on GitHub
                    describes the manual setup.
                  </Typography>
                )}
              </StepContent>
            </Step>
            <Step active>
              <StepLabel>Open the downloaded file and install</StepLabel>
              <StepContent>
                <Typography variant="body2">
                  {download
                    ? openFileHelp[system as keyof typeof openFileHelp]
                    : '—'}
                </Typography>
              </StepContent>
            </Step>
            <Step active>
              <StepLabel>Wait for the helper page</StepLabel>
              <StepContent>
                <Typography variant="body2">
                  When the install finishes, the helper page opens in your
                  browser and downloads the video tools. Keep it open until
                  every step shows a check mark.
                </Typography>
              </StepContent>
            </Step>
            <Step active>
              <StepLabel>Come back here</StepLabel>
              <StepContent>
                <Typography variant="body2">
                  This page finds the helper by itself within a few seconds.
                </Typography>
              </StepContent>
            </Step>
          </Stepper>

          <Alert severity="info">
            Already installed? Start "Qortal Video Bridge" from your Start menu
            or app menu. If you use Qortal Hub with a node on another computer,
            open {helperUrl} on this computer and allow that node there.
          </Alert>
        </Stack>
      </CardContent>
    </Card>
  );
};
