import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { ThemeProvider } from './contexts/ThemeContext';
import { AuthProvider } from './contexts/AuthContext';
import { ProtectedRoute } from './routes/ProtectedRoute';
import { StudentLayout } from './layouts/StudentLayout';
import { AdminLayout } from './layouts/AdminLayout';
import { StudentLoginPage } from './pages/auth/StudentLoginPage';
import { StudentRegisterPage } from './pages/auth/StudentRegisterPage';
import { AdminLoginPage } from './pages/auth/AdminLoginPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { StudentDashboardPage } from './pages/student/StudentDashboardPage';
import { StudentSettingsPage } from './pages/student/StudentSettingsPage';
import { ExploreCoursesPage } from './pages/student/ExploreCoursesPage';
import { MyLearningPage } from './pages/student/MyLearningPage';
import { CourseDetailPage } from './pages/student/CourseDetailPage';
import { RecommendationsPage } from './pages/student/RecommendationsPage';
import { QuizRunnerPage } from './pages/student/QuizRunnerPage';
import { NotificationsPage } from './pages/student/NotificationsPage';
import { AiLearningPathPage } from './pages/student/AiLearningPathPage';
import { StudentAnalyticsPage } from './pages/student/StudentAnalyticsPage';
import { CodingLabPage } from './pages/student/CodingLabPage';
import { MockTestsPage } from './pages/student/MockTestsPage';
import { AiInterviewPage } from './pages/student/AiInterviewPage';
import { StudyGroupsPage } from './pages/student/StudyGroupsPage';
import { MailPage } from './pages/shared/MailPage';
import { CalendarPage } from './pages/shared/CalendarPage';
import { EventsPage } from './pages/student/EventsPage';
import { PortfolioPage } from './pages/student/PortfolioPage';
import { PublicPortfolioPage } from './pages/student/PublicPortfolioPage';
import { NotesPage } from './pages/student/NotesPage';
import { ProfileSetupPage } from './pages/student/ProfileSetupPage';
import { ProctoringPolicyPage } from './pages/student/ProctoringPolicyPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminStudentsPage } from './pages/admin/AdminStudentsPage';
import { AdminSecurityPage } from './pages/admin/AdminSecurityPage';
import { AdminCoursesPage } from './pages/admin/AdminCoursesPage';
import { AdminCourseBuilderPage } from './pages/admin/AdminCourseBuilderPage';
import { AdminTopicsPage } from './pages/admin/AdminTopicsPage';
import { AdminQuizzesPage } from './pages/admin/AdminQuizzesPage';
import { AdminNotificationsPage } from './pages/admin/AdminNotificationsPage';
import { AdminAnalyticsPage } from './pages/admin/AdminAnalyticsPage';
import { AdminCodingLabPage } from './pages/admin/AdminCodingLabPage';
import { AdminMockTestsPage } from './pages/admin/AdminMockTestsPage';
import { AdminInterviewsPage } from './pages/admin/AdminInterviewsPage';
import { AdminCommunityPage } from './pages/admin/AdminCommunityPage';
import { AdminEventsPage } from './pages/admin/AdminEventsPage';
import { AdminReportsPage } from './pages/admin/AdminReportsPage';
import { AdminThemesPage } from './pages/admin/AdminThemesPage';
import { AdminProctoringPage } from './pages/admin/AdminProctoringPage';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage';

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<Navigate to="/login" replace />} />
              <Route path="/login" element={<StudentLoginPage />} />
              <Route path="/register" element={<StudentRegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/admin/login" element={<AdminLoginPage />} />
              <Route path="/portfolio/:slug" element={<PublicPortfolioPage />} />

              <Route element={<ProtectedRoute allowedRoles={['student']} redirectTo="/login" />}>
                <Route path="/student" element={<StudentLayout />}>
                  <Route index element={<Navigate to="dashboard" replace />} />
                  <Route path="dashboard" element={<StudentDashboardPage />} />
                  <Route path="settings" element={<StudentSettingsPage />} />
                  <Route path="my-learning" element={<MyLearningPage />} />
                  <Route path="explore-courses" element={<ExploreCoursesPage />} />
                  <Route path="recommendations" element={<RecommendationsPage />} />
                  <Route path="courses/:courseId" element={<CourseDetailPage />} />
                  <Route path="quizzes/:quizId" element={<QuizRunnerPage />} />
                  <Route path="ai-learning-path" element={<AiLearningPathPage />} />
                  <Route path="analytics" element={<StudentAnalyticsPage />} />
                  <Route path="coding-lab" element={<CodingLabPage />} />
                  <Route path="mock-tests" element={<MockTestsPage />} />
                  <Route path="ai-interview" element={<AiInterviewPage />} />
                  <Route path="mail" element={<MailPage />} />
                  <Route path="calendar" element={<CalendarPage />} />
                  <Route path="study-groups" element={<StudyGroupsPage />} />
                  <Route path="events" element={<EventsPage />} />
                  <Route path="portfolio" element={<PortfolioPage />} />
                  <Route path="notes" element={<NotesPage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="profile-setup" element={<ProfileSetupPage />} />
                  <Route path="proctoring-policy" element={<ProctoringPolicyPage />} />
                </Route>
              </Route>

              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={['content_manager', 'instructor', 'admin', 'super_admin']}
                    redirectTo="/admin/login"
                  />
                }
              >
                <Route path="/admin" element={<AdminLayout />}>
                  <Route index element={<Navigate to="dashboard" replace />} />
                  <Route path="dashboard" element={<AdminDashboardPage />} />
                  <Route path="proctoring" element={<AdminProctoringPage />} />
                  <Route path="students" element={<AdminStudentsPage />} />
                  <Route path="courses" element={<AdminCoursesPage />} />
                  <Route path="courses/:courseId/builder" element={<AdminCourseBuilderPage />} />
                  <Route path="topics" element={<AdminTopicsPage />} />
                  <Route path="quizzes" element={<AdminQuizzesPage />} />
                  <Route path="coding-lab" element={<AdminCodingLabPage />} />
                  <Route path="mock-tests" element={<AdminMockTestsPage />} />
                  <Route path="interviews" element={<AdminInterviewsPage />} />
                  <Route path="mail" element={<MailPage />} />
                  <Route path="calendar" element={<CalendarPage />} />
                  <Route path="community" element={<AdminCommunityPage />} />
                  <Route path="events" element={<AdminEventsPage />} />
                  <Route path="analytics" element={<AdminAnalyticsPage />} />
                  <Route path="reports" element={<AdminReportsPage />} />
                  <Route path="notifications" element={<AdminNotificationsPage />} />
                  <Route path="themes" element={<AdminThemesPage />} />
                  <Route path="security" element={<AdminSecurityPage />} />
                  <Route path="settings" element={<AdminSettingsPage />} />
                </Route>
              </Route>

              <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}

