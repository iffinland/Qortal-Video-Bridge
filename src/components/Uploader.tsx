import { Stack } from '@mui/material';
import { lazy, Suspense, useState } from 'react';
import {
  LIBRARY_PAGE_SIZE,
  ENCODER_OPTIONS,
  TRANSCODE_PRESET_OPTIONS,
} from './uploader/constants';
import { ImportQueueCard } from './uploader/ImportQueueCard';
import { LibraryPaginationCard } from './uploader/LibraryPaginationCard';
import { HelperSetupGuide } from './uploader/HelperSetupGuide';
import { LocalHelperCard } from './uploader/LocalHelperCard';
import { getHelperUrl } from '../config/helper';
import { helperSetupState } from '../utils/helperSetup';
import { UploaderAlerts } from './uploader/UploaderAlerts';
import { UploaderHero } from './uploader/UploaderHero';
import { VideoLibraryCard } from './uploader/VideoLibraryCard';
import { useHelperPanel } from '../hooks/useHelperPanel';
import {
  MAX_IMPORT_QUEUE_ITEMS,
  useImportQueue,
} from '../hooks/useImportQueue';
import { useUploaderForm } from '../hooks/useUploaderForm';
import { useManualVideoPublish } from '../hooks/useManualVideoPublish';
import { useVideoLibrary } from '../hooks/useVideoLibrary';
import { useVideoPublish } from '../hooks/useVideoPublish';

const AddVideoDialog = lazy(async () => ({
  default: (await import('./AddVideoDialog')).AddVideoDialog,
}));
const EditVideoDialog = lazy(async () => ({
  default: (await import('./EditVideoDialog')).EditVideoDialog,
}));

const Uploader = () => {
  const [addVideoOpen, setAddVideoOpen] = useState(false);
  const [librarySuccessMessage, setLibrarySuccessMessage] = useState<
    string | null
  >(null);
  const {
    cancelHelperJob,
    getLatestJob,
    canPublish,
    job,
    lastPublishedVideo,
    prepareInBackground,
    primaryName,
    publishVideo,
  } = useVideoPublish();
  const { isPublishingManualVideo, publishManualVideo } =
    useManualVideoPublish();
  const {
    actionError,
    health,
    helperError,
    helperSuccessMessage,
    isLoadingHealth,
    isRunningCleanup,
    refreshHealth,
    runCleanup,
  } = useHelperPanel();
  const setupState = helperSetupState(health);

  const {
    addVideo,
    currentPageCount,
    deleteVideo,
    deletingVideoId,
    editingVideo,
    isLoadingLibrary,
    libraryError,
    paginatedVideos,
    page,
    saveVideoEdits,
    setEditingVideo,
    setPage,
    sortedVideos,
    totalPages,
  } = useVideoLibrary({
    onActionMessage: setLibrarySuccessMessage,
    pageSize: LIBRARY_PAGE_SIZE,
    primaryName,
  });
  const {
    activeItem,
    clearCompleted,
    enqueueItems,
    isPaused,
    items: queueItems,
    removeItem,
    retryItem,
    setIsPaused,
  } = useImportQueue({
    job,
    getLatestJob,
    onVideoPublished: addVideo,
    publishVideo,
    prepareInBackground,
    cancelHelperJob,
  });
  const isBusy = Boolean(activeItem);
  const {
    duplicateWarning,
    handleProcessVideo,
    presetSummary,
    setEncoder,
    setTranscodePreset,
    setUrl,
    encoder,
    encoderSummary,
    qtube,
    qtubeCategory,
    setQtube,
    setQtubeCategory,
    transcodePreset,
    url,
  } = useUploaderForm({
    currentQueueUrls: queueItems.map((item) => item.url),
    defaultPreset: health?.defaultPreset,
    enqueueItems,
    knownVideos: sortedVideos,
    presetOptions: TRANSCODE_PRESET_OPTIONS,
    encoderOptions: ENCODER_OPTIONS,
  });

  return (
    <Stack spacing={3}>
      {setupState !== 'ready' ? (
        <HelperSetupGuide
          health={health}
          state={setupState}
          helperUrl={getHelperUrl()}
        />
      ) : null}

      <UploaderHero
        canPublish={canPublish}
        healthOk={Boolean(health?.ok)}
        isBusy={isBusy}
        onProcessVideo={handleProcessVideo}
        presetSummary={presetSummary}
        queueFull={queueItems.length >= MAX_IMPORT_QUEUE_ITEMS}
        qtube={qtube}
        qtubeCategory={qtubeCategory}
        setQtube={setQtube}
        setQtubeCategory={setQtubeCategory}
        setEncoder={setEncoder}
        setTranscodePreset={setTranscodePreset}
        encoder={encoder}
        encoderSummary={encoderSummary}
        transcodePreset={transcodePreset}
        url={url}
        setUrl={setUrl}
        availablePresets={health?.availablePresets}
      />

      <UploaderAlerts
        actionError={actionError}
        duplicateWarning={duplicateWarning}
        helperError={helperError}
        helperSuccessMessage={helperSuccessMessage}
        jobError={job.error}
        jobMessage={job.message}
        lastPublishedVideo={lastPublishedVideo}
        libraryError={libraryError}
        librarySuccessMessage={librarySuccessMessage}
      />

      <ImportQueueCard
        activeItemId={activeItem?.id}
        isPaused={isPaused}
        items={queueItems}
        onClearCompleted={clearCompleted}
        onPauseChange={setIsPaused}
        onRemove={removeItem}
        onRetry={retryItem}
      />

      <LocalHelperCard
        health={health}
        healthOk={Boolean(health?.ok)}
        isLoadingHealth={isLoadingHealth}
        isRunningCleanup={isRunningCleanup}
        onCleanup={() => void runCleanup()}
        onRefresh={() => void refreshHealth()}
      />

      <VideoLibraryCard
        deletingVideoId={deletingVideoId}
        editingVideo={setEditingVideo}
        isLoadingLibrary={isLoadingLibrary}
        onAddVideo={() => setAddVideoOpen(true)}
        onDelete={deleteVideo}
        primaryName={primaryName || undefined}
        videos={paginatedVideos}
      />

      {totalPages > 0 ? (
        <LibraryPaginationCard
          currentPageCount={currentPageCount}
          page={page}
          setPage={setPage}
          totalPages={totalPages}
        />
      ) : null}

      <Suspense fallback={null}>
        {addVideoOpen ? (
          <AddVideoDialog
            open={addVideoOpen}
            isPublishing={isPublishingManualVideo}
            onClose={() => setAddVideoOpen(false)}
            playlists={sortedVideos
              .map((video) => video.playlist || '')
              .filter(Boolean)}
            onPublish={async (form) => {
              const video = await publishManualVideo(form);
              addVideo(video);
              setLibrarySuccessMessage('Video added to your dashboard.');
            }}
          />
        ) : null}
        {editingVideo ? (
          <EditVideoDialog
            open={Boolean(editingVideo)}
            video={editingVideo}
            onClose={() => setEditingVideo(null)}
            onSave={saveVideoEdits}
          />
        ) : null}
      </Suspense>
    </Stack>
  );
};

export default Uploader;
