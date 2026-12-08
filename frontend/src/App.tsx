import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { getHomeRouteForRole, useAuthStore } from './store/authStore';
import { RoleKey } from './types';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/LoginPage';
import ExecutiveDashboard from './pages/ExecutiveDashboard';
import ManagerDashboard from './pages/ManagerDashboard';
import AgentPwaDashboard from './pages/AgentPwaDashboard';
import CustomerDirectoryPage from './pages/CustomerDirectoryPage';
import CustomerDetailPage from './pages/CustomerDetailPage';
import ImportDataPage from './pages/ImportDataPage';
import CasesPage from './pages/CasesPage';
import RiskAndModelsPage from './pages/RiskAndModelsPage';
import RoutingAndCommsPage from './pages/RoutingAndCommsPage';
import AiVoiceCenterPage from './pages/AiVoiceCenterPage';
import SentimentAnalyticsPage from './pages/SentimentAnalyticsPage';
import AgentsAndLeaderboardPage from './pages/AgentsAndLeaderboardPage';
import PromisesAndPaymentsPage from './pages/PromisesAndPaymentsPage';
import ComplianceCenterPage from './pages/ComplianceCenterPage';
import {
  RegionalIntelligencePage,
  SettingsPage,
  UsersManagementPage,
} from './pages/UsersAndSettingsPage';

function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: RoleKey[];
}) {
  const { user, accessToken } = useAuthStore();
  if (!user || !accessToken) {
    return <Navigate to="/login" replace />;
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getHomeRouteForRole(user.role)} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  const { user } = useAuthStore();

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        <Route
          path="/"
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to={getHomeRouteForRole(user?.role)} replace />} />

          {/* Executive Routes */}
          <Route
            path="executive"
            element={
              <ProtectedRoute allowedRoles={['EXECUTIVE_ADMIN', 'LEVEL1_MANAGER']}>
                <ExecutiveDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="executive/portfolio"
            element={
              <ProtectedRoute allowedRoles={['EXECUTIVE_ADMIN', 'LEVEL1_MANAGER']}>
                <ExecutiveDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="executive/recovery"
            element={
              <ProtectedRoute allowedRoles={['EXECUTIVE_ADMIN', 'LEVEL1_MANAGER']}>
                <ExecutiveDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="executive/regions"
            element={
              <ProtectedRoute allowedRoles={['EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER']}>
                <RegionalIntelligencePage />
              </ProtectedRoute>
            }
          />

          {/* Manager Routes */}
          <Route
            path="manager"
            element={
              <ProtectedRoute allowedRoles={['LEVEL1_MANAGER', 'LEVEL2_MANAGER', 'EXECUTIVE_ADMIN']}>
                <ManagerDashboard />
              </ProtectedRoute>
            }
          />

          {/* Field Agent PWA Routes */}
          <Route
            path="agent"
            element={
              <ProtectedRoute allowedRoles={['FIELD_AGENT', 'LEVEL2_MANAGER', 'LEVEL1_MANAGER', 'EXECUTIVE_ADMIN']}>
                <AgentPwaDashboard />
              </ProtectedRoute>
            }
          />
          <Route path="agent/cases" element={<AgentPwaDashboard />} />
          <Route path="agent/visits" element={<AgentPwaDashboard />} />
          <Route path="agent/checkin" element={<AgentPwaDashboard />} />
          <Route path="agent/notes" element={<AgentPwaDashboard />} />
          <Route path="agent/performance" element={<AgentsAndLeaderboardPage leaderboardOnly />} />

          {/* Shared Protected Modules */}
          <Route path="customers" element={<CustomerDirectoryPage />} />
          <Route path="customers/:id" element={<CustomerDetailPage />} />
          <Route path="cases" element={<CasesPage />} />
          <Route
            path="imports"
            element={
              <ProtectedRoute allowedRoles={['EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER']}>
                <ImportDataPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="risk"
            element={
              <ProtectedRoute allowedRoles={['EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER']}>
                <RiskAndModelsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="routing"
            element={
              <ProtectedRoute allowedRoles={['EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER']}>
                <RoutingAndCommsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="communications"
            element={
              <ProtectedRoute allowedRoles={['EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER']}>
                <RoutingAndCommsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="voice"
            element={
              <ProtectedRoute allowedRoles={['EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER']}>
                <AiVoiceCenterPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="sentiment"
            element={
              <ProtectedRoute allowedRoles={['EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER']}>
                <SentimentAnalyticsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="agents"
            element={
              <ProtectedRoute allowedRoles={['EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER']}>
                <AgentsAndLeaderboardPage />
              </ProtectedRoute>
            }
          />
          <Route path="agents/leaderboard" element={<AgentsAndLeaderboardPage leaderboardOnly />} />
          <Route path="promises" element={<PromisesAndPaymentsPage mode="promises" />} />
          <Route path="payments" element={<PromisesAndPaymentsPage mode="payments" />} />
          <Route
            path="compliance"
            element={
              <ProtectedRoute allowedRoles={['EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER']}>
                <ComplianceCenterPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="users"
            element={
              <ProtectedRoute allowedRoles={['EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER']}>
                <UsersManagementPage />
              </ProtectedRoute>
            }
          />
          <Route path="settings" element={<SettingsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
