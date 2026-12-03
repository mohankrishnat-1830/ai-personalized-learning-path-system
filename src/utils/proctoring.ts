export const EVENT_PENALTIES: Record<string, number> = {
  tab_switch: 18,
  window_blur: 14,
  fullscreen_exit: 15,
  copy_attempt: 12,
  paste_attempt: 14,
  cut_attempt: 12,
  context_menu: 8,
  shortcut_blocked: 14,
  devtools_attempt: 18,
  face_not_detected: 12,
  multiple_faces_detected: 24,
  looking_away: 10,
  head_movement: 8,
  left_frame: 14,
  phone_detected: 25,
  voice_noise_spike: 8,
  coding_paste_burst: 16,
  camera_unavailable: 10,
  mic_unavailable: 6,
  camera_mic_lost: 14,
};

export function calculateIntegrityScore(
  currentScore: number,
  eventType: string,
  countsAsViolation = true,
): number {
  const bounded = Math.max(0, Math.min(100, currentScore));
  if (!countsAsViolation) return bounded;
  const penalty = EVENT_PENALTIES[eventType] ?? 14;
  return Math.max(0, bounded - penalty);
}

export function classifyProctoringStatus(
  violationCount: number,
  maxViolations: number,
  locked: boolean,
): 'clean' | 'warning' | 'critical' | 'terminated' {
  if (locked || violationCount >= maxViolations) {
    return 'terminated';
  }
  if (violationCount === 0) {
    return 'clean';
  }
  if (violationCount >= Math.max(1, maxViolations - 1)) {
    return 'critical';
  }
  return 'warning';
}

export interface SecurityIndicatorMeta {
  tier: 'green' | 'yellow' | 'red';
  label: string;
  riskLabel: 'Normal' | 'Suspicious' | 'High Risk';
}

export function getSecurityIndicatorMeta(
  integrityScore: number,
  violationCount: number,
  maxViolations: number,
  locked: boolean,
): SecurityIndicatorMeta {
  if (locked || violationCount >= maxViolations || integrityScore < 60) {
    return { tier: 'red', label: 'High Risk Alert', riskLabel: 'High Risk' };
  }
  if (violationCount > 0 || integrityScore < 85) {
    return { tier: 'yellow', label: 'Suspicious Activity', riskLabel: 'Suspicious' };
  }
  return { tier: 'green', label: 'Nominal Integrity', riskLabel: 'Normal' };
}

const VIOLATION_LABELS: Record<string, string> = {
  tab_switch: 'Tab Switch / Window Left',
  window_blur: 'Window Focus Lost',
  fullscreen_exit: 'Fullscreen Mode Exited',
  copy_attempt: 'Copy / Selection Blocked',
  paste_attempt: 'External Paste Blocked',
  cut_attempt: 'Clipboard Cut Blocked',
  context_menu: 'Context Menu Blocked',
  shortcut_blocked: 'Restricted Shortcut Blocked',
  devtools_attempt: 'Developer Tools Attempt',
  face_not_detected: 'Face Not Detected',
  multiple_faces_detected: 'Multiple Faces Detected',
  looking_away: 'Looking Away Detected',
  head_movement: 'Unusual Head Movement',
  left_frame: 'Candidate Left Frame',
  phone_detected: 'Mobile Device Detected',
  voice_noise_spike: 'Background Audio Anomaly',
  coding_paste_burst: 'Large External Code Paste Flagged',
  camera_unavailable: 'Camera Feed Unavailable',
  mic_unavailable: 'Microphone Feed Unavailable',
  camera_mic_lost: 'Camera/Microphone Interrupted',
};

export function formatViolationLabel(eventType: string): string {
  return VIOLATION_LABELS[eventType] ?? eventType.replace(/_/g, ' ');
}

export function computeRemainingSeconds(
  startedAtMs: number,
  durationSeconds: number,
  nowMs: number,
): number {
  if (durationSeconds <= 0) return 0;
  const elapsed = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  return Math.max(0, durationSeconds - elapsed);
}

/**
 * Detects suspicious bulk code injection in Coding Labs while allowing minor edits
 * or normal typing bursts.
 */
export function detectCodingPasteBurst(
  previousText: string,
  nextText: string,
  thresholdChars = 110,
): { suspicious: boolean; addedChars: number; lineDelta: number } {
  const addedChars = Math.max(0, nextText.length - previousText.length);
  const prevLines = previousText.split('\n').length;
  const nextLines = nextText.split('\n').length;
  const lineDelta = Math.max(0, nextLines - prevLines);
  const suspicious = addedChars >= thresholdChars || (addedChars >= 65 && lineDelta >= 3);
  return { suspicious, addedChars, lineDelta };
}
