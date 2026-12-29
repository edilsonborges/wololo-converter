import { useState, useCallback, useRef, type FC, type DragEvent } from 'react';
import type { QueueItem, QueueConfig, QueueProcessingMode, JobStatus, VideoQuality } from '../types';
import { formatSize } from '../size';
import { PLATFORMS } from '../types';
import { Icon, PlatformIcon } from './Icon';
import { SmoothProgressBar } from './SmoothProgressBar';
import { ElapsedTime } from './ElapsedTime';

interface QueueManagerProps {
  items: QueueItem[];
  config: QueueConfig;
  onConfigChange: (config: QueueConfig) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onRemove: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onSwitchQuality?: (id: string, quality: VideoQuality) => void;
  /** Items to flash briefly (e.g. the one a duplicate link points to) */
  highlightIds?: string[];
  onDownload: (jobId: string) => void;
  onExtractAudio: (jobId: string) => void;
  extractingAudio: Set<string>;
  onClearCompleted: () => void;
}

const STATUS_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  resolving: { bg: 'bg-info-light', text: 'text-info-text', label: 'Finding tracks...' },
  pending: { bg: 'bg-surface-tertiary', text: 'text-text-secondary', label: 'Pending' },
  active: { bg: 'bg-info-light', text: 'text-info-text', label: 'Downloading' },
  completed: { bg: 'bg-success-light', text: 'text-success-text', label: 'Completed' },
  failed: { bg: 'bg-error-light', text: 'text-error-text', label: 'Failed' },
  cancelled: { bg: 'bg-surface-tertiary', text: 'text-text-muted', label: 'Cancelled' },
};

