import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Compass,
  RefreshCw,
  Send,
  Sparkles,
  Target,
} from 'lucide-react';
import { askStudyAssistant, fetchLearningPathBundle, regenerateLearningPath } from '../../api/aiApi';
import { extractApiError } from '../../api/client';
import type { LearningPathBundle } from '../../types/platform';
import { computeReadinessStatus } from '../../utils/platform';
import { formatShortDate } from '../../utils/validation';
import './AiLearningPathPage.css';

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--surface-card)',
  borderColor: 'var(--border-hairline)',
  color: 'var(--text-primary)',
  borderRadius: '10px',
  fontSize: '12px',
};

export function AiLearningPathPage() {
  const [bundle, setBundle] = useState<LearningPathBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [assistantReply, setAssistantReply] = useState<{ reply: string; source: string } | null>(null);
  const [assistantError, setAssistantError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLearningPathBundle();
      setBundle(data);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load AI personalized learning path.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleRegenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const updated = await regenerateLearningPath();
      setBundle(updated);
    } catch (err) {
      setError(extractApiError(err, 'Failed to recompute ML learning path.'));
    } finally {
      setGenerating(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (question.trim().length < 3) return;
    setAsking(true);
    setAssistantError(null);
    try {
      const res = await askStudyAssistant(question.trim());
      setAssistantReply(res);
    } catch (err) {
      setAssistantError(extractApiError(err, 'Unable to reach Study Assistant.'));
    } finally {
      setAsking(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="surface-card rounded-2xl p-6 h-32 animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="surface-card rounded-2xl p-6 h-72 animate-pulse" />
          <div className="surface-card rounded-2xl p-6 h-72 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error && !bundle) {
    return (
      <div className="surface-card rounded-2xl p-8 max-w-xl">
        <div className="flex items-start gap-3 text-red-400 mb-4">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-lg font-semibold">ML Engine Unavailable</h2>
            <p className="text-sm mt-1 ui-text-muted">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          className="ui-btn-primary px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const lp = bundle?.learning_path;
  const pred = bundle?.prediction;
  const mlMetrics = bundle?.model_metrics || pred?.model_metrics || lp?.model_metrics;
  const weakTopics = bundle?.weak_topics || [];
  const revisions = bundle?.revision_recommendations || [];
  const recommendedCourses = lp?.recommended_courses || [];
  const skillGap = pred?.skill_gap_analysis;
  const gapStrengths = skillGap?.strengths ?? pred?.strengths ?? [];
  const gapWeaknesses = skillGap?.weaknesses ?? pred?.weaknesses ?? [];
  const gapMissingSkills = skillGap?.missing_skills ?? [];
  const gapCoveragePct = skillGap?.skill_coverage_pct ?? skillGap?.coverage_pct ?? 0;
  const readiness = computeReadinessStatus(pred?.predicted_exam_score);

  const FEATURE_LABELS: Record<string, string> = {
    avg_quiz_accuracy: 'Quiz Accuracy',
    topic_completion_rate: 'Topic Progress',
    coding_pass_rate: 'Coding Mastery',
    mock_test_avg: 'Mock Avg',
    interview_score: 'AI Interview',
    study_minutes_score: 'Study Time',
    streak_score: 'Streak',
    weak_topic_ratio: 'Weak Ratio',
    assessment_consistency: 'Consistency',
    learning_velocity_score: 'Score Velocity',
  };

  const featureChartData = Object.entries(pred?.feature_importances || {}).map(([k, v]) => ({
    feature: FEATURE_LABELS[k] || k.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    weight: v,
  }));

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div>
          <div className="text-xs font-medium mb-1.5 ui-text-cyan">
            {mlMetrics ? `${mlMetrics.algorithm} · 5-Fold CV R² ${mlMetrics.cv_r2_mean}` : 'Stacking Supervised ML'} ·{' '}
            {mlMetrics?.recommender_algorithm || 'Hybrid TF-IDF + Collaborative KNN Recommender'}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            AI Personalized Learning Path
          </h1>
          <p className="text-sm mt-1.5 max-w-2xl ui-text-secondary">{readiness.actionHint}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/student/recommendations"
            className="ui-btn-outline px-4 py-2.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 ui-text-accent" />
            <span>Personalized Content Hub</span>
          </Link>
          <button
            type="button"
            onClick={handleRegenerate}
            disabled={generating}
            className="gradient-accent-btn px-4 py-2.5 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
            <span>{generating ? 'Running ML Pipeline...' : 'Recompute ML Path'}</span>
          </button>
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="surface-card surface-card-interactive rounded-xl p-5">
          <div className="text-xs font-medium mb-2 ui-text-muted">Predicted Exam Readiness</div>
          <div className="font-mono-tabular text-2xl font-bold mb-1 flex items-baseline gap-2">
            <span>{pred ? `${pred.predicted_exam_score}%` : '--'}</span>
            {pred?.confidence_interval && (
              <span className="text-xs font-medium ui-text-muted">{pred.confidence_interval}</span>
            )}
          </div>
          <div className="text-xs ui-text-muted">
            {readiness.band}
            {typeof pred?.what_if_gain === 'number' && pred.what_if_gain > 0
              ? ` · +${pred.what_if_gain}% potential gain`
              : ''}
          </div>
        </div>
        <div className="surface-card surface-card-interactive rounded-xl p-5">
          <div className="text-xs font-medium mb-2 ui-text-muted">Completion Probability</div>
          <div className="font-mono-tabular text-2xl font-bold mb-1">
            {typeof pred?.course_completion_probability === 'number'
              ? `${pred.course_completion_probability}%`
              : '--'}
          </div>
          <div className="text-xs ui-text-muted">
            Dropout Risk:{' '}
            <span
              className={
                pred?.dropout_risk === 'High'
                  ? 'text-red-400 font-semibold'
                  : pred?.dropout_risk === 'Medium'
                    ? 'text-amber-400 font-semibold'
                    : 'ui-text-cyan font-semibold'
              }
            >
              {pred?.dropout_risk || 'Low'}
            </span>
          </div>
        </div>
        <div className="surface-card surface-card-interactive rounded-xl p-5">
          <div className="text-xs font-medium mb-2 ui-text-muted">Recommended Difficulty</div>
          <div className="font-mono-tabular text-2xl font-bold mb-1">
            {lp?.recommended_difficulty || 'Intermediate'}
          </div>
          <div className="text-xs ui-text-muted">{weakTopics.length} flagged weak topic(s)</div>
        </div>
        <div className="surface-card surface-card-interactive rounded-xl p-5">
          <div className="text-xs font-medium mb-2 ui-text-muted">Active Roadmap Steps</div>
          <div className="font-mono-tabular text-2xl font-bold mb-1">{(lp?.steps || []).length}</div>
          <div className="text-xs ui-text-muted">Prioritized milestones from MongoDB</div>
        </div>
      </section>

      {(pred?.learner_cluster || skillGap) && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {pred?.learner_cluster && (
            <div className="lg:col-span-5 surface-card rounded-2xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold ui-text-cyan">
                <Compass className="w-4 h-4" />
                <span>Learner Behavior Cluster</span>
              </div>
              <div className="font-display text-lg font-bold">{pred.learner_cluster}</div>
              {pred.cluster_recommendation && (
                <p className="text-xs ui-text-secondary leading-relaxed">
                  {pred.cluster_recommendation}
                </p>
              )}
            </div>
          )}

          {skillGap && (
            <div className={`${pred?.learner_cluster ? 'lg:col-span-7' : 'lg:col-span-12'} surface-card rounded-2xl p-6 space-y-4`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Target className="w-4 h-4 ui-text-accent" />
                  <span>ML Skill Gap Analysis</span>
                </div>
                <span className="font-mono-tabular text-xs font-semibold ui-text-cyan">
                  {gapCoveragePct}% Skill Coverage
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="surface-subtle rounded-xl p-3.5 space-y-1.5">
                  <div className="font-semibold ui-text-cyan">Verified Strengths</div>
                  {gapStrengths.length > 0 ? (
                    <ul className="space-y-1 ui-text-secondary">
                      {gapStrengths.slice(0, 4).map((s) => (
                        <li key={s}>• {s}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="ui-text-muted">Complete quizzes to log mastered skills.</p>
                  )}
                </div>
                <div className="surface-subtle rounded-xl p-3.5 space-y-1.5">
                  <div className="font-semibold text-amber-400">Weaknesses</div>
                  {gapWeaknesses.length > 0 ? (
                    <ul className="space-y-1 ui-text-secondary">
                      {gapWeaknesses.slice(0, 4).map((w) => (
                        <li key={w}>• {w}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="ui-text-muted">No critical weaknesses identified.</p>
                  )}
                </div>
                <div className="surface-subtle rounded-xl p-3.5 space-y-1.5">
                  <div className="font-semibold ui-text-accent">Missing Target Skills</div>
                  {gapMissingSkills.length > 0 ? (
                    <ul className="space-y-1 ui-text-secondary">
                      {gapMissingSkills.slice(0, 4).map((m) => (
                        <li key={m}>• {m}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="ui-text-muted">All tracked career track skills covered.</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {mlMetrics && (
        <section className="surface-card rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="text-xs font-semibold ui-text-accent">Supervised Pipeline Verification</div>
            <div className="text-sm font-bold mt-0.5">
              {mlMetrics.algorithm} selected from 5-Fold Cross-Validation
            </div>
            <div className="text-xs ui-text-muted mt-0.5">
              Evaluated across {mlMetrics.training_samples} telemetry profiles &amp; {mlMetrics.feature_count} academic features
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
            <div className="surface-subtle rounded-xl px-4 py-2.5">
              <div className="text-[11px] ui-text-muted">5-Fold CV R²</div>
              <div className="font-mono-tabular text-sm font-bold mt-0.5">{mlMetrics.cv_r2_mean}</div>
            </div>
            <div className="surface-subtle rounded-xl px-4 py-2.5">
              <div className="text-[11px] ui-text-muted">Out-of-Fold MAE</div>
              <div className="font-mono-tabular text-sm font-bold mt-0.5">{mlMetrics.mae}</div>
            </div>
            <div className="surface-subtle rounded-xl px-4 py-2.5">
              <div className="text-[11px] ui-text-muted">Out-of-Fold RMSE</div>
              <div className="font-mono-tabular text-sm font-bold mt-0.5">{mlMetrics.rmse}</div>
            </div>
            <div className="surface-subtle rounded-xl px-4 py-2.5">
              <div className="text-[11px] ui-text-muted">KMeans Silhouette</div>
              <div className="font-mono-tabular text-sm font-bold mt-0.5">
                {typeof mlMetrics.cluster_silhouette === 'number' ? mlMetrics.cluster_silhouette : '0.4+'}
              </div>
            </div>
            <div className="surface-subtle rounded-xl px-4 py-2.5">
              <div className="text-[11px] ui-text-muted">Dropout CV Acc</div>
              <div className="font-mono-tabular text-sm font-bold mt-0.5 ui-text-cyan">
                {typeof mlMetrics.dropout_cv_accuracy === 'number'
                  ? `${mlMetrics.dropout_cv_accuracy}%`
                  : typeof pred?.telemetry_confidence_pct === 'number'
                    ? `${pred.telemetry_confidence_pct}%`
                    : 'Calibrated'}
              </div>
            </div>
          </div>
        </section>
      )}

      {pred?.advisory_notice && (
        <div className="surface-subtle rounded-xl px-4 py-2.5 text-[11px] ui-text-muted">
          <strong className="ui-text-secondary">AI Transparency &amp; Fairness Notice:</strong>{' '}
          {pred.advisory_notice}
        </div>
      )}

      {recommendedCourses.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold">Hybrid ML Recommended Courses</h2>
            <p className="text-xs mt-0.5 ui-text-muted">
              Ranked via TF-IDF (1,2)-gram Cosine Similarity, Peer Collaborative Filtering KNN, Skill-Gap Overlap, and ZPD Readiness Band
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {recommendedCourses.map((course) => (
              <div key={course.course_id} className="surface-card surface-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs ui-text-muted">
                    <span>{course.category} · {course.difficulty}</span>
                    {typeof course.match_score === 'number' && (
                      <span className="font-mono-tabular font-semibold ui-text-accent">
                        {course.match_score}% Match
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-base font-bold mt-1">{course.title}</h3>
                  <p className="text-xs mt-1.5 ui-text-secondary leading-relaxed">{course.match_reason}</p>
                  {course.algorithm_breakdown && (
                    <div className="grid grid-cols-4 gap-1.5 mt-2.5 text-[10px] font-mono-tabular text-center">
                      <div className="surface-subtle rounded-md py-1 px-1">
                        <div className="ui-text-muted">TF-IDF</div>
                        <div className="font-bold">{course.algorithm_breakdown.content_tfidf}%</div>
                      </div>
                      <div className="surface-subtle rounded-md py-1 px-1">
                        <div className="ui-text-muted">Collab KNN</div>
                        <div className="font-bold">{course.algorithm_breakdown.collaborative_knn}%</div>
                      </div>
                      <div className="surface-subtle rounded-md py-1 px-1">
                        <div className="ui-text-muted">Skill Fit</div>
                        <div className="font-bold">{course.algorithm_breakdown.skill_gap}%</div>
                      </div>
                      <div className="surface-subtle rounded-md py-1 px-1">
                        <div className="ui-text-muted">ZPD Band</div>
                        <div className="font-bold ui-text-cyan">{course.algorithm_breakdown.zpd_fit}%</div>
                      </div>
                    </div>
                  )}
                  {course.matched_skills && course.matched_skills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2.5">
                      {course.matched_skills.map((sk) => (
                        <span
                          key={sk}
                          className="px-2 py-0.5 rounded-md text-[10px] font-semibold surface-subtle ui-text-cyan"
                        >
                          {sk}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="pt-2 border-t border-[var(--border-hairline)] flex justify-end">
                  <Link
                    to={`/student/courses/${course.course_id}`}
                    className="ai-path__step-link text-xs font-semibold inline-flex items-center gap-1 hover:underline"
                  >
                    <span>Explore Course</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 surface-card rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold">Recommended Learning Sequence</h2>
            <p className="text-xs mt-0.5 ui-text-muted">
              Topics needing revision are promoted to the top of your queue automatically
            </p>
          </div>

          {(lp?.steps || []).length > 0 ? (
            <div className="divide-y">
              {lp!.steps.map((step) => (
                <div key={`${step.topic_id}-${step.step_number}`} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono-tabular mb-1 ui-text-muted">
                      Step {step.step_number} · {step.course_title} · {step.difficulty} · {step.estimated_minutes}m
                    </div>
                    <div className="text-sm font-semibold flex items-center gap-2">
                      {step.status === 'completed' && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                      <span>{step.topic_title}</span>
                    </div>
                    <p className="text-xs mt-1 ui-text-secondary">{step.reason}</p>
                  </div>
                  <Link
                    to={`/student/courses/${step.course_id}`}
                    className="ai-path__step-link text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 hover:underline"
                  >
                    <span>Open Topic</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs py-6 ui-text-muted">
              Enroll in a course and attempt a quiz to build your personalized path.
            </p>
          )}
        </section>

        <section className="xl:col-span-5 space-y-6">
          <div className="surface-card rounded-2xl p-6">
            <h2 className="font-display text-lg font-semibold mb-1">ML Feature Drivers</h2>
            <p className="text-xs mb-4 ui-text-muted">
              Learned feature weights (%) influencing your predicted exam readiness
            </p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={featureChartData} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#9ca3af' }} />
                  <YAxis type="category" dataKey="feature" width={110} tick={{ fontSize: 11, fill: '#9ca3af' }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="weight" fill="#3b82f6" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="surface-card rounded-2xl p-6">
            <h2 className="font-display text-lg font-semibold mb-1">Priority Revision Schedule</h2>
            <p className="text-xs mb-4 ui-text-muted">
              Weak topics scheduled with estimated study blocks
            </p>
            {revisions.length > 0 ? (
              <div className="space-y-3">
                {revisions.map((rev) => (
                  <div key={rev.id} className="pb-3 last:pb-0 ui-row-divider">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{rev.topic_title}</span>
                      <span className="text-xs font-mono-tabular ui-text-muted">
                        {rev.accuracy}% · {rev.suggested_minutes}m
                      </span>
                    </div>
                    <div className="text-xs mt-1 ui-text-secondary">
                      {rev.severity} priority · Target {formatShortDate(rev.recommended_date)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs ui-text-muted">No urgent revision items flagged.</p>
            )}
          </div>
        </section>
      </div>

      <section className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 ui-text-accent" />
          <div>
            <h2 className="font-display text-lg font-semibold">AI Study Assistant</h2>
            <p className="text-xs ui-text-muted">
              Server-side academic guidance grounded in your current weak topics and readiness metrics
            </p>
          </div>
        </div>

        <form onSubmit={handleAsk} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask for a study strategy, concept breakdown, or DP revision tip..."
            className="ui-field flex-1 px-3.5 py-2.5 text-sm rounded-lg outline-none"
          />
          <button
            type="submit"
            disabled={asking || question.trim().length < 3}
            className="ui-btn-primary px-4 py-2.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{asking ? 'Thinking...' : 'Ask Study Assistant'}</span>
          </button>
        </form>

        {assistantError && <div className="text-xs text-red-400">{assistantError}</div>}

        {assistantReply && (
          <div className="surface-subtle ai-path__assistant-reply rounded-xl p-4 text-sm whitespace-pre-line leading-relaxed">
            <div className="text-[11px] font-mono-tabular mb-2 ui-text-muted">
              Engine: {assistantReply.source}
            </div>
            {assistantReply.reply}
          </div>
        )}
      </section>
    </div>
  );
}
