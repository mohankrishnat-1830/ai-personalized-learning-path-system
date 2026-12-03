import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computePortfolioCompleteness,
  computeReadinessStatus,
  groupMockTestsByModel,
  summarizeCodingStats,
} from './platform.ts';

describe('Phase 3-7 platform utilities', () => {
  it('classifies ML readiness bands cleanly', () => {
    assert.equal(computeReadinessStatus(null).band, 'Unassessed');
    assert.equal(computeReadinessStatus(84.5).band, 'High Readiness');
    assert.equal(computeReadinessStatus(68).band, 'Developing Mastery');
    assert.equal(computeReadinessStatus(45).band, 'Needs Intensive Revision');
  });

  it('groups mock tests by model type', () => {
    const grouped = groupMockTestsByModel([
      {
        id: '1',
        title: 'T1',
        model_type: 'Topic-Wise',
        subject: 'DSA',
        difficulty: 'Easy',
        duration_minutes: 10,
        question_count: 2,
        questions: [],
      },
      {
        id: '2',
        title: 'T2',
        model_type: 'Company-Pattern',
        subject: 'Core CS',
        difficulty: 'Advanced',
        duration_minutes: 30,
        question_count: 5,
        questions: [],
      },
    ]);
    assert.equal(Object.keys(grouped).length, 2);
    assert.equal(grouped['Topic-Wise'].length, 1);
  });

  it('summarizes unique coding problem solves and pass rate', () => {
    const stats = summarizeCodingStats([
      {
        id: 's1',
        problem_id: 'p1',
        problem_title: 'Two Sum',
        topic: 'Arrays',
        language: 'python',
        code: '',
        passed_count: 3,
        total_cases: 3,
        pass_percentage: 100,
        passed_all: true,
        runtime_ms: 14,
        test_results: [],
        created_at: '',
      },
      {
        id: 's2',
        problem_id: 'p1',
        problem_title: 'Two Sum',
        topic: 'Arrays',
        language: 'python',
        code: '',
        passed_count: 1,
        total_cases: 3,
        pass_percentage: 33.3,
        passed_all: false,
        runtime_ms: 12,
        test_results: [],
        created_at: '',
      },
    ]);
    assert.equal(stats.totalRuns, 2);
    assert.equal(stats.solvedCount, 1);
    assert.equal(stats.passRate, 50);
  });

  it('computes portfolio completeness deterministically', () => {
    const pct = computePortfolioCompleteness({
      summary: 'MCA scholar specializing in Python ML pipelines and MongoDB.',
      githubUrl: 'https://github.com/scholar',
      projectsCount: 2,
      certificatesCount: 1,
      skillsCount: 4,
    });
    assert.equal(pct, 100);
  });
});
