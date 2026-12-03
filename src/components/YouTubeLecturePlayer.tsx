import React, { useEffect, useRef, useState } from 'react';
import { clampVideoPlaybackRate } from '../utils/lms';

interface YouTubePlayerInstance {
  destroy: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlaybackRate: () => number;
  setPlaybackRate: (rate: number) => void;
}

interface YouTubeNamespace {
  Player: new (
    el: HTMLElement | string,
    opts: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YouTubePlayerInstance }) => void;
        onStateChange?: (e: { data: number; target: YouTubePlayerInstance }) => void;
        onPlaybackRateChange?: (e: { data: number; target: YouTubePlayerInstance }) => void;
        onError?: () => void;
      };
    },
  ) => YouTubePlayerInstance;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
  };
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YouTubeNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YouTubeNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YouTubeNamespace>((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady;
    const timeoutId = window.setTimeout(() => {
      ytApiPromise = null;
      reject(new Error('YouTube Player API timed out'));
    }, 10000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      if (previousReady) previousReady();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        ytApiPromise = null;
        reject(new Error('YouTube Player API missing after load'));
      }
    };

    const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existingScript) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        window.clearTimeout(timeoutId);
        ytApiPromise = null;
        reject(new Error('Failed to load YouTube IFrame API'));
      };
      document.head.appendChild(tag);
    }
  });
  return ytApiPromise;
}

function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export interface YouTubeLecturePlayerProps {
  videoId: string;
  title: string;
  playbackRate: number;
  initialWatchPct?: number;
  onProgress: (watchPct: number, rate: number, forceSync?: boolean) => void;
  onSpeedClamped?: (clampedRate: number) => void;
}

