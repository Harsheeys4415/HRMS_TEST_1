import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastContainer } from './components/ConfirmModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { AppProvider, useApp } from './context/AppContext';
import { AttendancePage } from './pages/AttendancePage';
import { DashboardPage } from './pages/DashboardPage';
import { EmployeeProfilePage } from './pages/EmployeeProfilePage';
import { EmployeesPage } from './pages/EmployeesPage';
import { LaunchpadPage } from './pages/LaunchpadPage';
import { LeaveManagementPage } from './pages/LeaveManagementPage';
import { OffboardingPage } from './pages/OffboardingPage';
import { PulseAnalyticsPage } from './pages/PulseAnalyticsPage';
import { RootsPage } from './pages/RootsPage';
import { SettingsPage } from './pages/SettingsPage';
import { WalletPage } from './pages/WalletPage';
import { WorkLocationPage } from './pages/WorkLocationPage';

const AppRoutes: React.FC = () => {
  const {
    authLoading,
    firebaseUser,
    userAccount,
    isPcAdmin,
    isFounderAdmin,
    isFinanceAdmin,
    isLeadershipViewer,
    isDemoMode,
  } = useApp();

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F7F5EC] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-[#6B8F3A] border-t-transparent animate-spin" />
          <p className="text-xs font-medium text-[#5B6352]">Loading ARL HRMS...</p>
        </div>
      </div>
    );
  }

  if (!isDemoMode && (!firebaseUser || !userAccount)) {
    return <LoginScreen />;
  }

  const isElevated = isPcAdmin || isFounderAdmin;

  return (
    <Routes>
      <Route path="/" element={isFinanceAdmin ? <Navigate to="/launchpad" replace /> : <DashboardPage />} />
      <Route
        path="/employees"
        element={isFinanceAdmin ? <Navigate to="/launchpad" replace /> : isElevated ? <EmployeesPage /> : <Navigate to="/my-profile" replace />}
      />
      <Route
        path="/employees/:employeeId"
        element={isFinanceAdmin ? <Navigate to="/launchpad" replace /> : <EmployeeProfilePage />}
      />
      <Route
        path="/my-profile"
        element={isFinanceAdmin ? <Navigate to="/launchpad" replace /> : <EmployeeProfilePage />}
      />
      <Route
        path="/attendance"
        element={isFinanceAdmin ? <Navigate to="/launchpad" replace /> : <AttendancePage />}
      />
      <Route
        path="/work-location"
        element={isFinanceAdmin ? <Navigate to="/launchpad" replace /> : <WorkLocationPage />}
      />
      <Route
        path="/leave"
        element={isFinanceAdmin ? <Navigate to="/launchpad" replace /> : <LeaveManagementPage />}
      />
      <Route
        path="/roots"
        element={isFinanceAdmin ? <Navigate to="/launchpad" replace /> : <RootsPage />}
      />
      <Route
        path="/launchpad"
        element={isElevated || isFinanceAdmin ? <LaunchpadPage /> : <Navigate to="/" replace />}
      />
      <Route
        path="/offboarding"
        element={isElevated ? <OffboardingPage /> : <Navigate to="/" replace />}
      />
      <Route
        path="/wallet"
        element={isFinanceAdmin ? <Navigate to="/launchpad" replace /> : <WalletPage />}
      />
      <Route
        path="/pulse"
        element={isElevated || isLeadershipViewer ? <PulseAnalyticsPage /> : <Navigate to="/" replace />}
      />
      <Route
        path="/settings"
        element={isElevated ? <SettingsPage /> : <Navigate to="/" replace />}
      />
      <Route path="*" element={<Navigate to={isFinanceAdmin ? '/launchpad' : '/'} replace />} />
    </Routes>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <AppProvider>
          <AppRoutes />
          <ToastContainer />
        </AppProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