const JOB_STATUS_MAP: Record<JobStatus, string> = {
  queued: 'Queued',
  validating: 'Validating...',
  downloading: 'Downloading...',
  converting: 'Converting...',
  finalizing: 'Finalizing...',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export const QueueManager: FC<QueueManagerProps> = ({
  items,
  config,
  onConfigChange,
  onReorder,
  onRemove,
  onCancel,
  onRetry,
  onSwitchQuality,
  highlightIds = [],
  onDownload,
  onExtractAudio,
  extractingAudio,
  onClearCompleted,
}) => {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const dragNodeRef = useRef<HTMLDivElement | null>(null);

  const pendingItems = items.filter((i) => i.status === 'pending');
  const activeItems = items.filter((i) => i.status === 'active' || i.status === 'resolving');
  const completedItems = items.filter((i) => i.status === 'completed' || i.status === 'failed' || i.status === 'cancelled');

  const handleDragStart = useCallback((e: DragEvent<HTMLDivElement>, index: number) => {
    setDraggedIndex(index);
    dragNodeRef.current = e.currentTarget;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));

    // Add dragging class after a brief delay to allow the drag image to be captured
    setTimeout(() => {
      if (dragNodeRef.current) {
        dragNodeRef.current.classList.add('opacity-50');
      }
    }, 0);
  }, []);

  const handleDragEnd = useCallback(() => {
    if (dragNodeRef.current) {
      dragNodeRef.current.classList.remove('opacity-50');
    }
    setDraggedIndex(null);
    setDragOverIndex(null);
    dragNodeRef.current = null;
  }, []);

  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    if (draggedIndex !== null && draggedIndex !== index) {
      setDragOverIndex(index);
    }
  }, [draggedIndex]);

  const handleDragLeave = useCallback(() => {
    setDragOverIndex(null);
  }, []);

  const handleDrop = useCallback((e: DragEvent<HTMLDivElement>, toIndex: number) => {
    e.preventDefault();
    const fromIndex = draggedIndex;

    if (fromIndex !== null && fromIndex !== toIndex) {
      // Only allow reordering of pending items
      const fromItem = items[fromIndex];
      const toItem = items[toIndex];

      if (fromItem.status === 'pending' && toItem.status === 'pending') {
        onReorder(fromIndex, toIndex);
      }
    }

    handleDragEnd();
  }, [draggedIndex, items, onReorder, handleDragEnd]);

  const handleModeChange = useCallback((mode: QueueProcessingMode) => {
    onConfigChange({ ...config, processingMode: mode });
  }, [config, onConfigChange]);

  const handleConcurrentChange = useCallback((value: number) => {
    onConfigChange({ ...config, maxConcurrent: Math.max(1, Math.min(5, value)) });
  }, [config, onConfigChange]);

  const renderQueueItem = (item: QueueItem, index: number, isDraggable: boolean) => {
    const statusStyle = STATUS_STYLES[item.status] || STATUS_STYLES.pending;
    const platformInfo = item.platform ? PLATFORMS[item.platform] : null;
    const progress = item.progress;
    const showProgress = item.status === 'active' && progress;
    const highlighted = highlightIds.includes(item.id);

    return (
      <div
        key={item.id}
        data-testid="queue-item"
        draggable={isDraggable && item.status === 'pending'}
        onDragStart={(e) => handleDragStart(e, index)}
        onDragEnd={handleDragEnd}
        onDragOver={(e) => handleDragOver(e, index)}
        onDragLeave={handleDragLeave}
        onDrop={(e) => handleDrop(e, index)}
        className={`
          relative p-3 rounded-lg bg-surface-secondary border border-border-light
          ${isDraggable && item.status === 'pending' ? 'cursor-grab active:cursor-grabbing' : ''}
          ${dragOverIndex === index ? 'border-accent border-2' : ''}
          ${highlighted ? 'ring-2 ring-accent animate-pulse' : ''}
          transition-all duration-200
        `}
      >
        <div className="flex flex-wrap sm:flex-nowrap items-start gap-x-3 gap-y-1">
          {/* Drag handle for pending items */}
          {isDraggable && item.status === 'pending' && (
            <div className="flex-shrink-0 text-text-muted mt-1">
              <Icon name="gripHorizontal" size="sm" />
            </div>
          )}

          {/* Platform icon */}
          <div className={`flex-shrink-0 ${platformInfo?.color || 'text-text-muted'}`}>
            <PlatformIcon platform={item.platform || ''} size="md" />
          </div>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-2 gap-y-1 mb-1">
              <span className={`text-xs px-2 py-0.5 rounded-full ${statusStyle.bg} ${statusStyle.text}`}>
                {progress ? JOB_STATUS_MAP[progress.status] || statusStyle.label : statusStyle.label}
              </span>
              {item.quality === 'mp3' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 text-purple-600 text-xs font-medium">
                  <Icon name="music" size="xs" />
                  MP3
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 text-xs font-medium">
                  <Icon name="video" size="xs" />
                  {item.quality}
                </span>
              )}
              {item.estimatedSize ? (
                <span
                  className="text-xs text-text-muted tabular-nums flex-shrink-0"
                  title="Estimated size"
                >
                  ~{formatSize(item.estimatedSize)}
                </span>
              ) : null}
              {(item.progress?.title || item.label) && (
                <span className="order-last sm:order-none w-full sm:w-auto text-sm text-text-primary font-medium truncate">
                  {item.progress?.title || item.label}
                </span>
              )}
              {item.startedAt !== undefined && item.status !== 'pending' && (
                <span className="sm:ml-auto flex-shrink-0">
                  <ElapsedTime
                    startedAt={item.startedAt}
                    endedAt={item.status === 'active' || item.status === 'resolving' ? undefined : item.completedAt}
                    label={item.status === 'completed' ? 'Took' : undefined}
                  />
                </span>
              )}
            </div>
            <div className="text-sm text-text-muted truncate">
              {item.url}
            </div>

            {/* Progress bar for active items */}
            {showProgress && (
              <div className="mt-2">
                <SmoothProgressBar
                  progress={progress.progress}
                  isActive={true}
                  speed={progress.speed}
                  eta={progress.eta}
                />
              </div>
            )}

            {/* Error message for failed items */}
            {item.status === 'failed' && item.error && (
              <div className="mt-2 text-xs text-error-text flex flex-wrap items-center gap-2" role="alert">
                <span>{item.error}</span>
                {item.suggestedQuality && onSwitchQuality && (
                  <button
                    type="button"
                    onClick={() => onSwitchQuality(item.id, item.suggestedQuality!)}
                    className="px-2 py-0.5 rounded border border-border bg-white text-text-primary hover:border-accent hover:text-accent transition-colors"
                  >
                    Switch to {item.suggestedQuality === 'mp3' ? 'MP3' : item.suggestedQuality}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="w-full sm:w-auto flex-shrink-0 flex items-center justify-end gap-1">
            {/* Download button for completed items */}
            {item.status === 'completed' && item.jobId && (
              <button
                onClick={() => onDownload(item.jobId!)}
                className="p-1.5 text-success hover:bg-success-light rounded transition-colors"
                title="Download file"
              >
                <Icon name="download" size="sm" />
              </button>
            )}

            {/* Extract audio button for completed video items (not MP3) */}
            {item.status === 'completed' && item.jobId && item.quality !== 'mp3' && (
              <button
                onClick={() => onExtractAudio(item.jobId!)}
                disabled={extractingAudio.has(item.jobId!)}
                className="p-1.5 text-purple-500 hover:bg-purple-50 rounded transition-colors disabled:opacity-50"
                title="Save as MP3"
              >
                <Icon
                  name={extractingAudio.has(item.jobId!) ? 'loader2' : 'music'}
                  size="sm"
                  className={extractingAudio.has(item.jobId!) ? 'animate-spin' : ''}
                />
              </button>
            )}

            {/* Retry button for failed items */}
            {item.status === 'failed' && (
              <button
                onClick={() => onRetry(item.id)}
                className="p-1.5 text-warning hover:bg-warning-light rounded transition-colors"
                title="Retry download"
              >
                <Icon name="refreshCw" size="sm" />
              </button>
            )}

            {/* Cancel button for active items */}
            {item.status === 'active' && (
              <button
                onClick={() => onCancel(item.id)}
                className="p-1.5 text-error hover:bg-error-light rounded transition-colors"
                title="Cancel download"
              >
                <Icon name="x" size="sm" />
              </button>
            )}

            {/* Remove button for pending/cancelled/failed items */}
            {(item.status === 'pending' || item.status === 'resolving' || item.status === 'cancelled' || item.status === 'failed' || item.status === 'completed') && (
              <button
                onClick={() => onRemove(item.id)}
                className="p-1.5 text-text-muted hover:text-error hover:bg-error-light rounded transition-colors"
                title="Remove from queue"
              >
                <Icon name="trash2" size="sm" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  if (items.length === 0) {
    return null;
  }

  return (
    <div className="card space-y-4">
      {/* Header with config */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-lg font-semibold text-text-primary">Download Queue</h2>

        {/* Processing mode toggle */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 bg-surface-tertiary rounded-lg p-1">
            <button
              onClick={() => handleModeChange('sequential')}
              className={`px-3 py-1 text-sm rounded-md transition-colors ${
                config.processingMode === 'sequential'
                  ? 'bg-white text-text-primary shadow-sm'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              Sequential
            </button>
            <button
              onClick={() => handleModeChange('parallel')}
              className={`px-3 py-1 text-sm rounded-md transition-colors ${
                config.processingMode === 'parallel'
                  ? 'bg-white text-text-primary shadow-sm'
                  : 'text-text-muted hover:text-text-primary'
              }`}
            >
              Parallel
            </button>
          </div>

          {/* Concurrent count for parallel mode */}
          {config.processingMode === 'parallel' && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-text-muted">Max:</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => handleConcurrentChange(config.maxConcurrent - 1)}
                  className="w-6 h-6 flex items-center justify-center rounded bg-surface-tertiary text-text-muted hover:text-text-primary hover:bg-border-light transition-colors"
                  disabled={config.maxConcurrent <= 1}
                >
                  -
                </button>
                <span className="w-6 text-center text-sm text-text-primary">{config.maxConcurrent}</span>
                <button
                  onClick={() => handleConcurrentChange(config.maxConcurrent + 1)}
                  className="w-6 h-6 flex items-center justify-center rounded bg-surface-tertiary text-text-muted hover:text-text-primary hover:bg-border-light transition-colors"
                  disabled={config.maxConcurrent >= 5}
                >
                  +
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Queue stats */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span className="w-2 h-2 flex-shrink-0 rounded-full bg-text-muted"></span>
          <span className="text-text-muted">Pending: {pendingItems.length}</span>
        </div>
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span className="w-2 h-2 flex-shrink-0 rounded-full bg-info animate-pulse"></span>
          <span className="text-text-muted">Active: {activeItems.length}</span>
        </div>
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span className="w-2 h-2 flex-shrink-0 rounded-full bg-success"></span>
          <span className="text-text-muted">Completed: {completedItems.length}</span>
        </div>
        {completedItems.length > 0 && (
          <button
            onClick={onClearCompleted}
            className="ml-auto whitespace-nowrap text-xs text-text-muted hover:text-text-primary transition-colors"
          >
            Clear completed
          </button>
        )}
      </div>

      {/* Queue items by section */}
      <div className="space-y-4">
        {/* Active downloads */}
        {activeItems.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-info-text">Active</h3>
            <div className="space-y-2">
              {items.filter((i) => i.status === 'active' || i.status === 'resolving').map((item) =>
                renderQueueItem(item, items.indexOf(item), false)
              )}
            </div>
          </div>
        )}

        {/* Pending items - draggable */}
        {pendingItems.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-text-muted flex items-center gap-2">
              Pending
              <span className="text-xs text-text-muted">(drag to reorder)</span>
            </h3>
            <div className="space-y-2">
              {items.filter((i) => i.status === 'pending').map((item) =>
                renderQueueItem(item, items.indexOf(item), true)
              )}
            </div>
          </div>
        )}

        {/* Completed/Failed items - newest first */}
        {completedItems.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-text-muted">History</h3>
            <div className="space-y-2 max-h-48 overflow-y-auto queue-scrollbar">
              {items.filter((i) => ['completed', 'failed', 'cancelled'].includes(i.status)).reverse().map((item) =>
                renderQueueItem(item, items.indexOf(item), false)
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
