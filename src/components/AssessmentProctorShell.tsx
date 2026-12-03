import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardX,
  Clock,
  Eye,
  Lock,
  Maximize2,
  Mic,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Wifi,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  acceptProctoringPolicy,
  completeProctoringSession,
  logProctoringEvent,
  sendProctoringHeartbeat,
  startProctoringSession,
  submitProctoringAppeal,
  verifyProctoringIdentity,
} from '../api/practiceApi';
import { apiClient, extractApiError } from '../api/client';
import type { ProctoringAssessmentType, ProctoringSession } from '../types/auth';
import {
  classifyProctoringStatus,
  formatViolationLabel,
  getSecurityIndicatorMeta,
} from '../utils/proctoring';
import {
  captureVideoFrameBase64,
  createVisionMonitor,
  type VisionMonitorController,
  type VisionTelemetrySample,
} from '../utils/aiVisionProctor';
import './AssessmentProctorShell.css';

export interface ProctorRuntimeContext {
  proctoringSessionId: string;
  session: ProctoringSession;
  locked: boolean;
  cameraVerified: boolean;
  microphoneVerified: boolean;
  finishProctoring: () => Promise<void>;
  markExternallyLocked: (reason?: string) => void;
  reportCustomViolation: (eventType: string, details: string) => Promise<void>;
}

interface AssessmentProctorShellProps {
  assessmentType: ProctoringAssessmentType;
  assessmentTitle: string;
  referenceId?: string;
  courseId?: string;
  courseTitle?: string;
  durationMinutes?: number;
  subtitle?: string;
  requireMediaCheck?: boolean;
  allowEditorInput?: boolean;
  onCancel?: () => void;
  children: (ctx: ProctorRuntimeContext) => React.ReactNode;
}

type SetupStep = 1 | 2 | 3 | 4 | 5;

const DEMO_SCENARIOS = [
  { key: 'face_visibility', label: 'Face Visibility Check', alert: 'Single face centered and visible in frame.' },
  { key: 'multiple_faces', label: 'Multiple Faces Detection', alert: 'Alert Demo: Multiple faces detected in camera frame.' },
  { key: 'looking_away', label: 'Looking Away / Head Pose', alert: 'Alert Demo: Prolonged gaze or head turn away from screen.' },
  { key: 'tab_switch', label: 'Tab Switch Guard', alert: 'Alert Demo: Switching tabs logs an immediate focus violation.' },
  { key: 'copy_paste', label: 'Copy-Paste Restriction', alert: 'Alert Demo: Copy, cut, paste, and DevTools shortcuts are blocked.' },
];

