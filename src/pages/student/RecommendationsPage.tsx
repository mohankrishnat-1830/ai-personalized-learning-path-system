import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Code2,
  FileText,
  HelpCircle,
  Layers,
  PlayCircle,
  RefreshCw,
  Sparkles,
  Target,
  Video,
} from 'lucide-react';
import { fetchContentRecommendations } from '../../api/aiApi';
import { extractApiError } from '../../api/client';
import type { ContentRecommendationsBundle, RecommendedVideoItem } from '../../types/platform';
import { getDifficultyBadgeMeta, isDirectVideoFile, toEmbedVideoUrl } from '../../utils/lms';
import { formatShortDate } from '../../utils/validation';
import './RecommendationsPage.css';

type RecTab =
  | 'videos'
  | 'reading'
  | 'concepts'
  | 'topics'
  | 'practice'
  | 'quizzes'
  | 'coding'
  | 'revisions'
  | 'resources';

export function RecommendationsPage() {
  const [data, setData] = useState<ContentRecommendationsBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<RecTab>('videos');
  const [playingVideo, setPlayingVideo] = useState<RecommendedVideoItem | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchContentRecommendations());
    } catch (err) {
      setError(extractApiError(err, 'Unable to load personalized recommendations.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="surface-card rounded-2xl p-6 h-36 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="surface-card rounded-2xl p-6 h-64 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="surface-card rounded-2xl p-8 max-w-xl space-y-4">
        <div className="flex items-start gap-2.5 text-red-400 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error || 'No recommendations returned.'}</span>
        </div>
        <button
          type="button"
          onClick={load}
          className="gradient-accent-btn px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const {
    student_profile: p,
    recommended_videos,
    reading_materials,
    weak_concepts,
    recommended_topics,
    practice_questions,
    recommended_quizzes,
    recommended_coding_labs,
    revision_materials,
    additional_resources,
  } = data;

  const tabs: Array<{ id: RecTab; label: string; count: number }> = [
    { id: 'videos', label: 'Videos', count: recommended_videos.length },
    { id: 'concepts', label: 'Weak Concepts', count: weak_concepts.length },
    { id: 'reading', label: 'Reading & Notes', count: reading_materials.length },
    { id: 'topics', label: 'Topics', count: recommended_topics.length },
    { id: 'practice', label: 'Practice Qs', count: practice_questions.length },
    { id: 'quizzes', label: 'Quizzes', count: recommended_quizzes.length },
    { id: 'coding', label: 'Coding Labs', count: recommended_coding_labs.length },
    { id: 'revisions', label: 'Revision', count: revision_materials.length },
    { id: 'resources', label: 'Resources', count: additional_resources.length },
  ];

  return (
    <div className="space-y-6">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold ui-text-cyan">
            <Sparkles className="w-4 h-4" />
            <span>AI Personalized Learning Content Engine · Telemetry-Driven</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">
            Recommended For You
          </h1>
          <p className="text-sm max-w-2xl ui-text-secondary">
            Curated videos, study notes, weak concepts, practice questions, quizzes, and coding labs derived from your quiz accuracy, coding pass rate, and time-on-topic in MongoDB.
          </p>
        </div>

        <button
          type="button"
          onClick={load}
          className="gradient-accent-btn px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer self-start md:self-center"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Analysis</span>
        </button>
      </section>

      {/* Student Telemetry Summary */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Quiz Accuracy', value: p.avg_quiz_accuracy !== null ? `${p.avg_quiz_accuracy}%` : 'No data' },
          { label: 'Coding Pass Rate', value: p.avg_coding_pass_rate !== null ? `${p.avg_coding_pass_rate}%` : 'No data' },
          { label: 'Weak Concepts', value: String(p.weak_concepts_count) },
          { label: 'Video Watch Avg', value: `${p.avg_video_completion_pct}%` },
          { label: 'Study Time', value: `${p.total_study_minutes}m` },
          { label: 'Unverified Videos', value: String(p.watched_without_mastery_count) },
        ].map((kpi) => (
          <div key={kpi.label} className="surface-card rounded-xl p-4">
            <div className="text-[11px] ui-text-muted">{kpi.label}</div>
            <div className="font-mono-tabular text-lg font-bold mt-1">{kpi.value}</div>
          </div>
        ))}
      </section>

      {p.watched_without_mastery_count > 0 && (
        <div className="ui-alert-warning rounded-xl p-4 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {p.watched_without_mastery_count} topic(s) have high video completion without verified quiz/coding mastery. Watching a video alone does not confirm understanding — focus on the quizzes and labs flagged below.
          </span>
        </div>
      )}

      {/* Embedded Video Preview Player */}
      {playingVideo && (
        <section className="surface-card rounded-2xl p-5 space-y-3 border border-violet-500/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold ui-text-cyan">
                {playingVideo.course_title} · {playingVideo.module_title} · {playingVideo.topic_title}
              </div>
              <h2 className="font-display text-lg font-bold">{playingVideo.title}</h2>
            </div>
            <button
              type="button"
              onClick={() => setPlayingVideo(null)}
              className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            >
              Close Player
            </button>
          </div>
          {isDirectVideoFile(playingVideo.video_url) ? (
            <video src={playingVideo.video_url} controls className="w-full max-h-[420px] rounded-xl bg-black" />
          ) : (
            <iframe
              src={toEmbedVideoUrl(playingVideo.video_url) || playingVideo.embed_url}
              title={playingVideo.title}
              className="w-full aspect-video max-h-[420px] rounded-xl"
              allowFullScreen
            />
          )}
          <div className="text-xs ui-text-secondary">{playingVideo.reason}</div>
        </section>
      )}

      {/* 9-Category Explorer Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl surface-subtle overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`recs-page__tab px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              activeTab === t.id ? 'recs-page__tab--active' : ''
            }`}
          >
            <span>{t.label}</span>
            <span className="font-mono-tabular text-[10px] opacity-80">({t.count})</span>
          </button>
        ))}
      </div>

      {/* 1. Videos */}
      {activeTab === 'videos' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {recommended_videos.length === 0 ? (
            <div className="surface-card rounded-2xl p-8 text-xs ui-text-muted col-span-full">
              Enroll in a course or complete a quiz to receive tailored video recommendations.
            </div>
          ) : (
            recommended_videos.map((vid) => {
              const diffMeta = getDifficultyBadgeMeta(vid.difficulty);
              return (
                <article key={vid.id} className="surface-card surface-card-interactive rounded-2xl overflow-hidden flex flex-col justify-between">
                  <div>
                    <div className="recs-page__thumb-wrap aspect-video">
                      {vid.thumbnail_url ? (
                        <img src={vid.thumbnail_url} alt={vid.title} className="recs-page__thumb-img" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-indigo-950 via-violet-950 to-zinc-950 text-white">
                          <Video className="w-10 h-10 opacity-70" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${diffMeta.badgeClass}`}>
                          {diffMeta.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-black/60 text-white text-[11px] font-mono-tabular flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {vid.duration_minutes}m
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPlayingVideo(vid)}
                        className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/75 text-white text-xs font-semibold hover:bg-black cursor-pointer"
                      >
                        <PlayCircle className="w-3.5 h-3.5 text-cyan-300" />
                        <span>Watch Inline</span>
                      </button>
                    </div>

                    <div className="p-5 space-y-2.5">
                      <div className="text-[11px] ui-text-cyan font-semibold truncate">
                        {vid.course_title} · {vid.module_title} · {vid.topic_title}
                      </div>
                      <h3 className="font-display text-base font-bold leading-snug">{vid.title}</h3>
                      <div className="text-xs ui-text-muted">
                        Concept: <span className="ui-text-primary font-semibold">{vid.concept_explained}</span> ·{' '}
                        {vid.recommended_timestamp}
                      </div>
                      <div className="surface-subtle rounded-xl p-3 text-xs space-y-1">
                        <div className="font-semibold ui-text-accent">Why recommended</div>
                        <p className="ui-text-secondary leading-relaxed">{vid.reason}</p>
                        <div className="text-[11px] ui-text-muted pt-1">
                          Expected outcome: {vid.expected_outcome}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="px-5 pb-5 pt-1 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono-tabular ui-text-muted">
                      Mastery: {vid.mastery_level}
                    </span>
                    <Link
                      to={vid.recommended_next_activity.link}
                      className="gradient-accent-btn px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>{vid.recommended_next_activity.title}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* 2. Weak Concepts */}
      {activeTab === 'concepts' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {weak_concepts.length === 0 ? (
            <div className="surface-card rounded-2xl p-8 text-xs ui-text-muted col-span-full">
              No weak concepts flagged right now. Keep completing quizzes and coding labs!
            </div>
          ) : (
            weak_concepts.map((wc) => (
              <div key={wc.topic_id} className="surface-card rounded-2xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs ui-text-cyan font-semibold">{wc.course_title} · {wc.module_title}</div>
                    <h3 className="font-display text-base font-bold mt-0.5">{wc.concept}</h3>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300">
                    {wc.mastery_level}
                  </span>
                </div>
                <div className="text-xs font-mono-tabular ui-text-muted flex flex-wrap gap-3">
                  {wc.quiz_accuracy !== null && <span>Quiz: {wc.quiz_accuracy}%</span>}
                  {wc.coding_pass_rate !== null && <span>Coding: {wc.coding_pass_rate}%</span>}
                  <span>Incorrect: {wc.incorrect_answers}</span>
                  <span>Attempts: {wc.attempts}</span>
                  <span>Video: {wc.video_completion_pct}%</span>
                </div>
                <p className="text-xs ui-text-secondary">{wc.reason}</p>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] ui-text-muted">{wc.recommended_action}</span>
                  <Link to={wc.link} className="gradient-accent-btn px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0">
                    Review Topic
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 3. Reading Materials & Notes */}
      {activeTab === 'reading' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {reading_materials.map((rm) => (
            <div key={rm.id} className="surface-card rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold ui-text-cyan">{rm.course_title} · {rm.topic_title}</span>
                {rm.reading_completed && (
                  <span className="text-[11px] text-emerald-400 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Read
                  </span>
                )}
              </div>
              <h3 className="font-display text-base font-bold flex items-center gap-2">
                <BookOpen className="w-4 h-4 ui-text-accent" />
                <span>{rm.title}</span>
              </h3>
              <p className="text-xs ui-text-secondary line-clamp-3">{rm.excerpt}</p>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] ui-text-muted">{rm.reason}</span>
                <Link to={rm.link} className="ui-btn-outline px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0">
                  Read Notes
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 4. Learning Topics */}
      {activeTab === 'topics' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {recommended_topics.map((tp) => (
            <div key={tp.topic_id} className="surface-card rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold ui-text-cyan">{tp.course_title} · {tp.module_title}</span>
                <span className="text-xs font-mono-tabular ui-text-muted">{tp.mastery_level}</span>
              </div>
              <h3 className="font-display text-base font-bold flex items-center gap-2">
                <Layers className="w-4 h-4 ui-text-accent" />
                <span>{tp.title}</span>
              </h3>
              <p className="text-xs ui-text-secondary">{tp.reason}</p>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] font-mono-tabular ui-text-muted">
                  Prerequisites: {tp.prerequisite_completed ? 'Satisfied' : 'Pending'}
                </span>
                <Link to={tp.link} className="gradient-accent-btn px-3 py-1.5 rounded-lg text-xs font-semibold">
                  Open Topic
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 5. Practice Questions */}
      {activeTab === 'practice' && (
        <div className="space-y-3">
          {practice_questions.length === 0 ? (
            <div className="surface-card rounded-2xl p-8 text-xs ui-text-muted">
              No targeted practice questions queued yet.
            </div>
          ) : (
            practice_questions.map((pq, idx) => (
              <div key={`${pq.question_id}-${idx}`} className="surface-card rounded-2xl p-5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold ui-text-cyan">{pq.course_title} · {pq.topic_title}</span>
                  <span className="px-2 py-0.5 rounded surface-subtle text-[10px] font-semibold">{pq.source}</span>
                </div>
                <div className="text-sm font-semibold">{pq.prompt}</div>
                <div className="text-xs ui-text-muted">{pq.reason}</div>
                {pq.quiz_id && (
                  <Link
                    to={`/student/quizzes/${pq.quiz_id}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold ui-text-accent hover:underline"
                  >
                    <span>Practice in Quiz</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* 6. Quizzes */}
      {activeTab === 'quizzes' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {recommended_quizzes.map((qz) => (
            <div key={qz.quiz_id} className="surface-card rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold ui-text-cyan">{qz.course_title}</span>
                <span className="font-mono-tabular ui-text-muted">{qz.question_count} Qs · Target {qz.passing_score}%</span>
              </div>
              <h3 className="font-display text-base font-bold flex items-center gap-2">
                <HelpCircle className="w-4 h-4 ui-text-accent" />
                <span>{qz.title}</span>
              </h3>
              <p className="text-xs ui-text-secondary">{qz.reason}</p>
              <Link to={qz.link} className="gradient-accent-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold">
                <span>{qz.last_accuracy !== null ? 'Retake Quiz' : 'Start Quiz'}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* 7. Coding Labs */}
      {activeTab === 'coding' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {recommended_coding_labs.map((lab) => (
            <div key={lab.problem_id} className="surface-card rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold ui-text-cyan">{lab.course_title}</span>
                <span className="font-mono-tabular ui-text-muted">{lab.problem_mode.toUpperCase()} · {lab.difficulty}</span>
              </div>
              <h3 className="font-display text-base font-bold flex items-center gap-2">
                <Code2 className="w-4 h-4 ui-text-cyan" />
                <span>{lab.title}</span>
              </h3>
              <p className="text-xs ui-text-secondary">{lab.reason}</p>
              <Link to={lab.link} className="ui-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold">
                <Code2 className="w-3.5 h-3.5" />
                <span>Launch Coding Lab</span>
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* 8. Revision Materials */}
      {activeTab === 'revisions' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {revision_materials.map((rev) => (
            <div key={rev.id} className="surface-card rounded-2xl p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-300">{rev.severity} Priority</span>
                <span className="font-mono-tabular ui-text-muted">
                  {rev.accuracy}% · {rev.suggested_minutes}m · {formatShortDate(rev.recommended_date)}
                </span>
              </div>
              <h3 className="font-display text-base font-bold flex items-center gap-2">
                <Target className="w-4 h-4 ui-text-accent" />
                <span>{rev.topic_title}</span>
              </h3>
              <p className="text-xs ui-text-secondary">{rev.rationale}</p>
              <Link to={rev.link} className="ui-btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold">
                <span>Start Revision</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* 9. Additional Resources */}
      {activeTab === 'resources' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {additional_resources.map((res) => (
            <div key={res.id} className="surface-card rounded-2xl p-5 space-y-2.5">
              <div className="text-xs font-semibold ui-text-cyan">{res.course_title}</div>
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <FileText className="w-4 h-4 ui-text-accent" />
                <span>{res.title}</span>
              </h3>
              <p className="text-xs ui-text-muted">{res.reason}</p>
              <a
                href={res.url}
                target="_blank"
                rel="noopener noreferrer"
                className="ui-btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
              >
                <span>Open {res.resource_type.toUpperCase()}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
