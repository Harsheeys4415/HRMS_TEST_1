import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Clock3,
  FlaskConical,
  GitFork,
  LayoutDashboard,
  Leaf,
  LogOut,
  Menu,
  Moon,
  Rocket,
  Settings,
  Sun,
  User as UserIcon,
  UserMinus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { computeEmployeeDiscrepancy } from '../utils/discrepancyEngine';
import { formatTimestampIST } from '../utils/istDate';
import { resolveEmployeeWorkspaceAndShift } from '../utils/workSchedule';
import { Avatar } from './Avatar';

interface LayoutProps {
  title: string;
  breadcrumbs?: Array<{ label: string; to?: string }>;
  backTo?: string;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ title, breadcrumbs, backTo, children }) => {
  const {
    userAccount,
    currentEmployee,
    effectiveRole,
    isPcAdmin,
    isFounderAdmin,
    isFinanceAdmin,
    isLeadershipViewer,
    hasActivePcProxy,
    directReports,
    employees,
    users,
    workspaces,
    shifts,
    workLocationRecords,
    attendance,
    leaveApplications,
    extraWfhRequests,
    regularisationRequests,
    companySchedule,
    employeeOverrides,
    holidays,
    companySettings,
    notifications,
    markNotifRead,
    isDemoMode,
    setDemoMode,
    demoEmployeeId,
    setDemoEmployeeId,
    getAuthoritativeIST,
    logout,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('arl_theme') === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      try {
        localStorage.setItem('arl_theme', 'dark');
      } catch {
        // ignore
      }
    } else {
      document.documentElement.classList.remove('dark');
      try {
        localStorage.setItem('arl_theme', 'light');
      } catch {
        // ignore
      }
    }
  }, [darkMode]);

  const navigate = useNavigate();
  const location = useLocation();

  const isElevated = isPcAdmin || isFounderAdmin;
  const canToggleDemo = userAccount?.role === 'ADMIN' || userAccount?.role === 'HR' || isDemoMode;
  const activeUid = isDemoMode ? currentEmployee?.uid : userAccount?.uid;
  const todayIST = getAuthoritativeIST().dateStr;
  const currentMonth = todayIST.slice(0, 7);

  const { workspace: currentWorkspace } = useMemo(
    () =>
      currentEmployee
        ? resolveEmployeeWorkspaceAndShift(currentEmployee, workspaces, shifts)
        : { workspace: undefined, shift: undefined },
    [currentEmployee, workspaces, shifts]
  );

  // Spec Section 3.2: 6px Ambient Top Compliance Bar rendered ONLY for Hybrid workspace staff
  const hybridCompliance = useMemo(() => {
    if (!currentEmployee || currentWorkspace?.type !== 'Hybrid' || isFinanceAdmin) return null;
    return computeEmployeeDiscrepancy({
      employee: currentEmployee,
      month: currentMonth,
      todayIST,
      workLocationRecords,
      attendanceRecords: attendance,
      leaveApplications,
      extraWfhRequests,
      regularisationRequests,
      companySchedule,
      employeeOverride: employeeOverrides[currentEmployee.employeeId],
      holidays,
      workspaces,
      shifts,
      maxExtraWfhQuota: companySettings.monthlyExtraWfhLimit ?? 2,
      maxRegularisationQuota: companySettings.monthlyRegularisationLimit ?? 3,
    });
  }, [
    currentEmployee,
    currentWorkspace,
    isFinanceAdmin,
    currentMonth,
    todayIST,
    workLocationRecords,
    attendance,
    leaveApplications,
    extraWfhRequests,
    regularisationRequests,
    companySchedule,
    employeeOverrides,
    holidays,
    workspaces,
    shifts,
    companySettings,
  ]);

  const visibleNotifications = notifications.filter((n) => {
    if (n.recipientRole === 'ALL') return true;
    if (isElevated && (n.recipientRole === 'HR' || n.recipientRole === 'ADMIN')) return true;
    if (isFinanceAdmin && n.recipientRole === 'FINANCE_ADMIN') return true;
    if (currentEmployee && n.recipientEmployeeId === currentEmployee.employeeId) return true;
    return Boolean(activeUid && n.recipientUid === activeUid);
  });
  const unreadCount = visibleNotifications.filter((n) => !n.read).length;

  const navItems = [
    { to: '/', label: 'The Daily Patch', icon: LayoutDashboard, show: !isFinanceAdmin },
    { to: '/work-location', label: "Who's Where", icon: CalendarDays, show: !isFinanceAdmin },
    { to: '/leave', label: 'Time Off', icon: CalendarClock, show: !isFinanceAdmin },
    { to: '/roots', label: 'The Roots', icon: GitFork, show: !isFinanceAdmin },
    { to: '/launchpad', label: 'Launchpad', icon: Rocket, show: isElevated || isFinanceAdmin },
    { to: '/offboarding', label: 'Offboarding', icon: UserMinus, show: isElevated },
    { to: '/wallet', label: 'My Wallet', icon: Wallet, show: !isFinanceAdmin },
    { to: '/pulse', label: 'Pulse Analytics', icon: BarChart3, show: isElevated || isLeadershipViewer },
    {
      to: isElevated ? '/employees' : '/my-profile',
      label: isElevated ? 'Directory' : 'My Profile',
      icon: isElevated ? Users : UserIcon,
      show: !isFinanceAdmin,
    },
    { to: '/attendance', label: 'Attendance', icon: Clock3, show: !isFinanceAdmin },
    { to: '/settings', label: 'P&C Settings', icon: Settings, show: isElevated },
  ].filter((item) => item.show);

  const mobileQuickTabs = navItems.slice(0, 4);

  const displayName = isDemoMode
    ? currentEmployee?.fullName || 'Demo User'
    : userAccount?.displayName || currentEmployee?.fullName || 'User';
  const displayAvatar = isDemoMode ? currentEmployee?.avatarUrl : userAccount?.photoURL || currentEmployee?.avatarUrl;
  const displayDesignation = currentEmployee?.designation || effectiveRole;

  const roleBadgeLabel = useMemo(() => {
    if (hasActivePcProxy) return 'P&C Proxy';
    if (effectiveRole === 'HR') return 'P&C Admin';
    if (effectiveRole === 'ADMIN') return 'Founder · Admin';
    if (effectiveRole === 'FINANCE_ADMIN') return 'Finance Admin';
    if (isLeadershipViewer) return 'Leadership Viewer';
    if (directReports.length > 0) return 'Manager';
    return 'Team Member';
  }, [hasActivePcProxy, effectiveRole, isLeadershipViewer, directReports.length]);

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#20251C] border-r border-[#DCE3D2] dark:border-[#30382B] select-none">
      {/* Brand Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-[#DCE3D2] dark:border-[#30382B] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {companySettings.companyLogoUrl ? (
            <img
              src={companySettings.companyLogoUrl}
              alt={companySettings.companyName || 'AgResearch Labs'}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-cover border border-[#DCE3D2] shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-[#6B8F3A] text-white flex items-center justify-center shrink-0">
              <Leaf className="w-4 h-4" />
            </div>
          )}
          {!collapsed && (
            <div className="min-w-0">
              <span className="font-display font-extrabold text-[#1E241B] dark:text-[#ECEDE4] text-sm tracking-tight block truncate">
                {companySettings.companyName || 'AgResearch Labs'}
              </span>
              <span className="text-[10px] font-medium text-[#5B6352] dark:text-[#A8B29D] block truncate">
                ARL HRMS
              </span>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:flex items-center justify-center w-7 h-7 rounded-md text-[#5B6352] hover:text-[#1E241B] hover:bg-[#E9EFDC]/60 dark:hover:bg-[#26301B] transition-colors"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronsRight className="w-4 h-4" /> : <ChevronsLeft className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-[#5B6352] hover:bg-[#E9EFDC]/60"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Logged-in User Profile Card */}
      <div className="px-3 pt-4 pb-2">
        <div
          className={`flex items-center gap-2.5 p-2.5 rounded-xl border border-[#DCE3D2] dark:border-[#30382B] bg-[#F7F5EC]/70 dark:bg-[#26301B]/60 ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          <Avatar src={displayAvatar} name={displayName} size="sm" />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#1E241B] dark:text-[#ECEDE4] truncate">{displayName}</p>
              <p className="text-[11px] text-[#5B6352] dark:text-[#A8B29D] truncate">{displayDesignation}</p>
            </div>
          )}
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.to === '/'
              ? location.pathname === '/'
              : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);

          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              title={collapsed ? item.label : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#E9EFDC] dark:bg-[#26301B] text-[#1E241B] dark:text-[#ECEDE4] font-semibold'
                  : 'text-[#5B6352] dark:text-[#A8B29D] hover:text-[#1E241B] dark:hover:text-[#ECEDE4] hover:bg-[#F7F5EC] dark:hover:bg-[#26301B]/40'
              } ${collapsed ? 'justify-center px-2' : ''}`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-[#6B8F3A] dark:text-[#9BC062]' : 'text-[#5B6352] dark:text-[#A8B29D]'
                }`}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* Bottom Workspace & Role Indicator */}
      {!collapsed && (
        <div className="p-3 border-t border-[#DCE3D2] dark:border-[#30382B] space-y-1.5">
          <div className="px-2.5 py-2 rounded-lg bg-[#F7F5EC] dark:bg-[#26301B]/50 border border-[#DCE3D2] dark:border-[#30382B] flex items-center justify-between text-[11px]">
            <span className="text-[#5B6352] dark:text-[#A8B29D]">Access</span>
            <span className="font-semibold text-[#1E241B] dark:text-[#ECEDE4]">{roleBadgeLabel}</span>
          </div>
          {currentWorkspace && (
            <div className="px-2.5 py-1.5 rounded-lg bg-[#F7F5EC]/60 dark:bg-[#26301B]/30 border border-[#DCE3D2]/80 dark:border-[#30382B] flex items-center justify-between text-[11px]">
              <span className="text-[#5B6352] dark:text-[#A8B29D]">Workspace</span>
              <span className="font-medium text-[#1E241B] dark:text-[#ECEDE4] truncate max-w-[125px]">
                {currentWorkspace.name} ({currentWorkspace.type})
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F5EC] dark:bg-[#171A14] text-[#1E241B] dark:text-[#ECEDE4] flex flex-col">
      {/* 6px Top-of-Viewport Ambient Compliance Bar (Strictly Hybrid staff only) */}
      {hybridCompliance && (
        <div className="sticky top-0 z-50 no-print">
          <div
            className="h-[6px] w-full transition-colors duration-300"
            style={{ backgroundColor: hybridCompliance.accentColor }}
            aria-label={`Hybrid office compliance: ${hybridCompliance.tierLabel}`}
          />
        </div>
      )}

      <div className="flex-1 flex">
        {/* Desktop Sidebar */}
        <aside
          className={`hidden lg:block shrink-0 transition-[width] duration-150 no-print ${
            collapsed ? 'w-[72px]' : 'w-64'
          }`}
        >
          <div className={`sticky ${hybridCompliance ? 'top-[6px] h-[calc(100vh-6px)]' : 'top-0 h-screen'}`}>
            {SidebarContent}
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex no-print">
            <div className="fixed inset-0 bg-[#1E241B]/45" onClick={() => setMobileOpen(false)} />
            <div className="relative w-64 max-w-[80vw] h-full z-10">{SidebarContent}</div>
          </div>
        )}

        {/* Main Column */}
        <div className="flex-1 min-w-0 flex flex-col pb-16 lg:pb-0">
          {/* Isolated Demo Sandbox Switcher */}
          {isDemoMode && (
            <div className="bg-[#FFF9E6] dark:bg-[#2B2514] border-b border-[#E6D5A7] dark:border-[#4B3F1D] px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3 no-print">
              <div className="flex items-center gap-2 text-xs text-[#6B420D] dark:text-[#F4D08A]">
                <FlaskConical className="w-4 h-4 shrink-0" />
                <span className="font-semibold">ARL Sandbox (33 Members):</span>
                <span className="hidden md:inline">
                  Switch across Arun, Arvind, Pradeep, Bhavesh (P&C), Harsha (Finance), Jhalak, or Farm/Greenhouse staff.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  id="demo-person-select"
                  value={demoEmployeeId}
                  onChange={(e) => setDemoEmployeeId(e.target.value)}
                  className="text-xs bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-md px-2.5 py-1 text-[#1E241B] dark:text-[#ECEDE4] font-medium max-w-xs sm:max-w-md"
                >
                  {employees.map((emp) => {
                    const u = users.find((usr) => usr.employeeId === emp.employeeId);
                    const wsName = workspaces.find((w) => w.id === emp.workspaceId)?.name || 'Greenhouse';
                    const roleTag = u?.role || 'EMPLOYEE';
                    const viewerTag = emp.isLeadershipViewer ? ' · Leadership Viewer' : '';
                    return (
                      <option key={emp.employeeId} value={emp.employeeId}>
                        {emp.fullName} · {emp.designation} ({wsName}) [{roleTag}
                        {viewerTag}]
                      </option>
                    );
                  })}
                </select>
                <button
                  type="button"
                  onClick={() => setDemoMode(false)}
                  className="px-2.5 py-1 text-xs font-medium bg-white dark:bg-[#20251C] border border-[#DCE3D2] hover:bg-[#F7F5EC] text-[#1E241B] dark:text-[#ECEDE4] rounded-md transition-colors whitespace-nowrap"
                >
                  Exit Demo
                </button>
              </div>
            </div>
          )}

          {/* Top Navigation Bar */}
          <header
            className={`sticky ${
              hybridCompliance ? 'top-[6px]' : 'top-0'
            } z-30 h-16 bg-white/95 dark:bg-[#20251C]/95 backdrop-blur-xs border-b border-[#DCE3D2] dark:border-[#30382B] px-4 sm:px-6 flex items-center justify-between gap-4 no-print`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-lg border border-[#DCE3D2] dark:border-[#30382B] text-[#1E241B] dark:text-[#ECEDE4] hover:bg-[#F7F5EC]"
                aria-label="Open menu"
              >
                <Menu className="w-4 h-4" />
              </button>

              {backTo && (
                <button
                  type="button"
                  onClick={() => navigate(backTo)}
                  className="w-8 h-8 rounded-lg border border-[#DCE3D2] dark:border-[#30382B] flex items-center justify-center text-[#5B6352] hover:bg-[#F7F5EC] transition-colors shrink-0"
                  aria-label="Go back"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}

              <div className="min-w-0">
                <h1 className="font-display text-base sm:text-lg font-bold text-[#1E241B] dark:text-[#ECEDE4] truncate leading-tight">
                  {title}
                </h1>
                {breadcrumbs && breadcrumbs.length > 0 && (
                  <nav className="flex items-center gap-1.5 text-xs text-[#5B6352] dark:text-[#A8B29D] truncate mt-0.5">
                    {breadcrumbs.map((crumb, idx) => (
                      <React.Fragment key={crumb.label}>
                        {idx > 0 && <span className="opacity-50">/</span>}
                        {crumb.to ? (
                          <button
                            type="button"
                            onClick={() => navigate(crumb.to!)}
                            className="hover:text-[#1E241B] dark:hover:text-[#ECEDE4] transition-colors truncate"
                          >
                            {crumb.label}
                          </button>
                        ) : (
                          <span className="text-[#6B8F3A] dark:text-[#9BC062] font-medium truncate">{crumb.label}</span>
                        )}
                      </React.Fragment>
                    ))}
                  </nav>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Ambient Compliance Micro-Status Pill (Hybrid only) */}
              {hybridCompliance && (
                <button
                  type="button"
                  onClick={() => navigate('/')}
                  className="hidden md:inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] font-semibold border whitespace-nowrap transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: hybridCompliance.glowBgColor,
                    color: hybridCompliance.textColor,
                    borderColor: hybridCompliance.borderColor,
                  }}
                  title={`${hybridCompliance.officeDaysDone} of ${hybridCompliance.targetOfficeDays} office days done (${hybridCompliance.shortfall} short)`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: hybridCompliance.accentColor }}
                  />
                  {hybridCompliance.microLabel}
                </button>
              )}

              {canToggleDemo && !isDemoMode && (
                <button
                  type="button"
                  onClick={() => setDemoMode(true)}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E241B] dark:text-[#ECEDE4] bg-[#F7F5EC] dark:bg-[#26301B] hover:bg-[#E9EFDC] border border-[#DCE3D2] dark:border-[#30382B] rounded-lg transition-colors whitespace-nowrap"
                >
                  <FlaskConical className="w-3.5 h-3.5 text-[#6B8F3A]" />
                  Demo Sandbox
                </button>
              )}

              {/* Dark / Light Mode Toggle */}
              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                className="w-9 h-9 rounded-lg border border-[#DCE3D2] dark:border-[#30382B] bg-white dark:bg-[#20251C] hover:bg-[#F7F5EC] dark:hover:bg-[#26301B] flex items-center justify-center text-[#5B6352] dark:text-[#A8B29D] transition-colors"
                aria-label="Toggle dark mode"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              {/* Notifications Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((o) => !o);
                    setProfileOpen(false);
                  }}
                  className="relative w-9 h-9 rounded-lg border border-[#DCE3D2] dark:border-[#30382B] bg-white dark:bg-[#20251C] hover:bg-[#F7F5EC] dark:hover:bg-[#26301B] flex items-center justify-center text-[#5B6352] dark:text-[#A8B29D] transition-colors"
                  aria-label="Notifications"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#6B8F3A] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl shadow-lg z-40 overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#DCE3D2] dark:border-[#30382B] flex items-center justify-between">
                      <span className="text-xs font-semibold">Notifications</span>
                      <span className="text-[11px] text-[#5B6352] dark:text-[#A8B29D]">{unreadCount} unread</span>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-[#DCE3D2]/60 dark:divide-[#30382B]">
                      {visibleNotifications.length === 0 ? (
                        <div className="p-4 text-center text-xs text-[#5B6352]">No notifications yet.</div>
                      ) : (
                        visibleNotifications.slice(0, 8).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              void markNotifRead(n.id);
                              setNotifOpen(false);
                              if (n.link) navigate(n.link);
                            }}
                            className={`w-full text-left px-4 py-3 hover:bg-[#F7F5EC] dark:hover:bg-[#26301B]/50 transition-colors ${
                              !n.read ? 'bg-[#E9EFDC]/40 dark:bg-[#26301B]/30' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold">{n.title}</span>
                              {!n.read && <span className="text-[10px] font-semibold text-[#6B8F3A]">New</span>}
                            </div>
                            <p className="text-xs text-[#5B6352] dark:text-[#A8B29D] mt-0.5 line-clamp-2">{n.message}</p>
                            <p className="text-[10px] text-[#5B6352]/70 mt-1">{formatTimestampIST(n.createdAt)}</p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Profile Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen((o) => !o);
                    setNotifOpen(false);
                  }}
                  className="flex items-center gap-2 p-1 pr-2 rounded-lg hover:bg-[#F7F5EC] dark:hover:bg-[#26301B] border border-transparent hover:border-[#DCE3D2] transition-colors"
                >
                  <Avatar src={displayAvatar} name={displayName} size="sm" />
                  <ChevronDown className="w-3.5 h-3.5 text-[#5B6352] hidden sm:block" />
                </button>

                {profileOpen && (
                  <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl shadow-lg z-40 py-1.5">
                    <div className="px-3.5 py-2.5 border-b border-[#DCE3D2] dark:border-[#30382B]">
                      <p className="text-xs font-semibold truncate">{displayName}</p>
                      <p className="text-[11px] text-[#5B6352] dark:text-[#A8B29D] truncate">
                        {currentEmployee?.email || userAccount?.email}
                      </p>
                      <p className="text-[11px] text-[#6B8F3A] dark:text-[#9BC062] font-semibold mt-0.5">{roleBadgeLabel}</p>
                    </div>

                    {!isFinanceAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          if (currentEmployee) {
                            navigate(isElevated ? `/employees/${currentEmployee.employeeId}` : '/my-profile');
                          } else {
                            navigate('/my-profile');
                          }
                        }}
                        className="w-full text-left px-3.5 py-2 text-xs hover:bg-[#F7F5EC] dark:hover:bg-[#26301B] flex items-center gap-2"
                      >
                        <UserIcon className="w-3.5 h-3.5 text-[#5B6352]" />
                        My Profile
                      </button>
                    )}

                    {isElevated && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          navigate('/settings');
                        }}
                        className="w-full text-left px-3.5 py-2 text-xs hover:bg-[#F7F5EC] dark:hover:bg-[#26301B] flex items-center gap-2"
                      >
                        <Settings className="w-3.5 h-3.5 text-[#5B6352]" />
                        P&C Settings
                      </button>
                    )}

                    {canToggleDemo && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          setDemoMode(!isDemoMode);
                        }}
                        className="w-full text-left px-3.5 py-2 text-xs hover:bg-[#F7F5EC] dark:hover:bg-[#26301B] flex items-center gap-2"
                      >
                        <FlaskConical className="w-3.5 h-3.5 text-[#5B6352]" />
                        {isDemoMode ? 'Exit Demo Sandbox' : 'Enter Demo Sandbox'}
                      </button>
                    )}

                    <div className="my-1 border-t border-[#DCE3D2] dark:border-[#30382B]" />

                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        void logout();
                      }}
                      className="w-full text-left px-3.5 py-2 text-xs text-[#A3251E] hover:bg-[#FDF2F2] dark:hover:bg-[#3A1E1C] flex items-center gap-2"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Main Viewport */}
          <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
        </div>
      </div>

      {/* Mobile Bottom Quick Nav (Compact 44px touch targets) */}
      <nav className="fixed bottom-0 inset-x-0 z-30 lg:hidden bg-white dark:bg-[#20251C] border-t border-[#DCE3D2] dark:border-[#30382B] grid grid-cols-4 h-14 no-print">
        {mobileQuickTabs.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.to === '/'
              ? location.pathname === '/'
              : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium min-h-[44px] ${
                isActive ? 'text-[#6B8F3A] dark:text-[#9BC062]' : 'text-[#5B6352] dark:text-[#A8B29D]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[74px]">{item.label.replace('The ', '')}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
};
