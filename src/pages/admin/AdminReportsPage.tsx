import React, { useState } from 'react';
import { Download, AlertCircle } from 'lucide-react';
import { downloadAdminCsvReport } from '../../api/workspaceApi';
import { extractApiError } from '../../api/client';
import './AdminReportsPage.css';

const REPORT_TYPES: Array<{
  type: 'students' | 'enrollments' | 'quizzes' | 'mock_tests' | 'audit_logs';
  title: string;
  description: string;
}> = [
  {
    type: 'students',
    title: 'Student Directory Export',
    description: 'Academic profiles, department, semester, active status, and learning streaks.',
  },
  {
    type: 'enrollments',
    title: 'Course Enrollments & Completion',
    description: 'Student course progress percentages and completion states.',
  },
  {
    type: 'quizzes',
    title: 'Topic Quiz Evaluation Ledger',
    description: 'Scores, total marks, accuracy percentages, and timestamps.',
  },
  {
    type: 'mock_tests',
    title: 'Model-Wise Mock Test Attempts',
    description: 'Topic-wise, Unit-wise, Subject, and Company-Pattern attempt results.',
  },
  {
    type: 'audit_logs',
    title: 'RBAC & Security Audit Logs',
    description: 'Authentication, admin actions, and access denial telemetry (latest 200).',
  },
];

export function AdminReportsPage() {
  const [busyType, setBusyType] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleDownload = async (reportType: 'students' | 'enrollments' | 'quizzes' | 'mock_tests' | 'audit_logs') => {
    setBusyType(reportType);
    setError(null);
    try {
      const blob = await downloadAdminCsvReport(reportType);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `cognifypath_${reportType}_report.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(extractApiError(err, 'Failed to export CSV report.'));
    } finally {
      setBusyType(null);
    }
  };

  return (
    <div className="space-y-8">
      <section className="enterprise-hero-gradient rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold mb-1.5 ui-text-cyan">
            MongoDB CSV Generator · Institutional Exports
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-balance">Reports & CSV Export</h1>
          <p className="text-sm mt-1 ui-text-secondary">
            Download formatted institutional ledgers for rosters, curriculum completion, assessments, and RBAC logs.
          </p>
        </div>
        <div className="font-mono-tabular text-xs ui-text-muted shrink-0">
          {REPORT_TYPES.length} Export Schemas
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl flex items-center gap-2.5 text-sm border border-red-300 bg-red-50 text-red-900 dark:bg-red-950/40 dark:border-red-900 dark:text-red-200"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {REPORT_TYPES.map((r) => (
          <div key={r.type} className="surface-card admin-reports__card rounded-2xl p-6 flex flex-col justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold">{r.title}</h2>
              <p className="text-xs mt-1 leading-relaxed ui-text-secondary">
                {r.description}
              </p>
            </div>
            <button
              type="button"
              disabled={busyType === r.type}
              onClick={() => handleDownload(r.type)}
              className="gradient-accent-btn self-start px-4 py-2 text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{busyType === r.type ? 'Exporting...' : 'Download CSV'}</span>
            </button>
          </div>
        ))}
      </section>
    </div>
  );
}
