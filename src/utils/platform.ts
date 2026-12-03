import type { CodingSubmission, MockTest } from '../types/platform';

export function computeReadinessStatus(score: number | null | undefined): {
  band: string;
  actionHint: string;
} {
  if (score === null || score === undefined || Number.isNaN(score)) {
    return { band: 'Unassessed', actionHint: 'Complete at least one quiz to initialize ML diagnostics.' };
  }
  if (score >= 80) {
    return { band: 'High Readiness', actionHint: 'Ready for Advanced topics and Company-Pattern mocks.' };
  }
  if (score >= 62) {
    return { band: 'Developing Mastery', actionHint: 'Focus on targeted weak-topic revisions before mocks.' };
  }
  return { band: 'Needs Intensive Revision', actionHint: 'Prioritize flagged Beginner/Intermediate fundamentals.' };
}

export function groupMockTestsByModel(tests: MockTest[]): Record<string, MockTest[]> {
  return tests.reduce<Record<string, MockTest[]>>((acc, test) => {
    const key = test.model_type || 'General';
    if (!acc[key]) acc[key] = [];
    acc[key].push(test);
    return acc;
  }, {});
}

export function summarizeCodingStats(submissions: CodingSubmission[]): {
  totalRuns: number;
  solvedCount: number;
  passRate: number;
} {
  if (!submissions.length) {
    return { totalRuns: 0, solvedCount: 0, passRate: 0 };
  }
  const solvedProblemIds = new Set(
    submissions.filter((s) => s.passed_all).map((s) => s.problem_id),
  );
  const passedRuns = submissions.filter((s) => s.passed_all).length;
  return {
    totalRuns: submissions.length,
    solvedCount: solvedProblemIds.size,
    passRate: Math.round((passedRuns / submissions.length) * 1000) / 10,
  };
}

export function computePortfolioCompleteness(input: {
  summary?: string;
  githubUrl?: string;
  projectsCount: number;
  certificatesCount: number;
  skillsCount: number;
}): number {
  let score = 20;
  if (input.summary && input.summary.trim().length >= 20) score += 20;
  if (input.githubUrl && input.githubUrl.trim().startsWith('http')) score += 20;
  if (input.projectsCount > 0) score += 20;
  if (input.skillsCount >= 2) score += 10;
  if (input.certificatesCount > 0) score += 10;
  return Math.min(100, score);
}
