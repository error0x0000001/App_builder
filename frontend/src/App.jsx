import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { GuestOnly, RequireAuth, RequireOnboarding, RequireRole } from './auth/guards.jsx';
import { PageSpinner } from './components/ui/Spinner.jsx';
import { AppLayout } from './layouts/AppLayout.jsx';
import { AuthLayout } from './layouts/AuthLayout.jsx';

// Route-level code splitting keeps the first load small.
const page = (loader) => lazy(loader);
const DocumentsPage = page(() => import('./pages/documents/DocumentsPage.jsx'));
const ChatPage = page(() => import('./pages/chat/ChatPage.jsx'));
const JoinGroupPage = page(() => import('./pages/chat/JoinGroupPage.jsx'));
const LoginPage = page(() => import('./pages/auth/LoginPage.jsx'));
const TenantLoginPage = page(() => import('./pages/auth/TenantLoginPage.jsx'));
const MfaChallengePage = page(() => import('./pages/auth/MfaChallengePage.jsx'));
const SignupPage = page(() => import('./pages/auth/SignupPage.jsx'));
const VerifyEmailPage = page(() => import('./pages/auth/VerifyEmailPage.jsx'));
const ForgotPasswordPage = page(() => import('./pages/auth/ForgotPasswordPage.jsx'));
const ResetPasswordPage = page(() => import('./pages/auth/ResetPasswordPage.jsx'));
const AcceptInvitePage = page(() => import('./pages/auth/AcceptInvitePage.jsx'));
const OAuthCallbackPage = page(() => import('./pages/auth/OAuthCallbackPage.jsx'));
const OnboardingPage = page(() => import('./pages/onboarding/OnboardingPage.jsx'));
const HomePage = page(() => import('./pages/app/LauncherPage.jsx'));
const AppPage = page(() => import('./pages/apps/AppPage.jsx'));
const DesignListPage = page(() => import('./pages/design/DesignListPage.jsx'));
const DesignEditorPage = page(() => import('./pages/design/DesignEditorPage.jsx'));
const MembersPage = page(() => import('./pages/app/MembersPage.jsx'));
const ProfilePage = page(() => import('./pages/app/ProfilePage.jsx'));
const SecurityPage = page(() => import('./pages/app/SecurityPage.jsx'));
const NewTenantPage = page(() => import('./pages/app/NewTenantPage.jsx'));
const SetupLayout = page(() => import('./pages/setup/SetupLayout.jsx'));
const SetupPage = page(() => import('./pages/setup/SetupPage.jsx'));
const ScriptsPage = page(() => import('./pages/scripts/ScriptsPage.jsx'));
const WorkspacesPage = page(() => import('./pages/app/WorkspacesPage.jsx'));
const IntegrationsPage = page(() => import('./pages/integrations/IntegrationsPage.jsx'));
const DeploymentsPages = page(() => import('./pages/deployments/DeploymentsRoutes.jsx'));
const UserDetailsPage = page(() => import('./pages/setup/UserDetailsPage.jsx'));
const SetupHome = lazy(() => import('./pages/setup/SetupLayout.jsx').then((m) => ({ default: m.SetupHome })));

/** Old bookmarks: /app/members → /members (the product used to live under /app). */
function LegacyAppRedirect() {
  const { pathname, search, hash } = useLocation();
  return <Navigate to={`${pathname.replace(/^\/app/, '') || '/'}${search}${hash}`} replace />;
}

export default function App() {
  return (
    <Suspense fallback={<PageSpinner />}>
      <Routes>
        <Route element={<AuthLayout />}>
          <Route element={<GuestOnly />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/login/tenant" element={<TenantLoginPage />} />
            <Route path="/login/mfa" element={<MfaChallengePage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          </Route>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/accept-invite" element={<AcceptInvitePage />} />
          <Route path="/auth/callback" element={<OAuthCallbackPage />} />
        </Route>

        <Route element={<RequireAuth />}>
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route element={<RequireOnboarding />}>
            <Route path="/" element={<AppLayout />}>
              <Route index element={<HomePage />} />
              <Route path="design" element={<DesignListPage />} />
              <Route path="design/:projectId" element={<DesignEditorPage />} />
              <Route path="a/:appKey" element={<AppPage />} />
              <Route path="a/:appKey/:routeId" element={<AppPage />} />
              <Route path="members" element={<MembersPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="security" element={<SecurityPage />} />
              <Route path="documents" element={<DocumentsPage />} />
              <Route path="chat" element={<ChatPage />} />
              <Route path="chat/join/:code" element={<JoinGroupPage />} />
              <Route path="chat/:id" element={<ChatPage />} />
              <Route path="scripts" element={<RequireRole minimumRole="admin" />}><Route index element={<ScriptsPage />} /></Route>
          <Route path="workspaces" element={<RequireRole minimumRole="admin" />}><Route index element={<WorkspacesPage />} /></Route>
              <Route path="integrations" element={<RequireRole minimumRole="admin" />}><Route index element={<IntegrationsPage />} /></Route>
              <Route path="deployments/*" element={<RequireRole minimumRole="admin" />}><Route path="*" element={<DeploymentsPages />} /></Route>
              <Route path="setup" element={<RequireRole minimumRole="admin" />}>
                <Route element={<SetupLayout />}>
                  <Route index element={<SetupHome />} />
                  <Route path="users/:userId" element={<UserDetailsPage />} />
                  <Route path=":key" element={<SetupPage />} />
                </Route>
              </Route>
              <Route path="tenants/new" element={<NewTenantPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="/app/*" element={<LegacyAppRedirect />} />
        <Route path="/app" element={<LegacyAppRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
