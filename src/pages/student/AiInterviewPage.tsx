import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  Award,
  Bot,
  CheckCircle2,
  GraduationCap,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  TrendingUp,
  User as UserIcon,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  fetchInterviewSessions,
  fetchPendingCourseInterviewTrigger,
  startInterviewSession,
  submitInterviewAnswer,
  synthesizeInterviewTts,
} from '../../api/practiceApi';
import { extractApiError } from '../../api/client';
import type { InterviewSession } from '../../types/platform';
import { formatShortDate } from '../../utils/validation';
import {
  AssessmentProctorShell,
  type ProctorRuntimeContext,
} from '../../components/AssessmentProctorShell';
import './AiInterviewPage.css';

const CATEGORIES = ['Technical', 'System Design', 'Behavioural', 'HR'];
const DIFFICULTIES = ['Beginner', 'Intermediate', 'Advanced'];

const VOICE_PROFILES = [
  { id: 'Kore', label: 'Kore · Calm & Analytical' },
  { id: 'Aoede', label: 'Aoede · Warm & Encouraging' },
  { id: 'Puck', label: 'Puck · Crisp Technical' },
  { id: 'Charon', label: 'Charon · Deep Authoritative' },
];

type AgentOrbState = 'ready' | 'speaking' | 'listening' | 'analyzing';

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function FinalInterviewReportCard({
  session,
}: {
  session: InterviewSession;
}) {
  const report = session.final_report;
  if (!report) return null;

  const pillarData = [
    { pillar: 'Communication', score: report.pillars.communication },
    { pillar: 'Technical', score: report.pillars.technical_knowledge },
    { pillar: 'Confidence', score: report.pillars.confidence },
    { pillar: 'Relevance', score: report.pillars.relevance },
  ];

  return (
    <section className="surface-card rounded-2xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="ai-report-grade font-display">{report.overall_grade}</div>
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold ui-text-cyan">
              <Award className="w-4 h-4" />
              <span>AI Interview Evaluation Report</span>
            </div>
            <h2 className="font-display text-xl font-bold mt-0.5">
              {session.category} · {session.role_focus}
            </h2>
            <p className="text-xs font-mono-tabular ui-text-muted">
              Composite Score: {report.composite_score}% · {session.responses.length}/
              {session.questions.length} rounds completed
            </p>
          </div>
        </div>
        <div className="surface-subtle rounded-xl px-4 py-2.5 text-xs max-w-md">
          <div className="font-semibold ui-text-cyan">ML Readiness Impact</div>
          <p className="mt-0.5 ui-text-secondary leading-relaxed">{report.ml_readiness_impact}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 surface-subtle rounded-xl p-4">
          <div className="text-xs font-semibold mb-3 ui-text-secondary">
            4-Pillar Performance Breakdown
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pillarData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                <XAxis dataKey="pillar" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111827',
                    borderColor: '#1f2937',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="score" name="Score %" fill="#22d3ee" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-4">
          <div className="surface-subtle rounded-xl p-4 space-y-2">
            <div className="text-xs font-semibold text-emerald-400">Demonstrated Strengths</div>
            {report.strengths.length > 0 ? (
              <ul className="space-y-1.5 text-xs ui-text-secondary list-disc pl-4">
                {report.strengths.map((item, idx) => (
                  <li key={`${item}-${idx}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs ui-text-muted">Complete additional rounds to surface key strengths.</p>
            )}
          </div>

          <div className="surface-subtle rounded-xl p-4 space-y-2">
            <div className="text-xs font-semibold text-amber-400">Priority Improvement Gaps</div>
            {report.priority_gaps.length > 0 ? (
              <ul className="space-y-1.5 text-xs ui-text-secondary list-disc pl-4">
                {report.priority_gaps.map((gap, idx) => (
                  <li key={`${gap}-${idx}`}>{gap}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-emerald-300">No major conceptual gaps detected in this session.</p>
            )}
          </div>
        </div>
      </div>

      {report.recommendations && report.recommendations.length > 0 && (
        <div className="space-y-2.5">
          <div className="text-xs font-semibold ui-text-cyan">
            Recommended Next Actions
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {report.recommendations.map((rec, idx) => (
              <Link
                key={`${rec.title}-${idx}`}
                to={rec.action_path || '/student/learning-path'}
                className="surface-subtle rounded-xl p-4 flex flex-col justify-between gap-2 hover:opacity-90 transition-opacity"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide ui-text-accent">
                      {rec.priority} Priority
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5 ui-text-cyan shrink-0" />
                  </div>
                  <div className="text-xs font-semibold">{rec.title}</div>
                  <p className="text-[11px] ui-text-muted leading-relaxed">{rec.reason}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

interface ActiveProctoredInterviewProps {
  proctorCtx: ProctorRuntimeContext;
  category: string;
  difficulty: string;
  roleFocus: string;
  voiceProfile: string;
  speechRate: number;
  selectedBrowserVoiceUri: string;
  courseId?: string;
  onSessionSynced: (session: InterviewSession) => void;
  onExit: () => void;
}

function ActiveProctoredInterview({
  proctorCtx,
  category,
  difficulty,
  roleFocus,
  voiceProfile: initialVoiceProfile,
  speechRate: initialSpeechRate,
  selectedBrowserVoiceUri,
  courseId,
  onSessionSynced,
  onExit,
}: ActiveProctoredInterviewProps) {
  const [session, setSession] = useState<InterviewSession | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [answerText, setAnswerText] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceProfile, setVoiceProfile] = useState(initialVoiceProfile);
  const [speechRate, setSpeechRate] = useState(initialSpeechRate);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const initializedRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const spokenTurnIdsRef = useRef<Set<string>>(new Set());

  const stopSpeechPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakText = useCallback(
    async (text: string) => {
      if (!text.trim()) return;
      stopSpeechPlayback();
      setIsSpeaking(true);

      try {
        const ttsRes = await synthesizeInterviewTts({
          text,
          voice_name: voiceProfile,
        });
        if (ttsRes.ok && ttsRes.audio_b64) {
          const mime = ttsRes.mime_type || 'audio/wav';
          const audio = new Audio(`data:${mime};base64,${ttsRes.audio_b64}`);
          audio.playbackRate = speechRate;
          audioRef.current = audio;
          audio.onended = () => {
            if (audioRef.current === audio) audioRef.current = null;
            setIsSpeaking(false);
          };
          audio.onerror = () => {
            if (audioRef.current === audio) audioRef.current = null;
            setIsSpeaking(false);
          };
          await audio.play();
          return;
        }
      } catch {
        // Gracefully fall back to browser Web Speech synthesis below
      }

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = speechRate;
        const voices = window.speechSynthesis.getVoices();
        const chosen =
          voices.find((v) => v.voiceURI === selectedBrowserVoiceUri) ||
          voices.find((v) => v.lang.startsWith('en') && v.localService) ||
          voices.find((v) => v.lang.startsWith('en'));
        if (chosen) utter.voice = chosen;
        utter.onend = () => setIsSpeaking(false);
        utter.onerror = () => setIsSpeaking(false);
        window.speechSynthesis.speak(utter);
      } else {
        setIsSpeaking(false);
      }
    },
    [voiceProfile, speechRate, selectedBrowserVoiceUri, stopSpeechPlayback],
  );

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    (async () => {
      setInitializing(true);
      setError(null);
      try {
        const created = await startInterviewSession({
          category,
          difficulty,
          role_focus: roleFocus.trim() || 'Software Engineer',
          course_id: courseId || undefined,
          voice_profile: voiceProfile,
          question_count: 3,
          proctoring_session_id: proctorCtx.proctoringSessionId,
        });
        setSession(created);
        onSessionSynced(created);
      } catch (err) {
        setError(extractApiError(err, 'Could not initialize AI interviewer.'));
      } finally {
        setInitializing(false);
      }
    })();
  }, [category, difficulty, roleFocus, voiceProfile, courseId, proctorCtx.proctoringSessionId, onSessionSynced]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [session?.conversation?.length]);

  useEffect(() => {
    if (!voiceEnabled || !session?.conversation?.length) return;
    const aiTurns = session.conversation.filter((t) => t.sender === 'ai');
    const unplayed = aiTurns.filter((t) => !spokenTurnIdsRef.current.has(t.id));
    if (unplayed.length === 0) return;

    unplayed.forEach((t) => spokenTurnIdsRef.current.add(t.id));
    const combinedText = unplayed.map((t) => t.text).join(' ');
    speakText(combinedText);
  }, [session?.conversation, voiceEnabled, speakText]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      stopSpeechPlayback();
    };
  }, [stopSpeechPlayback]);

  const toggleDictation = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice dictation is unavailable in this browser; please type your response.');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    stopSpeechPlayback();
    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = 'en-US';
    rec.onresult = (event) => {
      const pieces: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        pieces.push(event.results[i][0].transcript);
      }
      setAnswerText(pieces.join(' ').trim());
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  if (initializing) {
    return (
      <div className="surface-card rounded-2xl p-8 text-center space-y-2">
        <RefreshCw className="w-5 h-5 animate-spin mx-auto ui-text-accent" />
        <div className="text-sm font-semibold">Connecting to Gemini Voice Interviewer...</div>
        <p className="text-xs ui-text-muted">
          Preparing {difficulty} {category} prompts with {voiceProfile} voice for {roleFocus}
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="surface-card rounded-2xl p-6 space-y-4">
        <div className="text-sm text-red-400">{error || 'Unable to load session.'}</div>
        <button
          type="button"
          onClick={onExit}
          className="ui-btn-primary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
        >
          Back to Overview
        </button>
      </div>
    );
  }

  const answeredIds = new Set(session.responses.map((r) => r.question_id));
  const currentQuestion = session.questions.find(
    (q, idx) => !answeredIds.has(q.question_id || String(idx)),
  );
  const currentQid = currentQuestion?.question_id || '';
  const isCompleted = session.status === 'completed';

  const orbState: AgentOrbState = evaluating
    ? 'analyzing'
    : listening
      ? 'listening'
      : isSpeaking
        ? 'speaking'
        : 'ready';

  const orbStatusCopy: Record<AgentOrbState, { title: string; subtitle: string }> = {
    speaking: {
      title: `${voiceProfile} Agent Speaking`,
      subtitle: 'Delivering conversational prompt and feedback aloud',
    },
    listening: {
      title: 'Listening to Candidate',
      subtitle: 'Live microphone speech-to-text capture active',
    },
    analyzing: {
      title: 'Analyzing Response & Trajectory',
      subtitle: 'Evaluating Communication, Technical Depth, Confidence, and Relevance',
    },
    ready: {
      title: `${voiceProfile} Voice Interviewer Ready`,
      subtitle: isCompleted
        ? 'Session concluded · Full evaluation report ready below'
        : 'Speak using Voice Input or type your structured answer below',
    },
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentQid) return;
    const text = answerText.trim();
    if (text.length < 5) {
      setError('Please enter at least 5 characters before sending your response.');
      return;
    }

    setEvaluating(true);
    setError(null);
    stopSpeechPlayback();
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
    }

    try {
      const updated = await submitInterviewAnswer(session.id, {
        question_id: currentQid,
        answer_text: text,
      });
      setSession(updated);
      onSessionSynced(updated);
      setAnswerText('');
      if (updated.status === 'completed') {
        await proctorCtx.finishProctoring();
      }
    } catch (err) {
      const msg = extractApiError(err, 'Failed to evaluate interview response.');
      if (msg.toLowerCase().includes('proctoring') || msg.toLowerCase().includes('locked')) {
        proctorCtx.markExternallyLocked(msg);
        return;
      }
      setError(msg);
    } finally {
      setEvaluating(false);
    }
  };

  const conversation = session.conversation || [];
  const trajectory = session.trajectory_prediction;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 surface-card rounded-2xl flex flex-col overflow-hidden">
          <div className="ai-interview__header px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold">
                AI Interviewer · {session.category} ({session.difficulty || difficulty})
              </div>
              <div className="text-xs font-mono-tabular ui-text-muted">
                Round {Math.min(session.responses.length + (isCompleted ? 0 : 1), session.questions.length)} of{' '}
                {session.questions.length} · Composite Score {session.average_score}%
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Agent Voice Profile"
                value={voiceProfile}
                onChange={(e) => setVoiceProfile(e.target.value)}
                className="ui-field px-2.5 py-1.5 rounded-lg text-xs outline-none"
              >
                {VOICE_PROFILES.map((vp) => (
                  <option key={vp.id} value={vp.id}>
                    {vp.id}
                  </option>
                ))}
              </select>

              <select
                aria-label="Speech Speed"
                value={String(speechRate)}
                onChange={(e) => setSpeechRate(Number(e.target.value))}
                className="ui-field px-2 py-1.5 rounded-lg text-xs outline-none font-mono-tabular"
              >
                <option value="0.9">0.9x</option>
                <option value="1">1.0x</option>
                <option value="1.1">1.1x</option>
                <option value="1.2">1.2x</option>
              </select>

              {isSpeaking && (
                <button
                  type="button"
                  onClick={stopSpeechPlayback}
                  className="ui-btn-outline px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer text-amber-300"
                >
                  <Square className="w-3 h-3" />
                  <span>Stop</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (voiceEnabled) stopSpeechPlayback();
                  setVoiceEnabled((v) => !v);
                }}
                className={`ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  voiceEnabled ? 'ai-interview__voice-btn--active' : 'ui-text-secondary'
                }`}
              >
                {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>{voiceEnabled ? 'Voice On' : 'Voice Muted'}</span>
              </button>
            </div>
          </div>

          <div className="ai-voice-orb-wrap">
            <div className={`ai-voice-orb ai-voice-orb--${orbState}`} aria-hidden="true">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-bold">{orbStatusCopy[orbState].title}</span>
                <div
                  className={`ai-voice-bars ${
                    orbState === 'speaking' || orbState === 'listening' ? 'ai-voice-bars--active' : ''
                  }`}
                  aria-hidden="true"
                >
                  <span />
                  <span />
                  <span />
                  <span />
                </div>
              </div>
              <p className="text-[11px] ui-text-muted truncate">{orbStatusCopy[orbState].subtitle}</p>
            </div>
          </div>

          <div className="p-5 space-y-4 max-h-[440px] overflow-y-auto">
            {conversation.map((turn) => {
              const isAi = turn.sender === 'ai';
              const isGreeting = turn.role_tag === 'greeting';
              const isClosing = turn.role_tag === 'closing';
              const bubbleExtraClass = !isAi
                ? 'ai-interview__bubble--student'
                : isGreeting
                  ? 'ai-interview__bubble--greeting'
                  : isClosing
                    ? 'ai-interview__bubble--closing'
                    : 'surface-subtle';

              return (
                <div key={turn.id} className={`flex items-start gap-3 ${isAi ? '' : 'flex-row-reverse'}`}>
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      isAi ? 'ai-interview__avatar--ai' : 'ai-interview__avatar--student'
                    }`}
                  >
                    {isAi ? <Bot className="w-4 h-4" /> : <UserIcon className="w-4 h-4" />}
                  </div>
                  <div className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${bubbleExtraClass}`}>
                    {isGreeting && (
                      <div className="text-[11px] font-semibold mb-1 ui-text-cyan">
                        Warm Welcome Greeting
                      </div>
                    )}
                    {isClosing && (
                      <div className="text-[11px] font-semibold mb-1 text-emerald-400">
                        Caring Closing Summary
                      </div>
                    )}
                    {turn.is_ai_followup && (
                      <div className="text-[11px] font-semibold mb-1 ui-text-cyan">
                        Adaptive AI Follow-Up Question
                      </div>
                    )}
                    <div>{turn.text}</div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                      {typeof turn.score === 'number' && (
                        <span className="text-[11px] font-mono-tabular font-semibold ui-text-cyan">
                          Round Score: {turn.score}%
                        </span>
                      )}
                      {isAi && (
                        <button
                          type="button"
                          onClick={() => speakText(turn.text)}
                          className="text-[11px] ui-text-muted hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          <span>Replay Voice</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>

          {error && (
            <div className="mx-5 mb-3 p-3 rounded-lg text-xs text-red-300 border border-red-800 bg-red-950/40">
              {error}
            </div>
          )}

          {isCompleted ? (
            <div className="ai-interview__footer p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 text-sm font-semibold text-emerald-400">
                <CheckCircle2 className="w-5 h-5" />
                <span>Interview Complete · Final Score: {session.average_score}%</span>
              </div>
              <button
                type="button"
                onClick={onExit}
                className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Finish &amp; Return to History
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="ai-interview__form p-4 space-y-3">
              <textarea
                rows={3}
                value={answerText}
                onChange={(e) => setAnswerText(e.target.value)}
                placeholder="Explain architecture, complexity trade-offs, and real examples..."
                className="ui-field w-full p-3 text-sm rounded-xl outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleDictation}
                    className={`ai-interview__mic-btn px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      listening ? 'ai-interview__mic-btn--active' : ''
                    }`}
                  >
                    {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    <span>{listening ? 'Stop Mic' : 'Voice Input'}</span>
                  </button>
                  {currentQuestion && (
                    <span className="text-[11px] ui-text-muted">
                      Signals: {currentQuestion.expected_keywords.slice(0, 4).join(', ')}
                    </span>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={evaluating}
                  className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{evaluating ? 'AI Evaluating...' : 'Send Response'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        <aside className="xl:col-span-4 space-y-4">
          {trajectory && (
            <div className="surface-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold ui-text-cyan">
                  <TrendingUp className="w-4 h-4" />
                  <span>Live AI Trajectory Prediction</span>
                </div>
                <span className="font-mono-tabular text-sm font-bold ui-text-accent">
                  {trajectory.projected_final_score}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full surface-subtle overflow-hidden">
                <div
                  className="h-full bg-cyan-400 transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, trajectory.projected_final_score))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular ui-text-muted">
                <span>Band: {trajectory.readiness_band}</span>
                <span>CI: {trajectory.confidence_interval}</span>
              </div>
              <p className="text-xs ui-text-secondary leading-relaxed">
                {trajectory.recommendation}
              </p>
            </div>
          )}

          <div className="surface-card rounded-2xl p-5 space-y-3">
            <div className="text-xs font-semibold ui-text-cyan">4-Pillar Evaluation Rubric</div>
            {session.responses.length > 0 ? (
              <div className="space-y-3">
                {session.responses.map((r, i) => (
                  <div key={r.question_id} className="surface-subtle rounded-xl p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between font-semibold">
                      <span>Round {i + 1}</span>
                      <span className="font-mono-tabular ui-text-accent">{r.overall_score}%</span>
                    </div>
                    <div className="font-mono-tabular text-[11px] ui-text-muted grid grid-cols-2 gap-1">
                      <span>Comm: {r.communication ?? r.clarity}%</span>
                      <span>Tech: {r.technical_knowledge ?? r.technical_depth}%</span>
                      <span>Conf: {r.confidence}%</span>
                      <span>Rel: {r.relevance ?? r.overall_score}%</span>
                    </div>
                    {r.strengths && r.strengths.length > 0 && (
                      <div className="text-[11px] text-emerald-300">
                        Strengths: {r.strengths.join(' · ')}
                      </div>
                    )}
                    {r.weaknesses && r.weaknesses.length > 0 && (
                      <div className="text-[11px] text-amber-300">
                        Improve: {r.weaknesses.join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs ui-text-muted">
                Submit your first response to unlock Communication, Technical Knowledge, Confidence, and Relevance scoring.
              </p>
            )}
          </div>
        </aside>
      </div>

      {isCompleted && session.final_report && <FinalInterviewReportCard session={session} />}
    </div>
  );
}

export function AiInterviewPage() {
  const [searchParams] = useSearchParams();
  const urlCourseId = searchParams.get('courseId') || '';

  const [sessions, setSessions] = useState<InterviewSession[]>([]);
  const [selectedHistory, setSelectedHistory] = useState<InterviewSession | null>(null);
  const [pendingTrigger, setPendingTrigger] = useState<{
    course_id: string;
    course_title: string;
    category?: string;
    skills?: string[];
    status: string;
  } | null>(null);

  const [category, setCategory] = useState('Technical');
  const [difficulty, setDifficulty] = useState('Intermediate');
  const [roleFocus, setRoleFocus] = useState('Software Engineer (MCA)');
  const [voiceProfile, setVoiceProfile] = useState('Aoede');
  const [speechRate, setSpeechRate] = useState(1);
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedBrowserVoiceUri, setSelectedBrowserVoiceUri] = useState('');
  const [linkedCourseId, setLinkedCourseId] = useState(urlCourseId);
  const [proctoredActive, setProctoredActive] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const syncVoices = () => {
      const available = window.speechSynthesis
        .getVoices()
        .filter((v) => v.lang.startsWith('en'));
      setBrowserVoices(available);
      if (available.length > 0 && !selectedBrowserVoiceUri) {
        setSelectedBrowserVoiceUri(available[0].voiceURI);
      }
    };
    syncVoices();
    window.speechSynthesis.onvoiceschanged = syncVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, [selectedBrowserVoiceUri]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, trig] = await Promise.all([
        fetchInterviewSessions(),
        fetchPendingCourseInterviewTrigger().catch(() => null),
      ]);
      setSessions(list);
      if (list.length > 0) {
        setSelectedHistory(list[0]);
      }
      setPendingTrigger(trig);
      if (urlCourseId) {
        setLinkedCourseId(urlCourseId);
      } else if (trig?.course_id) {
        setLinkedCourseId(trig.course_id);
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to load AI interview sessions.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [urlCourseId]);

  const handleSessionSynced = useCallback((updated: InterviewSession) => {
    setSessions((prev) => {
      const exists = prev.some((s) => s.id === updated.id);
      if (exists) return prev.map((s) => (s.id === updated.id ? updated : s));
      return [updated, ...prev];
    });
    setSelectedHistory(updated);
  }, []);

  const englishVoiceOptions = useMemo(() => browserVoices.slice(0, 10), [browserVoices]);

  if (loading) {
    return <div className="surface-card rounded-2xl p-6 h-72 animate-pulse" aria-busy="true" />;
  }

  if (proctoredActive) {
    return (
      <AssessmentProctorShell
        assessmentType="ai_interview"
        assessmentTitle={`AI Interview: ${category} (${roleFocus})`}
        courseId={linkedCourseId || undefined}
        subtitle="Proctored Gemini Voice AI interviewer with warm welcome, live trajectory prediction, adaptive follow-ups, and 4-pillar report."
        durationMinutes={20}
        onCancel={() => {
          setProctoredActive(false);
          load();
        }}
      >
        {(proctorCtx) => (
          <ActiveProctoredInterview
            proctorCtx={proctorCtx}
            category={category}
            difficulty={difficulty}
            roleFocus={roleFocus}
            voiceProfile={voiceProfile}
            speechRate={speechRate}
            selectedBrowserVoiceUri={selectedBrowserVoiceUri}
            courseId={linkedCourseId || undefined}
            onSessionSynced={handleSessionSynced}
            onExit={() => {
              setProctoredActive(false);
              load();
            }}
          />
        )}
      </AssessmentProctorShell>
    );
  }

  return (
    <div className="space-y-8">
      {pendingTrigger && (
        <section className="surface-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-emerald-800/70">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-400">
              <GraduationCap className="w-4 h-4" />
              <span>Course-Completion AI Interview Unlocked</span>
            </div>
            <div className="text-sm font-bold">{pendingTrigger.course_title}</div>
            <p className="text-xs ui-text-secondary">
              You finished all required curriculum topics for this course. Complete your proctored final technical interview to finalize evaluation.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setLinkedCourseId(pendingTrigger.course_id);
              setRoleFocus(`${pendingTrigger.course_title} Specialist`);
              setCategory('Technical');
              setProctoredActive(true);
            }}
            className="gradient-accent-btn px-4 py-2.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            Start Course Completion Interview
          </button>
        </section>
      )}

      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 space-y-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold mb-1 ui-text-cyan">
            <ShieldCheck className="w-4 h-4" />
            <span>Gemini Voice AI Interview Studio · Proctored 4-Pillar Assessment</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">AI Voice Mock Interviewer</h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Natural neural voice dialogue with warm greeting, real-time speech dictation, live camera/mic proctoring, trajectory forecasting, and caring closing recommendations.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold mb-1.5 ui-text-secondary">Track</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold mb-1.5 ui-text-secondary">Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
              className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
            >
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold mb-1.5 ui-text-secondary">Target Role Focus</label>
            <input
              type="text"
              value={roleFocus}
              onChange={(e) => setRoleFocus(e.target.value)}
              className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold mb-1.5 ui-text-secondary">Gemini Voice Agent</label>
            <select
              value={voiceProfile}
              onChange={(e) => setVoiceProfile(e.target.value)}
              className="ui-field w-full px-3 py-2 text-sm rounded-lg outline-none"
            >
              {VOICE_PROFILES.map((vp) => (
                <option key={vp.id} value={vp.id}>{vp.label}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => setProctoredActive(true)}
              className="gradient-accent-btn w-full px-4 py-2.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Launch Interview</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-1 text-xs ui-text-secondary">
          <div className="flex items-center gap-2">
            <span className="font-semibold">Speaking Pace:</span>
            <select
              value={String(speechRate)}
              onChange={(e) => setSpeechRate(Number(e.target.value))}
              className="ui-field px-2.5 py-1 rounded-lg text-xs outline-none font-mono-tabular"
            >
              <option value="0.9">0.9x Calm</option>
              <option value="1">1.0x Natural</option>
              <option value="1.1">1.1x Crisp</option>
              <option value="1.2">1.2x Fast</option>
            </select>
          </div>
          {englishVoiceOptions.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="font-semibold">Fallback Voice:</span>
              <select
                value={selectedBrowserVoiceUri}
                onChange={(e) => setSelectedBrowserVoiceUri(e.target.value)}
                className="ui-field px-2.5 py-1 rounded-lg text-xs outline-none max-w-[230px]"
              >
                {englishVoiceOptions.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </section>

      {error && (
        <div className="surface-card rounded-xl p-4 text-xs text-red-400 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {selectedHistory?.final_report && <FinalInterviewReportCard session={selectedHistory} />}

      {selectedHistory && (
        <section className="surface-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold">
                Round Breakdown: {selectedHistory.category} · {selectedHistory.role_focus}
              </h2>
              <div className="text-xs font-mono-tabular ui-text-muted">
                {selectedHistory.responses.length}/{selectedHistory.questions.length} rounds · Average{' '}
                {selectedHistory.average_score}% · Status: {selectedHistory.status}
              </div>
            </div>
            {selectedHistory.voice_profile && (
              <div className="text-xs font-mono-tabular ui-text-cyan">
                Voice Agent: {selectedHistory.voice_profile}
              </div>
            )}
          </div>

          {selectedHistory.caring_closing && (
            <div className="ai-interview__bubble--closing rounded-xl p-4 text-xs space-y-1">
              <div className="font-semibold text-emerald-400">Agent Closing Note</div>
              <p className="ui-text-secondary leading-relaxed">{selectedHistory.caring_closing}</p>
            </div>
          )}

          {selectedHistory.responses.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {selectedHistory.responses.map((r, idx) => (
                <div key={r.question_id} className="surface-subtle rounded-xl p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between font-semibold">
                    <span>Round {idx + 1}</span>
                    <span className="font-mono-tabular ui-text-accent">{r.overall_score}%</span>
                  </div>
                  <div className="font-medium">{r.prompt}</div>
                  <div className="font-mono-tabular text-[11px] ui-text-muted">
                    Comm {r.communication ?? r.clarity}% · Tech {r.technical_knowledge ?? r.technical_depth}% · Conf {r.confidence}% · Rel {r.relevance ?? r.overall_score}%
                  </div>
                  <p className="ui-text-secondary">{r.feedback}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs ui-text-muted">
              No completed evaluation rounds recorded in this session yet.
            </p>
          )}
        </section>
      )}

      <section className="surface-card rounded-2xl p-6">
        <h2 className="font-display text-lg font-semibold mb-4">Interview Session History</h2>
        {sessions.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="text-xs ui-table-head">
                  <th className="py-2 font-semibold">Track</th>
                  <th className="py-2 font-semibold">Role Focus</th>
                  <th className="py-2 font-semibold">Voice</th>
                  <th className="py-2 font-semibold">Status</th>
                  <th className="py-2 font-semibold">Avg Score</th>
                  <th className="py-2 font-semibold text-right">Date</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => setSelectedHistory(s)}
                    className={`ui-row-divider cursor-pointer hover:opacity-85 ${
                      selectedHistory?.id === s.id ? 'surface-subtle' : ''
                    }`}
                  >
                    <td className="py-2.5 pr-4 font-medium">{s.category}</td>
                    <td className="py-2.5 pr-4 text-xs ui-text-secondary">{s.role_focus}</td>
                    <td className="py-2.5 pr-4 text-xs ui-text-cyan">{s.voice_profile || 'Kore'}</td>
                    <td className="py-2.5 pr-4 font-mono-tabular text-xs">
                      {s.responses.length}/{s.questions.length} · {s.status}
                    </td>
                    <td className="py-2.5 pr-4 font-mono-tabular font-semibold">{s.average_score}%</td>
                    <td className="py-2.5 text-right font-mono-tabular text-xs ui-text-muted">
                      {formatShortDate(s.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs ui-text-muted">Launch your first proctored Gemini voice interview above.</p>
        )}
      </section>
    </div>
  );
}
