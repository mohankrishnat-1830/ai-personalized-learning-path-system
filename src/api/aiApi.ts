import { apiClient } from './client';
import type { ApiResponse } from '../types/auth';
import type {
  AdminAnalyticsData,
  ContentRecommendationsBundle,
  LearningPathBundle,
  MlModelMetrics,
  MlPrediction,
  RevisionRecommendation,
  StudentAnalyticsData,
} from '../types/platform';

type RawDoc = Record<string, unknown>;

function normalizeId<T extends RawDoc>(doc: T): T & { id: string } {
  const resolved = String(doc.id || doc._id || '');
  return { ...doc, id: resolved };
}

function normalizeBundle(raw: RawDoc): LearningPathBundle {
  const lp = raw.learning_path
    ? (normalizeId(raw.learning_path as RawDoc) as unknown as LearningPathBundle['learning_path'])
    : null;
  const pred = raw.prediction
    ? (normalizeId(raw.prediction as RawDoc) as unknown as MlPrediction)
    : null;
  const weak = Array.isArray(raw.weak_topics)
    ? raw.weak_topics.map((w) => normalizeId(w as RawDoc) as unknown as LearningPathBundle['weak_topics'][number])
    : [];
  const rev = Array.isArray(raw.revision_recommendations)
    ? raw.revision_recommendations.map((r) => normalizeId(r as RawDoc) as unknown as RevisionRecommendation)
    : [];
  const metrics = (raw.model_metrics || pred?.model_metrics || lp?.model_metrics || null) as MlModelMetrics | null;
  return {
    learning_path: lp,
    prediction: pred,
    weak_topics: weak,
    revision_recommendations: rev,
    model_metrics: metrics,
  };
}

export async function fetchLearningPathBundle(): Promise<LearningPathBundle> {
  const res = await apiClient.get<ApiResponse<RawDoc>>('/ai/learning-path');
  return normalizeBundle(res.data.data);
}

export async function regenerateLearningPath(): Promise<LearningPathBundle> {
  const res = await apiClient.post<ApiResponse<RawDoc>>('/ai/learning-path/generate');
  return normalizeBundle(res.data.data);
}

export async function fetchMlModelStatus(): Promise<{
  metrics: MlModelMetrics;
  feature_importances: Record<string, number>;
  artifact_path: string;
}> {
  const res = await apiClient.get<
    ApiResponse<{
      metrics: MlModelMetrics;
      feature_importances: Record<string, number>;
      artifact_path: string;
    }>
  >('/ai/model-status');
  return res.data.data;
}

export async function retrainMlModel(): Promise<{
  metrics: MlModelMetrics;
  feature_importances: Record<string, number>;
}> {
  const res = await apiClient.post<
    ApiResponse<{
      metrics: MlModelMetrics;
      feature_importances: Record<string, number>;
    }>
  >('/ai/train');
  return res.data.data;
}

export async function askStudyAssistant(question: string): Promise<{ reply: string; source: string }> {
  const res = await apiClient.post<ApiResponse<{ reply: string; source: string }>>('/ai/study-assistant', {
    question,
  });
  return res.data.data;
}

export async function fetchStudentAnalytics(): Promise<StudentAnalyticsData> {
  const res = await apiClient.get<ApiResponse<StudentAnalyticsData>>('/analytics/student');
  return res.data.data;
}

export async function fetchAdminAnalytics(): Promise<AdminAnalyticsData> {
  const res = await apiClient.get<ApiResponse<AdminAnalyticsData>>('/analytics/admin');
  return res.data.data;
}

export async function fetchContentRecommendations(): Promise<ContentRecommendationsBundle> {
  const res = await apiClient.get<ApiResponse<ContentRecommendationsBundle>>('/ai/content-recommendations');
  return res.data.data;
}
