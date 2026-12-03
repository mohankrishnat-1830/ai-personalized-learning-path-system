import { FaceLandmarker, FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision';

export interface VisionTelemetrySample {
  engineMode: 'mediapipe_cv' | 'canvas_guard';
  faceCount: number;
  lookingAway: boolean;
  headMovement: boolean;
  leftFrame: boolean;
  phoneDetected: boolean;
  lightingOk: boolean;
  brightness: number;
  confidence: number;
  summaryLabel: string;
}

export interface VisionMonitorController {
  analyzeFrame: () => Promise<VisionTelemetrySample>;
  captureSnapshotB64: (maxWidth?: number, quality?: number) => string | null;
  dispose: () => void;
  getEngineMode: () => 'mediapipe_cv' | 'canvas_guard';
}

const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const OBJECT_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';

export function captureVideoFrameBase64(
  video: HTMLVideoElement | null,
  maxWidth = 384,
  quality = 0.72,
): string | null {
  if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return null;
  }
  const scale = Math.min(1, maxWidth / video.videoWidth);
  const w = Math.max(64, Math.round(video.videoWidth * scale));
  const h = Math.max(48, Math.round(video.videoHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, w, h);
  try {
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return null;
  }
}

export async function createVisionMonitor(
  videoEl: HTMLVideoElement | null,
): Promise<VisionMonitorController> {
  let faceLandmarker: FaceLandmarker | null = null;
  let objectDetector: ObjectDetector | null = null;
  let engineMode: 'mediapipe_cv' | 'canvas_guard' = 'canvas_guard';
  let disposed = false;

  const scratchCanvas = document.createElement('canvas');
  scratchCanvas.width = 160;
  scratchCanvas.height = 120;
  const scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });

  let previousFrameLuma: Uint8Array | null = null;
  let prevNoseX: number | null = null;
  let prevNoseY: number | null = null;
  let lastVideoTime = -1;

  // Attempt asynchronous initialization of MediaPipe FaceLandmarker + ObjectDetector
  const initMediaPipe = async () => {
    try {
      const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_CDN);
      if (disposed) return;

      const fl = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numFaces: 3,
        minFaceDetectionConfidence: 0.45,
        minFacePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      });

      if (disposed) {
        fl.close();
        return;
      }
      faceLandmarker = fl;
      engineMode = 'mediapipe_cv';

      try {
        const od = await ObjectDetector.createFromOptions(vision, {
          baseOptions: { modelAssetPath: OBJECT_MODEL_URL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          scoreThreshold: 0.55,
          maxResults: 4,
          categoryAllowlist: ['cell phone', 'mobile phone', 'laptop'],
        });
        if (disposed) {
          od.close();
          return;
        }
        objectDetector = od;
      } catch {
        // Object detector optional; FaceLandmarker still runs
      }
    } catch {
      engineMode = 'canvas_guard';
    }
  };

  // Start background MediaPipe bootstrap without blocking exam entry
  void initMediaPipe();

  const analyzeCanvasFallback = (): VisionTelemetrySample => {
    if (!videoEl || !scratchCtx || videoEl.readyState < 2 || videoEl.videoWidth === 0) {
      return {
        engineMode: 'canvas_guard',
        faceCount: 0,
        lookingAway: false,
        headMovement: false,
        leftFrame: true,
        phoneDetected: false,
        lightingOk: false,
        brightness: 0,
        confidence: 0.4,
        summaryLabel: 'Video frame unavailable',
      };
    }

    const w = scratchCanvas.width;
    const h = scratchCanvas.height;
    scratchCtx.drawImage(videoEl, 0, 0, w, h);
    const { data } = scratchCtx.getImageData(0, 0, w, h);
    const totalPixels = w * h;
    const currentLuma = new Uint8Array(totalPixels);

    let lumaSum = 0;
    let centerLumaSum = 0;
    let centerCount = 0;
    let lumaVarianceSum = 0;
    let motionCount = 0;

    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const idx = y * w + x;
        const p = idx * 4;
        const luma = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
        currentLuma[idx] = luma;
        lumaSum += luma;

        if (x > w * 0.25 && x < w * 0.75 && y > h * 0.18 && y < h * 0.85) {
          centerLumaSum += luma;
          centerCount += 1;
        }
        if (previousFrameLuma && Math.abs(luma - previousFrameLuma[idx]) > 28) {
          motionCount += 1;
        }
      }
    }

    const meanLuma = lumaSum / Math.max(1, totalPixels);
    for (let i = 0; i < totalPixels; i += 4) {
      const d = currentLuma[i] - meanLuma;
      lumaVarianceSum += d * d;
    }
    const stdDev = Math.sqrt(lumaVarianceSum / Math.max(1, totalPixels / 4));
    const motionRatio = previousFrameLuma ? motionCount / totalPixels : 0;
    previousFrameLuma = currentLuma;

    const lightingOk = meanLuma >= 22 && meanLuma <= 246;
    const hasStructuredForeground = stdDev >= 7.5 || (centerCount > 0 && centerLumaSum / centerCount > 24);
    const headMovement = motionRatio > 0.34;
    const faceCount = hasStructuredForeground && lightingOk ? 1 : 0;

    return {
      engineMode: 'canvas_guard',
      faceCount,
      lookingAway: false,
      headMovement,
      leftFrame: faceCount === 0,
      phoneDetected: false,
      lightingOk,
      brightness: Number(meanLuma.toFixed(1)),
      confidence: faceCount === 1 ? 0.74 : 0.48,
      summaryLabel:
        faceCount === 1
          ? headMovement
            ? 'Unusual movement detected'
            : 'Candidate visible (Canvas Guard)'
          : 'No clear subject in frame',
    };
  };

  const analyzeFrame = async (): Promise<VisionTelemetrySample> => {
    if (
      disposed ||
      !videoEl ||
      videoEl.readyState < 2 ||
      videoEl.videoWidth === 0 ||
      videoEl.videoHeight === 0
    ) {
      return analyzeCanvasFallback();
    }

    if (!faceLandmarker) {
      return analyzeCanvasFallback();
    }

    try {
      const nowMs = performance.now();
      if (videoEl.currentTime === lastVideoTime && lastVideoTime >= 0) {
        return analyzeCanvasFallback();
      }
      lastVideoTime = videoEl.currentTime;

      const faceResult = faceLandmarker.detectForVideo(videoEl, nowMs);
      const faces = faceResult.faceLandmarks || [];
      const faceCount = faces.length;

      let lookingAway = false;
      let headMovement = false;
      let phoneDetected = false;
      const leftFrame = faceCount === 0;

      if (faceCount >= 1) {
        const lm = faces[0];
        // Nose tip (1), Left cheek (234), Right cheek (454), Forehead (10), Chin (152)
        const nose = lm[1];
        const leftCheek = lm[234];
        const rightCheek = lm[454];
        if (nose && leftCheek && rightCheek) {
          const faceWidth = Math.max(0.05, Math.abs(rightCheek.x - leftCheek.x));
          const leftDist = Math.abs(nose.x - leftCheek.x) / faceWidth;
          const rightDist = Math.abs(rightCheek.x - nose.x) / faceWidth;
          const yawAsymmetry = Math.abs(leftDist - rightDist);
          if (yawAsymmetry > 0.42 || nose.x < 0.16 || nose.x > 0.84) {
            lookingAway = true;
          }
          if (prevNoseX !== null && prevNoseY !== null) {
            const delta = Math.hypot(nose.x - prevNoseX, nose.y - prevNoseY);
            if (delta > 0.14) {
              headMovement = true;
            }
          }
          prevNoseX = nose.x;
          prevNoseY = nose.y;
        }
      } else {
        prevNoseX = null;
        prevNoseY = null;
      }

      if (objectDetector) {
        try {
          const objRes = objectDetector.detectForVideo(videoEl, nowMs);
          for (const det of objRes.detections || []) {
            for (const cat of det.categories || []) {
              const name = (cat.categoryName || '').toLowerCase();
              if ((name.includes('phone') || name.includes('cell')) && (cat.score || 0) >= 0.58) {
                phoneDetected = true;
              }
            }
          }
        } catch {
          // Ignore transient object inference drop
        }
      }

      const fallbackSample = analyzeCanvasFallback();
      let summaryLabel = 'Face Verified · Focused';
      if (phoneDetected) summaryLabel = 'Phone Object Flagged';
      else if (faceCount > 1) summaryLabel = `${faceCount} Faces Detected`;
      else if (faceCount === 0) summaryLabel = 'Face Not Visible';
      else if (lookingAway) summaryLabel = 'Looking Away Detected';
      else if (headMovement) summaryLabel = 'Sudden Head Movement';

      return {
        engineMode: 'mediapipe_cv',
        faceCount,
        lookingAway,
        headMovement,
        leftFrame,
        phoneDetected,
        lightingOk: fallbackSample.lightingOk,
        brightness: fallbackSample.brightness,
        confidence: faceCount === 1 ? 0.93 : 0.85,
        summaryLabel,
      };
    } catch {
      return analyzeCanvasFallback();
    }
  };

  return {
    analyzeFrame,
    captureSnapshotB64: (maxWidth = 384, quality = 0.72) =>
      captureVideoFrameBase64(videoEl, maxWidth, quality),
    getEngineMode: () => engineMode,
    dispose: () => {
      disposed = true;
      try {
        faceLandmarker?.close();
      } catch {
        // Ignore
      }
      try {
        objectDetector?.close();
      } catch {
        // Ignore
      }
      faceLandmarker = null;
      objectDetector = null;
    },
  };
}