export function YouTubeLecturePlayer({
  videoId,
  title,
  playbackRate,
  initialWatchPct = 0,
  onProgress,
  onSpeedClamped,
}: YouTubeLecturePlayerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YouTubePlayerInstance | null>(null);
  const pollRef = useRef<number | null>(null);
  const watchedSecondsRef = useRef<Set<number>>(new Set());
  const seededRef = useRef(false);
  const lastPlayTimeRef = useRef<number | null>(null);

  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;
  const onSpeedClampedRef = useRef(onSpeedClamped);
  onSpeedClampedRef.current = onSpeedClamped;
  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;
  const initialWatchPctRef = useRef(initialWatchPct);

  const [apiFailed, setApiFailed] = useState(false);
  const [livePct, setLivePct] = useState(Math.round(initialWatchPct));
  const [currentSec, setCurrentSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [skipNotice, setSkipNotice] = useState<string | null>(null);

  useEffect(() => {
    watchedSecondsRef.current = new Set();
    seededRef.current = false;
    lastPlayTimeRef.current = null;
    initialWatchPctRef.current = initialWatchPct;
    setLivePct(Math.round(initialWatchPct));
    setCurrentSec(0);
    setDurationSec(0);
    setSkipNotice(null);
    setApiFailed(false);

    let cancelled = false;
    const stopPolling = () => {
      if (pollRef.current !== null) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };

    const seedFromInitial = (dur: number) => {
      if (seededRef.current || dur <= 0) return;
      seededRef.current = true;
      const seededLimit = Math.floor((Math.min(100, Math.max(0, initialWatchPctRef.current)) / 100) * dur);
      for (let s = 0; s < seededLimit; s += 1) {
        watchedSecondsRef.current.add(s);
      }
    };

    const sampleProgress = (player: YouTubePlayerInstance) => {
      const dur = Number(player.getDuration?.() || 0);
      const cur = Number(player.getCurrentTime?.() || 0);
      if (!Number.isFinite(dur) || dur <= 0) return;

      seedFromInitial(dur);
      setDurationSec(dur);
      setCurrentSec(cur);

      const prev = lastPlayTimeRef.current;
      if (prev !== null && cur > prev) {
        if (cur - prev <= 4.5) {
          const fromSec = Math.max(0, Math.floor(prev));
          const toSec = Math.min(Math.floor(dur) - 1, Math.floor(cur));
          for (let s = fromSec; s <= toSec; s += 1) {
            watchedSecondsRef.current.add(s);
          }
          setSkipNotice(null);
        } else {
          setSkipNotice('Fast-forwarding does not count toward watched percentage');
        }
      } else if (prev === null) {
        watchedSecondsRef.current.add(Math.min(Math.floor(dur) - 1, Math.max(0, Math.floor(cur))));
      }
      lastPlayTimeRef.current = cur;

      const pct = Math.min(100, Math.round((watchedSecondsRef.current.size / Math.max(1, Math.floor(dur))) * 100));
      const clamped = clampVideoPlaybackRate(Number(player.getPlaybackRate?.() || playbackRateRef.current));
      setLivePct(pct);
      onProgressRef.current(pct, clamped, pct >= 90);
    };

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return;
        const mountNode = document.createElement('div');
        mountNode.style.width = '100%';
        mountNode.style.height = '100%';
        hostRef.current.innerHTML = '';
        hostRef.current.appendChild(mountNode);

        playerRef.current = new YT.Player(mountNode, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            enablejsapi: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: ({ target }) => {
              if (cancelled) return;
              const safeRate = clampVideoPlaybackRate(playbackRateRef.current);
              try {
                target.setPlaybackRate(safeRate);
              } catch {
                // Non-fatal if YouTube ignores speed before playback
              }
              const dur = Number(target.getDuration?.() || 0);
              if (dur > 0) {
                seedFromInitial(dur);
                setDurationSec(dur);
              }
            },
            onPlaybackRateChange: ({ data, target }) => {
              const clamped = clampVideoPlaybackRate(Number(data));
              if (Number(data) > 1.5) {
                try {
                  target.setPlaybackRate(clamped);
                } catch {
                  // Ignore if unsupported
                }
                onSpeedClampedRef.current?.(clamped);
              }
            },
            onStateChange: ({ data, target }) => {
              if (data === YT.PlayerState.PLAYING) {
                lastPlayTimeRef.current = Number(target.getCurrentTime?.() || 0);
                stopPolling();
                pollRef.current = window.setInterval(() => sampleProgress(target), 1000);
              } else if (data === YT.PlayerState.ENDED) {
                stopPolling();
                const dur = Number(target.getDuration?.() || 0);
                seedFromInitial(dur);
                const curPct =
                  dur > 0
                    ? Math.min(100, Math.round((watchedSecondsRef.current.size / Math.max(1, Math.floor(dur))) * 100))
                    : 0;
                const finalPct = curPct >= 80 || (dur > 0 && dur <= 15) ? 100 : curPct;
                const clamped = clampVideoPlaybackRate(Number(target.getPlaybackRate?.() || playbackRateRef.current));
                setLivePct(finalPct);
                onProgressRef.current(finalPct, clamped, finalPct >= 90);
              } else {
                stopPolling();
                lastPlayTimeRef.current = null;
              }
            },
            onError: () => {
              stopPolling();
              setApiFailed(true);
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) setApiFailed(true);
      });

    return () => {
      cancelled = true;
      stopPolling();
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Ignore teardown errors
        }
        playerRef.current = null;
      }
    };
  }, [videoId]);

  useEffect(() => {
    const safeRate = clampVideoPlaybackRate(playbackRate);
    try {
      playerRef.current?.setPlaybackRate?.(safeRate);
    } catch {
      // Ignore if player not yet ready
    }
  }, [playbackRate]);

  if (apiFailed) {
    return (
      <div className="space-y-2">
        <iframe
          src={`https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1`}
          title={title}
          className="course-detail__media-frame w-full aspect-video rounded-lg"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] ui-text-amber">
          <span>YouTube watch telemetry was blocked by browser/offline mode — complete manually if needed:</span>
          <button
            type="button"
            onClick={() => onProgressRef.current(100, clampVideoPlaybackRate(playbackRate), true)}
            className="ui-btn-outline px-2.5 py-1 rounded-md font-semibold cursor-pointer"
          >
            Sync Watched 100%
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        ref={hostRef}
        aria-label={title}
        className="course-detail__media-frame w-full aspect-video rounded-lg overflow-hidden bg-black"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular ui-text-muted px-0.5">
        <span className="ui-text-cyan">
          Monitoring YouTube · {livePct}% watched
          {durationSec > 0 ? ` · ${formatClock(currentSec)} / ${formatClock(durationSec)}` : ''} ·{' '}
          {clampVideoPlaybackRate(playbackRate)}x speed
        </span>
        {skipNotice && <span className="text-amber-400 font-sans">{skipNotice}</span>}
      </div>
    </div>
  );
}