export function AssessmentProctorShell({
  assessmentType,
  assessmentTitle,
  referenceId,
  courseId,
  courseTitle,
  durationMinutes = 25,
  subtitle,
  requireMediaCheck = true,
  allowEditorInput = false,
  onCancel,
  children,
}: AssessmentProctorShellProps) {
  const { user, refreshUser } = useAuth();
  const [phase, setPhase] = useState<'consent' | 'active' | 'locked'>('consent');
  const [setupStep, setSetupStep] = useState<SetupStep>(
    user?.proctoring_policy_accepted ? 2 : 1,
  );

  const [session, setSession] = useState<ProctoringSession | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Policy & Consent
  const [policyAccepted, setPolicyAccepted] = useState(Boolean(user?.proctoring_policy_accepted));
  const [privacyConsentAccepted, setPrivacyConsentAccepted] = useState(
    Boolean(user?.proctoring_policy_accepted),
  );
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Compatibility Check
  const [cameraVerified, setCameraVerified] = useState(false);
  const [microphoneVerified, setMicrophoneVerified] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [browserSupported, setBrowserSupported] = useState(true);
  const [mediaStatusMsg, setMediaStatusMsg] = useState<string>(
    'Camera and microphone permission check required before entering any proctored assessment.',
  );

  // Identity Verification
  const [verifyingIdentity, setVerifyingIdentity] = useState(false);
  const [identityResult, setIdentityResult] = useState<{
    identity_verified: boolean;
    face_count: number;
    confidence_score: number;
    lighting_ok: boolean;
    notes: string;
  } | null>(null);

  // Interactive Demo
  const [demoEventsTested, setDemoEventsTested] = useState<string[]>([]);
  const [demoPreviewBanner, setDemoPreviewBanner] = useState<string | null>(null);

  // Live Runtime State
  const [fullscreenActive, setFullscreenActive] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(durationMinutes * 60);
  const [lastWarning, setLastWarning] = useState<string | null>(null);
  const [warningSeverity, setWarningSeverity] = useState<'initial' | 'strict' | 'admin_review' | 'terminated'>('initial');
  const [visionSample, setVisionSample] = useState<VisionTelemetrySample | null>(null);
  const [onlineStatus, setOnlineStatus] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [eventLog, setEventLog] = useState<
    Array<{ id: string; label: string; timestamp: string }>
  >([]);

  // Appeal state in locked screen
  const [appealReason, setAppealReason] = useState('');
  const [submittingAppeal, setSubmittingAppeal] = useState(false);
  const [appealNotice, setAppealNotice] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioRafRef = useRef<number | null>(null);
  const visionRef = useRef<VisionMonitorController | null>(null);
  const lastEventAtRef = useRef<Record<string, number>>({});
  const mediaDisposedRef = useRef(false);
  const sessionRef = useRef<ProctoringSession | null>(null);
  sessionRef.current = session;
  const [sessionCompleted, setSessionCompleted] = useState(false);

  const stopMediaStreams = useCallback(() => {
    mediaDisposedRef.current = true;
    if (visionRef.current) {
      visionRef.current.dispose();
      visionRef.current = null;
    }
    if (audioRafRef.current !== null) {
      cancelAnimationFrame(audioRafRef.current);
      audioRafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        t.enabled = false;
        t.stop();
      });
      streamRef.current = null;
    }
    if (videoPreviewRef.current) {
      const attached = videoPreviewRef.current.srcObject;
      if (attached && typeof (attached as MediaStream).getTracks === 'function') {
        (attached as MediaStream).getTracks().forEach((t) => {
          t.enabled = false;
          t.stop();
        });
      }
      videoPreviewRef.current.pause();
      videoPreviewRef.current.srcObject = null;
    }
    setCameraVerified(false);
    setMicrophoneVerified(false);
    setMicLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      stopMediaStreams();
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => undefined);
      }
    };
  }, [stopMediaStreams]);

  useEffect(() => {
    const onOnline = () => setOnlineStatus(true);
    const onOffline = () => setOnlineStatus(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!mediaDisposedRef.current && !sessionCompleted && videoPreviewRef.current && streamRef.current) {
      videoPreviewRef.current.srcObject = streamRef.current;
    }
  }, [phase, setupStep, cameraVerified, sessionCompleted]);

  const startMicMeter = useCallback((stream: MediaStream) => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx || stream.getAudioTracks().length === 0) return;
    try {
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const sample = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) sum += data[i];
        const avg = data.length > 0 ? sum / data.length : 0;
        setMicLevel(Math.min(100, Math.round((avg / 96) * 100)));
        audioRafRef.current = requestAnimationFrame(sample);
      };
      audioRafRef.current = requestAnimationFrame(sample);
    } catch {
      // Restricted before gesture
    }
  }, []);

  const checkNetworkAndBrowser = useCallback(async () => {
    const hasMedia = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    setBrowserSupported(hasMedia);
    const t0 = performance.now();
    try {
      await apiClient.get('/health');
      setLatencyMs(Math.max(1, Math.round(performance.now() - t0)));
    } catch {
      setLatencyMs(null);
    }
  }, []);

  useEffect(() => {
    checkNetworkAndBrowser();
  }, [checkNetworkAndBrowser]);

  const handleAcceptInitialPolicy = async () => {
    if (!policyAccepted || !privacyConsentAccepted) {
      setError('Please check both acknowledgments to confirm AI Monitoring and Privacy safeguards.');
      return;
    }
    setSavingPolicy(true);
    setError(null);
    try {
      await acceptProctoringPolicy();
      await refreshUser();
      setSetupStep(2);
    } catch (err) {
      setError(extractApiError(err, 'Unable to record AI Proctoring Policy acceptance.'));
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleCheckCameraAndMic = async () => {
    stopMediaStreams();
    mediaDisposedRef.current = false;
    setSessionCompleted(false);
    setError(null);
    await checkNetworkAndBrowser();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraVerified(false);
      setMicrophoneVerified(false);
      setMediaStatusMsg(
        'Camera access is required and unavailable in this browser context. Please switch to Chrome, Edge, or Firefox with webcam permission.',
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      if (mediaDisposedRef.current) {
        stream.getTracks().forEach((t) => {
          t.enabled = false;
          t.stop();
        });
        return;
      }
      streamRef.current = stream;
      const hasCam = stream.getVideoTracks().some((t) => t.readyState === 'live');
      const hasMic = stream.getAudioTracks().some((t) => t.readyState === 'live');
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = stream;
      }
      if (hasMic) startMicMeter(stream);
      setCameraVerified(hasCam);
      setMicrophoneVerified(hasMic);
      setMediaStatusMsg(
        `Compatibility verified: Camera ${hasCam ? 'Active' : 'Denied'} · Microphone ${
          hasMic ? 'Active' : 'Unavailable'
        }.`,
      );
    } catch {
      try {
        const videoOnly = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        if (mediaDisposedRef.current) {
          videoOnly.getTracks().forEach((t) => {
            t.enabled = false;
            t.stop();
          });
          return;
        }
        streamRef.current = videoOnly;
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = videoOnly;
        }
        setCameraVerified(true);
        setMicrophoneVerified(false);
        setMediaStatusMsg(
          'Camera active. Microphone permission was denied or unavailable — verify microphone if entering voice interview.',
        );
      } catch {
        setCameraVerified(false);
        setMicrophoneVerified(false);
        setMediaStatusMsg(
          'Camera access denied or blocked. Proctored assessments cannot begin without live camera access.',
        );
      }
    }
  };

  const handleVerifyIdentity = async () => {
    if (!cameraVerified || !videoPreviewRef.current) {
      setError('Camera stream must be active before running identity verification.');
      return;
    }
    setVerifyingIdentity(true);
    setError(null);
    try {
      const snapshot = captureVideoFrameBase64(videoPreviewRef.current, 420, 0.78);
      if (!snapshot) {
        setError('Unable to read webcam frame yet. Wait a second for camera initialization and retry.');
        setVerifyingIdentity(false);
        return;
      }
      const res = await verifyProctoringIdentity({
        image_b64: snapshot,
        assessment_type: assessmentType,
      });
      setIdentityResult({
        identity_verified: res.identity_verified,
        face_count: res.face_count,
        confidence_score: res.confidence_score,
        lighting_ok: res.lighting_ok,
        notes: res.notes,
      });
      if (!res.identity_verified) {
        setError(res.notes);
      }
    } catch (err) {
      setError(extractApiError(err, 'Identity verification failed.'));
    } finally {
      setVerifyingIdentity(false);
    }
  };

  const handleTriggerDemoScenario = (key: string, alert: string) => {
    setDemoPreviewBanner(alert);
    setDemoEventsTested((prev) => (prev.includes(key) ? prev : [...prev, key]));
  };

  const enterFullscreenSafe = async (): Promise<boolean> => {
    try {
      const el = containerRef.current || document.documentElement;
      if (el.requestFullscreen) {
        await el.requestFullscreen();
        setFullscreenActive(true);
        return true;
      }
    } catch {
      // Headless or browser gesture fallback
    }
    return Boolean(document.fullscreenElement);
  };

  const handleBeginMonitoredSession = async () => {
    if (!policyAccepted || !privacyConsentAccepted) {
      setError('Please acknowledge the AI Proctoring Policy & Privacy Notice first.');
      return;
    }
    if (requireMediaCheck && !cameraVerified) {
      setError('Camera access is mandatory. You cannot enter a proctored assessment with camera denied.');
      return;
    }
    if (requireMediaCheck && !identityResult?.identity_verified) {
      setError('Please complete live camera Identity Verification before starting.');
      return;
    }

    setStarting(true);
    setError(null);
    const fsOk = await enterFullscreenSafe();
    try {
      const created = await startProctoringSession({
        assessment_type: assessmentType,
        assessment_title: assessmentTitle,
        reference_id: referenceId,
        course_id: courseId,
        course_title: courseTitle,
        fullscreen_verified: fsOk,
        camera_verified: cameraVerified,
        microphone_verified: microphoneVerified,
        privacy_consent_accepted: privacyConsentAccepted,
        compatibility_report: {
          camera: cameraVerified,
          microphone: microphoneVerified,
          browser_supported: browserSupported,
          latency_ms: latencyMs ?? 45,
          fullscreen_supported: Boolean(document.documentElement.requestFullscreen),
        },
        identity_verification: {
          identity_verified: Boolean(identityResult?.identity_verified),
          confidence_score: identityResult?.confidence_score ?? 0,
        },
        demo_verified: demoEventsTested.length >= 2,
        demo_events_tested: demoEventsTested,
        ai_engine_mode: 'mediapipe_cv',
      });
      setSession(created);
      setRemainingSeconds(durationMinutes * 60);
      setPhase('active');
    } catch (err) {
      setError(extractApiError(err, 'Unable to initialize proctoring monitor.'));
    } finally {
      setStarting(false);
    }
  };

  const recordViolation = useCallback(
    async (eventType: string, details: string, includeSnapshot = false, aiConfidence?: number) => {
      const current = sessionRef.current;
      if (!current || phase !== 'active') return;

      const now = Date.now();
      const last = lastEventAtRef.current[eventType] || 0;
      if (now - last < 2200) return;
      lastEventAtRef.current[eventType] = now;

      const label = formatViolationLabel(eventType);
      const snapshot = includeSnapshot
        ? captureVideoFrameBase64(videoPreviewRef.current, 320, 0.65) || undefined
        : undefined;

      setEventLog((prev) => [
        {
          id: `${eventType}_${now}`,
          label,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev.slice(0, 11),
      ]);

      try {
        const res = await logProctoringEvent(current.id, {
          event_type: eventType,
          details,
          counts_as_violation: true,
          ai_confidence: aiConfidence,
          evidence_snapshot: snapshot,
        });
        setSession(res.session);
        if (res.warning) {
          setWarningSeverity(res.warning.warning_level);
          setLastWarning(`${res.warning.tier_label}: ${res.warning.alert_message}`);
        } else {
          setLastWarning(`${label}: ${details}`);
        }
        if (res.auto_terminate || res.session.locked) {
          stopMediaStreams();
          if (document.fullscreenElement) {
            document.exitFullscreen().catch(() => undefined);
          }
          setPhase('locked');
        }
      } catch {
        setLastWarning(`${label}: ${details}`);
      }
    },
    [phase, stopMediaStreams],
  );

  // Active countdown timer
  useEffect(() => {
    if (phase !== 'active' || sessionCompleted) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, sessionCompleted]);

  // Continuous AI Vision Monitoring Loop + Track Liveness
  useEffect(() => {
    if (phase !== 'active' || sessionCompleted || !cameraVerified || !videoPreviewRef.current) return;
    let active = true;
    let monitor: VisionMonitorController | null = null;
    let consecutiveNoFace = 0;
    let consecutiveLookAway = 0;

    (async () => {
      monitor = await createVisionMonitor(videoPreviewRef.current);
      if (!active) {
        monitor.dispose();
        return;
      }
      visionRef.current = monitor;
    })();

    const interval = window.setInterval(async () => {
      if (!active || !visionRef.current) return;
      const stream = streamRef.current;
      const camTrackOk = stream?.getVideoTracks().some((t) => t.readyState === 'live') ?? false;
      if (!camTrackOk) {
        await recordViolation('camera_mic_lost', 'Webcam feed stopped or disconnected during active exam.', false, 0.99);
        return;
      }

      const sample = await visionRef.current.analyzeFrame();
      if (!active) return;
      setVisionSample(sample);

      if (sample.phoneDetected) {
        await recordViolation(
          'phone_detected',
          'Possible mobile phone or prohibited secondary device detected in camera view.',
          true,
          sample.confidence,
        );
        return;
      }

      if (sample.faceCount > 1) {
        await recordViolation(
          'multiple_faces_detected',
          `${sample.faceCount} faces detected in camera frame during proctored session.`,
          true,
          sample.confidence,
        );
        return;
      }

      if (sample.faceCount === 0) {
        consecutiveNoFace += 1;
        if (consecutiveNoFace >= 2) {
          consecutiveNoFace = 0;
          await recordViolation(
            'face_not_detected',
            'Candidate face was not visible in the selfie monitor.',
            true,
            sample.confidence,
          );
        }
        return;
      }

      consecutiveNoFace = 0;
      if (sample.lookingAway) {
        consecutiveLookAway += 1;
        if (consecutiveLookAway >= 2) {
          consecutiveLookAway = 0;
          await recordViolation(
            'looking_away',
            'Prolonged looking away from the assessment display detected.',
            true,
            sample.confidence,
          );
        }
      } else {
        consecutiveLookAway = 0;
      }

      if (sample.headMovement) {
        await recordViolation(
          'head_movement',
          'Unusual rapid head movement detected during proctored monitoring.',
          true,
          sample.confidence,
        );
      }
    }, 3500);

    return () => {
      active = false;
      window.clearInterval(interval);
      if (visionRef.current) {
        visionRef.current.dispose();
        visionRef.current = null;
      }
    };
  }, [phase, sessionCompleted, cameraVerified, recordViolation]);

  // 15-second Server Heartbeat Loop
  useEffect(() => {
    if (phase !== 'active' || sessionCompleted || !session?.id) return;
    const sid = session.id;
    const hb = window.setInterval(async () => {
      try {
        const res = await sendProctoringHeartbeat(sid, {
          connection_quality: !onlineStatus ? 'offline' : (latencyMs ?? 40) > 400 ? 'degraded' : 'good',
          camera_active: cameraVerified,
          mic_active: microphoneVerified,
          ai_engine_mode: visionRef.current?.getEngineMode() || 'canvas_guard',
        });
        setSession(res.session);
        if (res.locked) {
          stopMediaStreams();
          setPhase('locked');
        }
      } catch {
        // Resilient background heartbeat
      }
    }, 15000);
    return () => window.clearInterval(hb);
  }, [phase, sessionCompleted, session?.id, onlineStatus, latencyMs, cameraVerified, microphoneVerified, stopMediaStreams]);

  // Browser Lockdown Listeners
  useEffect(() => {
    if (phase !== 'active' || sessionCompleted) return;

    const onVisibility = () => {
      if (document.hidden) {
        recordViolation('tab_switch', 'Candidate switched browser tabs or minimized the window.', true);
      }
    };

    const onBlur = () => {
      recordViolation('window_blur', 'Assessment window lost focus to another window or overlay.');
    };

    const onFullscreenChange = () => {
      const isFs = Boolean(document.fullscreenElement);
      setFullscreenActive(isFs);
      if (!isFs) {
        recordViolation('fullscreen_exit', 'Candidate exited required fullscreen exam lock.');
      }
    };

    const onCopy = (e: ClipboardEvent) => {
      e.preventDefault();
      recordViolation('copy_attempt', 'Unauthorized clipboard copy attempt blocked.');
    };

    const onCut = (e: ClipboardEvent) => {
      e.preventDefault();
      recordViolation('cut_attempt', 'Unauthorized clipboard cut attempt blocked.');
    };

    const onPaste = (e: ClipboardEvent) => {
      e.preventDefault();
      recordViolation('paste_attempt', 'External clipboard paste blocked inside assessment.');
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      recordViolation('context_menu', 'Right-click context menu blocked.');
    };

    const onSelectStart = (e: Event) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || '';
      if (allowEditorInput && (tag === 'TEXTAREA' || tag === 'INPUT')) {
        return;
      }
      e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const targetTag = (e.target as HTMLElement | null)?.tagName || '';
      const isEditable = allowEditorInput && (targetTag === 'TEXTAREA' || targetTag === 'INPUT');

      const isClipboardShortcut =
        (e.ctrlKey || e.metaKey) && ['c', 'v', 'x'].includes(key);
      const isSelectAllBlocked = (e.ctrlKey || e.metaKey) && key === 'a' && !isEditable;
      const isInspect =
        e.key === 'F12' ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        ((e.ctrlKey || e.metaKey) && key === 'u');

      if (isClipboardShortcut) {
        e.preventDefault();
        recordViolation(
          key === 'v' ? 'paste_attempt' : 'copy_attempt',
          `Clipboard shortcut (Ctrl/Cmd+${key.toUpperCase()}) blocked.`,
        );
      } else if (isSelectAllBlocked) {
        e.preventDefault();
        recordViolation('copy_attempt', 'Select-All on protected exam content blocked.');
      } else if (isInspect) {
        e.preventDefault();
        recordViolation('devtools_attempt', `Developer tools shortcut (${e.key}) blocked.`);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCut);
    document.addEventListener('paste', onPaste);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('selectstart', onSelectStart);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('cut', onCut);
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('selectstart', onSelectStart);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [phase, sessionCompleted, allowEditorInput, recordViolation]);

  const finishProctoring = useCallback(async () => {
    const current = sessionRef.current;
    setSessionCompleted(true);
    stopMediaStreams();
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    }
    if (current && !current.locked) {
      try {
        const done = await completeProctoringSession(current.id);
        setSession(done);
      } catch {
        // Non-blocking sync
      }
    }
  }, [stopMediaStreams]);

  const markExternallyLocked = useCallback(
    (reason?: string) => {
      stopMediaStreams();
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => undefined);
      }
      if (reason) setLastWarning(reason);
      setPhase('locked');
    },
    [stopMediaStreams],
  );

  const reportCustomViolation = useCallback(
    async (eventType: string, details: string) => {
      await recordViolation(eventType, details, true);
    },
    [recordViolation],
  );

  const handleSubmitLockedAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || appealReason.trim().length < 10) {
      setError('Please provide at least 10 characters describing what happened.');
      return;
    }
    setSubmittingAppeal(true);
    setError(null);
    try {
      const updated = await submitProctoringAppeal(session.id, appealReason.trim());
      setSession(updated);
      setAppealNotice('Appeal submitted to Administration for review.');
      setAppealReason('');
    } catch (err) {
      setError(extractApiError(err, 'Unable to submit integrity appeal.'));
    } finally {
      setSubmittingAppeal(false);
    }
  };

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  if (phase === 'consent') {
    const steps: Array<{ id: SetupStep; label: string }> = [
      { id: 1, label: '1. Policy' },
      { id: 2, label: '2. Compatibility' },
      { id: 3, label: '3. Identity' },
      { id: 4, label: '4. AI Demo' },
      { id: 5, label: '5. Readiness' },
    ];

    const readyToProceed =
      policyAccepted &&
      privacyConsentAccepted &&
      (!requireMediaCheck || (cameraVerified && Boolean(identityResult?.identity_verified)));

    return (
      <div ref={containerRef} className="max-w-4xl mx-auto">
        <div className="surface-card rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="proctor-shell__header-kicker flex items-center gap-2 text-xs font-semibold mb-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>AI Examination Security &amp; Pre-Assessment Verification</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-balance">{assessmentTitle}</h2>
              {subtitle && <p className="ui-text-muted text-sm mt-1">{subtitle}</p>}
            </div>
            {onCancel && (
              <button
                type="button"
                onClick={() => {
                  stopMediaStreams();
                  onCancel();
                }}
                className="ui-btn-outline px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Back
              </button>
            )}
          </div>

          {/* 5-Stage Stepper */}
          <nav aria-label="Proctoring verification steps" className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {steps.map((st) => {
              const isCurrent = setupStep === st.id;
              const isDone =
                (st.id === 1 && policyAccepted && privacyConsentAccepted) ||
                (st.id === 2 && cameraVerified) ||
                (st.id === 3 && Boolean(identityResult?.identity_verified)) ||
                (st.id === 4 && demoEventsTested.length >= 2) ||
                (st.id === 5 && readyToProceed);
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    if (st.id === 1 || (policyAccepted && privacyConsentAccepted)) {
                      setSetupStep(st.id);
                    }
                  }}
                  className={`proctor-shell__step-tab px-3 py-2 rounded-lg text-xs font-semibold text-left cursor-pointer flex items-center justify-between gap-1 ${
                    isCurrent ? 'proctor-shell__step-tab--active' : ''
                  }`}
                >
                  <span className="truncate">{st.label}</span>
                  {isDone && <CheckCircle2 className="w-3.5 h-3.5 ui-text-cyan shrink-0" />}
                </button>
              );
            })}
          </nav>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl text-xs border border-red-800 bg-red-950/50 text-red-200 flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: Assessment Instructions & Privacy Notice */}
          {setupStep === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="surface-subtle rounded-xl p-4 flex items-start gap-3">
                  <Camera className="proctor-shell__icon-cyan w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold">Mandatory Live Camera &amp; Mic</div>
                    <p className="ui-text-muted text-xs mt-0.5">
                      Continuous face visibility, single-person verification, and audio environment readiness are enforced.
                    </p>
                  </div>
                </div>
                <div className="surface-subtle rounded-xl p-4 flex items-start gap-3">
                  <ClipboardX className="proctor-shell__icon-primary w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold">Zero Copy-Paste &amp; Lockdown</div>
                    <p className="ui-text-muted text-xs mt-0.5">
                      Tab switches, copy/paste, text selection, right-click, and developer tools are blocked and logged.
                    </p>
                  </div>
                </div>
                <div className="surface-subtle rounded-xl p-4 flex items-start gap-3">
                  <Maximize2 className="proctor-shell__icon-primary w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold">Fullscreen &amp; Focus Guard</div>
                    <p className="ui-text-muted text-xs mt-0.5">
                      Assessment runs inside a dedicated monitored viewport with progressive escalation warnings.
                    </p>
                  </div>
                </div>
                <div className="surface-subtle rounded-xl p-4 flex items-start gap-3">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <div>
                    <div className="text-xs font-semibold">Privacy Law Compliance</div>
                    <p className="ui-text-muted text-xs mt-0.5">
                      No raw continuous audio/video recordings are stored; only flagged event snapshots with automatic retention expiry.
                    </p>
                  </div>
                </div>
              </div>

              <div className="proctor-shell__legal-box rounded-xl p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Scale className="w-4 h-4 proctor-shell__icon-primary shrink-0" />
                  <span>AI Monitoring Policy &amp; DPDP / GDPR / FERPA Consent</span>
                </div>
                <label className="flex items-start gap-2.5 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={privacyConsentAccepted}
                    onChange={(e) => setPrivacyConsentAccepted(e.target.checked)}
                    className="mt-0.5 accent-blue-600"
                  />
                  <span className="ui-text-secondary">
                    I consent to browser-based AI camera &amp; microphone telemetry and identity verification under institutional privacy rules.
                  </span>
                </label>
                <label className="flex items-start gap-2.5 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={policyAccepted}
                    onChange={(e) => setPolicyAccepted(e.target.checked)}
                    className="mt-0.5 accent-blue-600"
                  />
                  <span className="ui-text-secondary">
                    I accept the CognifyPath Academic Integrity Rules and prohibited behavior guidelines.
                  </span>
                </label>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingPolicy || !policyAccepted || !privacyConsentAccepted}
                  onClick={handleAcceptInitialPolicy}
                  className="gradient-accent-btn px-5 py-2.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingPolicy ? 'Saving Consent...' : 'Accept Policy & Proceed to Compatibility Check'}
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: System Compatibility Check */}
          {setupStep === 2 && (
            <div className="space-y-4">
              <div className="proctor-shell__env-box rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-sm font-bold flex items-center gap-2">
                      <Camera className="w-4 h-4 ui-text-cyan" />
                      <span>Hardware, Camera, Microphone &amp; Network Check</span>
                    </div>
                    <p className="text-xs ui-text-muted">{mediaStatusMsg}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCheckCameraAndMic}
                    className={`proctor-shell__cam-btn px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                      cameraVerified ? 'proctor-shell__cam-btn--verified' : ''
                    }`}
                  >
                    {cameraVerified ? 'Re-Verify Camera & Mic' : 'Grant Camera & Mic Access'}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                  <div className="md:col-span-5">
                    {cameraVerified ? (
                      <video
                        ref={videoPreviewRef}
                        autoPlay
                        muted
                        playsInline
                        className="proctor-shell__video w-full h-40 rounded-xl object-cover bg-black"
                      />
                    ) : (
                      <div className="proctor-shell__video-placeholder w-full h-40 rounded-xl flex flex-col items-center justify-center text-center p-4 text-xs ui-text-muted">
                        <Camera className="w-6 h-6 mb-2 opacity-60" />
                        <span>Click &ldquo;Grant Camera &amp; Mic Access&rdquo; to preview live feed</span>
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-7 grid grid-cols-2 gap-3 text-xs">
                    <div className="surface-subtle rounded-xl p-3 space-y-1">
                      <div className="ui-text-muted">Camera Status</div>
                      <div className={`font-semibold ${cameraVerified ? 'ui-text-cyan' : 'text-red-400'}`}>
                        {cameraVerified ? 'Verified Active' : 'Pending / Required'}
                      </div>
                    </div>
                    <div className="surface-subtle rounded-xl p-3 space-y-1">
                      <div className="ui-text-muted">Microphone Status</div>
                      <div className={`font-semibold ${microphoneVerified ? 'ui-text-cyan' : 'text-amber-400'}`}>
                        {microphoneVerified ? `Active (${micLevel}%)` : 'Optional / Muted'}
                      </div>
                    </div>
                    <div className="surface-subtle rounded-xl p-3 space-y-1">
                      <div className="ui-text-muted">Internet Latency</div>
                      <div className="font-mono-tabular font-semibold">
                        {latencyMs !== null ? `${latencyMs} ms · Stable` : 'Checking...'}
                      </div>
                    </div>
                    <div className="surface-subtle rounded-xl p-3 space-y-1">
                      <div className="ui-text-muted">Browser Compatibility</div>
                      <div className={`font-semibold ${browserSupported ? 'ui-text-cyan' : 'text-red-400'}`}>
                        {browserSupported ? 'Supported' : 'Restricted'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSetupStep(1)}
                  className="ui-btn-outline px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={requireMediaCheck && !cameraVerified}
                  onClick={() => setSetupStep(3)}
                  className="gradient-accent-btn px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Continue to Identity Verification
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: OpenCV Identity Verification */}
          {setupStep === 3 && (
            <div className="space-y-4">
              <div className="proctor-shell__env-box rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                <div className="md:col-span-5">
                  <video
                    ref={videoPreviewRef}
                    autoPlay
                    muted
                    playsInline
                    className="proctor-shell__video w-full h-44 rounded-xl object-cover bg-black"
                  />
                </div>
                <div className="md:col-span-7 space-y-3">
                  <div className="text-sm font-bold flex items-center gap-2">
                    <UserCheck className="w-4 h-4 ui-text-accent" />
                    <span>Live Selfie Identity Verification (OpenCV)</span>
                  </div>
                  <p className="text-xs ui-text-secondary">
                    Center your face cleanly inside the camera frame with balanced front lighting, then capture a verification frame.
                  </p>

                  {identityResult && (
                    <div className="surface-subtle rounded-xl p-3.5 text-xs space-y-1">
                      <div className="flex items-center justify-between font-semibold">
                        <span>{identityResult.identity_verified ? 'Identity Verified' : 'Verification Retry Needed'}</span>
                        <span className="font-mono-tabular ui-text-cyan">
                          Confidence {identityResult.confidence_score}%
                        </span>
                      </div>
                      <div className="ui-text-muted">
                        Faces detected: {identityResult.face_count} · Lighting: {identityResult.lighting_ok ? 'Good' : 'Low'}
                      </div>
                      <div className="ui-text-secondary">{identityResult.notes}</div>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={verifyingIdentity || !cameraVerified}
                    onClick={handleVerifyIdentity}
                    className="ui-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>
                      {verifyingIdentity
                        ? 'Analyzing Camera Frame...'
                        : identityResult?.identity_verified
                          ? 'Re-Run Identity Verification'
                          : 'Verify My Identity Now'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSetupStep(2)}
                  className="ui-btn-outline px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={requireMediaCheck && !identityResult?.identity_verified}
                  onClick={() => setSetupStep(4)}
                  className="gradient-accent-btn px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Continue to Interactive AI Demo
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: Interactive AI Monitoring Demo */}
          {setupStep === 4 && (
            <div className="space-y-4">
              <div className="proctor-shell__env-box rounded-xl p-5 space-y-4">
                <div>
                  <div className="text-sm font-bold flex items-center gap-2">
                    <Activity className="w-4 h-4 ui-text-cyan" />
                    <span>Interactive AI Monitoring Demo</span>
                  </div>
                  <p className="text-xs ui-text-muted mt-1">
                    Preview at least 2 real-time alert triggers below so you understand how proctoring warnings appear before starting your graded session.
                  </p>
                </div>

                {demoPreviewBanner && (
                  <div
                    role="status"
                    className="rounded-xl px-4 py-3 text-xs border border-amber-700 bg-amber-950/50 text-amber-200 flex items-center gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{demoPreviewBanner}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {DEMO_SCENARIOS.map((sc) => {
                    const tested = demoEventsTested.includes(sc.key);
                    return (
                      <button
                        key={sc.key}
                        type="button"
                        onClick={() => handleTriggerDemoScenario(sc.key, sc.alert)}
                        className={`proctor-shell__demo-btn p-3 rounded-xl text-left text-xs cursor-pointer space-y-1 ${
                          tested ? 'proctor-shell__demo-btn--tested' : ''
                        }`}
                      >
                        <div className="font-semibold flex items-center justify-between gap-2">
                          <span>{sc.label}</span>
                          {tested && <CheckCircle2 className="w-3.5 h-3.5 ui-text-cyan shrink-0" />}
                        </div>
                        <div className="text-[11px] ui-text-muted">Click to simulate alert</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSetupStep(3)}
                  className="ui-btn-outline px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={demoEventsTested.length < 2}
                  onClick={() => setSetupStep(5)}
                  className="gradient-accent-btn px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  View System Readiness Report ({demoEventsTested.length}/2 Tested)
                </button>
              </div>
            </div>
          )}

          {/* STEP 5: Final Readiness Report & Enter */}
          {setupStep === 5 && (
            <div className="space-y-4">
              <div className="surface-subtle rounded-xl p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 ui-text-cyan shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-display text-base font-bold">
                      {readyToProceed
                        ? 'AI Proctoring Verification Successful. You are eligible to proceed to the assessment.'
                        : 'Verification Incomplete — Resolve Pending Requirements'}
                    </h3>
                    <p className="text-xs ui-text-muted mt-1">
                      All telemetry checks below are recorded cleanly for this assessment attempt.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="surface-card rounded-lg p-3">
                    <div className="ui-text-muted">Camera</div>
                    <div className="font-semibold ui-text-cyan mt-0.5">
                      {cameraVerified ? 'Verified' : 'Denied'}
                    </div>
                  </div>
                  <div className="surface-card rounded-lg p-3">
                    <div className="ui-text-muted">Identity</div>
                    <div className="font-semibold ui-text-cyan mt-0.5">
                      {identityResult?.identity_verified
                        ? `Verified (${identityResult.confidence_score}%)`
                        : 'Pending'}
                    </div>
                  </div>
                  <div className="surface-card rounded-lg p-3">
                    <div className="ui-text-muted">AI Demo</div>
                    <div className="font-semibold ui-text-cyan mt-0.5">
                      {demoEventsTested.length} scenarios checked
                    </div>
                  </div>
                  <div className="surface-card rounded-lg p-3">
                    <div className="ui-text-muted">Network</div>
                    <div className="font-semibold mt-0.5 font-mono-tabular">
                      {latencyMs ? `${latencyMs} ms` : 'Online'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSetupStep(4)}
                  className="ui-btn-outline px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={starting || !readyToProceed}
                  onClick={handleBeginMonitoredSession}
                  className="gradient-accent-btn px-6 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{starting ? 'Starting Proctored Lock...' : 'Start Proctored Assessment'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (phase === 'locked' && session) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className="surface-card rounded-2xl p-7 space-y-5">
          <div className="flex items-start gap-3 text-red-400">
            <ShieldAlert className="w-7 h-7 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-xl font-bold">
                Assessment Terminated by Proctoring Policy
              </h2>
              <p className="ui-text-secondary text-sm mt-1">
                Session integrity threshold exceeded ({session.violation_count}/{session.max_violations} violations) and has been escalated for administrative review.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="surface-subtle rounded-xl p-3.5">
              <div className="ui-text-muted text-[11px]">Violations Logged</div>
              <div className="font-mono-tabular text-lg font-bold text-red-400">
                {session.violation_count} / {session.max_violations}
              </div>
            </div>
            <div className="surface-subtle rounded-xl p-3.5">
              <div className="ui-text-muted text-[11px]">Integrity Score</div>
              <div className="font-mono-tabular text-lg font-bold">{session.integrity_score}%</div>
            </div>
            <div className="surface-subtle rounded-xl p-3.5 col-span-2 sm:col-span-1">
              <div className="ui-text-muted text-[11px]">Risk Classification</div>
              <div className="text-xs font-semibold text-red-400 mt-1">
                {session.risk_classification || 'High Risk'}
              </div>
            </div>
          </div>

          {eventLog.length > 0 && (
            <div className="space-y-2">
              <div className="ui-text-muted text-xs font-semibold">Recorded Violation Timeline</div>
              <div className="proctor-shell__timeline divide-y rounded-xl px-3">
                {eventLog.map((ev) => (
                  <div key={ev.id} className="py-2 flex items-center justify-between text-xs">
                    <span>{ev.label}</span>
                    <span className="ui-text-muted font-mono-tabular">{ev.timestamp}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {appealNotice && (
            <div className="p-3 rounded-xl text-xs border border-emerald-800 bg-emerald-950/40 text-emerald-200">
              {appealNotice}
            </div>
          )}

          {!session.appeal && (
            <form onSubmit={handleSubmitLockedAppeal} className="surface-subtle rounded-xl p-4 space-y-3">
              <div className="text-xs font-semibold">Submit an Integrity Appeal</div>
              <textarea
                rows={2}
                value={appealReason}
                onChange={(e) => setAppealReason(e.target.value)}
                placeholder="Explain any genuine camera/power/browser issue for instructor review..."
                className="ui-field w-full p-2.5 text-xs rounded-lg outline-none"
              />
              <button
                type="submit"
                disabled={submittingAppeal}
                className="ui-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submittingAppeal ? 'Submitting Appeal...' : 'Submit Appeal'}</span>
              </button>
            </form>
          )}

          <div className="flex justify-end">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="ui-btn-outline px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Return to Overview
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!session) return null;

  const statusTier = classifyProctoringStatus(
    session.violation_count,
    session.max_violations,
    session.locked,
  );
  const secMeta = getSecurityIndicatorMeta(
    session.integrity_score,
    session.violation_count,
    session.max_violations,
    session.locked,
  );

  return (
    <div
      ref={containerRef}
      className={`proctor-shell__container proctor-locked ${
        fullscreenActive ? 'p-4 sm:p-6 space-y-4 overflow-y-auto' : 'space-y-4 overflow-y-auto'
      }`}
    >
      {lastWarning && (
        <div
          role="alert"
          className={`rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs border ${
            warningSeverity === 'admin_review' || warningSeverity === 'terminated'
              ? 'border-red-700 bg-red-950/60 text-red-200'
              : 'border-amber-700 bg-amber-950/50 text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{lastWarning}</span>
          </div>
          <button
            type="button"
            onClick={() => setLastWarning(null)}
            className="text-[11px] font-semibold underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Main Proctored Assessment Content */}
        <div className="xl:col-span-9 min-w-0">
          {children({
            proctoringSessionId: session.id,
            session,
            locked: session.locked,
            cameraVerified,
            microphoneVerified,
            finishProctoring,
            markExternallyLocked,
            reportCustomViolation,
          })}
        </div>

        {/* Dedicated Side AI Proctoring Monitor Panel */}
        <aside className="xl:col-span-3 surface-card rounded-2xl p-4 space-y-4 sticky top-16">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Eye className="w-4 h-4 ui-text-cyan" />
              <span>AI Live Monitor</span>
            </div>
            <span
              className={`proctor-shell__security-badge proctor-shell__security-badge--${secMeta.tier}`}
            >
              {secMeta.riskLabel}
            </span>
          </div>

          {cameraVerified ? (
            <div className="relative rounded-xl overflow-hidden bg-black border border-[var(--border-hairline)]">
              <video
                ref={videoPreviewRef}
                autoPlay
                muted
                playsInline
                className="w-full h-36 object-cover"
              />
              <div className="px-2.5 py-1.5 text-[11px] font-mono-tabular flex items-center justify-between bg-[#0b0c10] text-slate-200 border-t border-[var(--border-hairline)]">
                <span className="truncate">
                  {visionSample?.summaryLabel || 'Face Monitoring Active'}
                </span>
                <span className="ui-text-cyan shrink-0">
                  {visionSample?.engineMode === 'mediapipe_cv' ? 'MediaPipe' : 'CV Guard'}
                </span>
              </div>
            </div>
          ) : (
            <div className="surface-subtle rounded-xl p-3 text-xs ui-text-muted text-center">
              Browser Guard Active (No Video Stream)
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 text-xs font-mono-tabular">
            <div className="surface-subtle rounded-xl p-2.5">
              <div className="text-[10px] ui-text-muted flex items-center gap-1">
                <Clock className="w-3 h-3" /> Timer
              </div>
              <div className="font-bold text-sm mt-0.5">{formatTimer(remainingSeconds)}</div>
            </div>
            <div className="surface-subtle rounded-xl p-2.5">
              <div className="text-[10px] ui-text-muted">Integrity</div>
              <div className="font-bold text-sm mt-0.5">{session.integrity_score}%</div>
            </div>
            <div className="surface-subtle rounded-xl p-2.5">
              <div className="text-[10px] ui-text-muted">Warnings</div>
              <div
                className={`font-bold text-sm mt-0.5 ${
                  statusTier === 'critical'
                    ? 'text-red-400'
                    : statusTier === 'warning'
                      ? 'text-amber-400'
                      : 'ui-text-cyan'
                }`}
              >
                {session.violation_count}/{session.max_violations}
              </div>
            </div>
            <div className="surface-subtle rounded-xl p-2.5">
              <div className="text-[10px] ui-text-muted flex items-center gap-1">
                <Wifi className="w-3 h-3" /> Link
              </div>
              <div className="font-bold text-xs mt-1 ui-text-cyan">
                {onlineStatus ? (latencyMs ? `${latencyMs}ms` : 'Online') : 'Offline'}
              </div>
            </div>
          </div>

          <div className="space-y-1.5 text-[11px] ui-text-secondary">
            <div className="flex items-center justify-between">
              <span>Face Visibility</span>
              <span className={visionSample?.faceCount === 1 || !cameraVerified ? 'ui-text-cyan' : 'text-amber-400'}>
                {!cameraVerified
                  ? 'N/A'
                  : visionSample?.faceCount === 1
                    ? 'Verified'
                    : visionSample?.faceCount
                      ? `${visionSample.faceCount} Faces`
                      : 'Checking'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Identity Match</span>
              <span className="ui-text-cyan">
                {identityResult?.identity_verified ? `Verified (${identityResult.confidence_score}%)` : 'Session Locked'}
              </span>
            </div>
            {microphoneVerified && (
              <div className="flex items-center justify-between gap-2">
                <span>Mic Signal</span>
                <div className="proctor-shell__mic-meter">
                  <div
                    className="proctor-shell__mic-fill"
                    style={{ width: `${Math.max(10, micLevel)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {!fullscreenActive && (
            <button
              type="button"
              onClick={enterFullscreenSafe}
              className="proctor-shell__fs-btn w-full py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer"
            >
              Restore Fullscreen Lock
            </button>
          )}

          {eventLog.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[var(--border-hairline)]">
              <div className="text-[11px] font-semibold ui-text-muted">Security Log</div>
              <div className="space-y-1 max-h-28 overflow-y-auto text-[11px]">
                {eventLog.slice(0, 4).map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between gap-2">
                    <span className="truncate ui-text-secondary">{ev.label}</span>
                    <span className="font-mono-tabular ui-text-muted shrink-0">{ev.timestamp}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {onCancel && (
            <button
              type="button"
              onClick={async () => {
                await finishProctoring();
                onCancel();
              }}
              className="ui-btn-outline w-full py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer"
            >
              End &amp; Exit Assessment
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}
