import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { collection, doc, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import {
  createInitialDemoState,
  DEFAULT_ASSET_TYPES,
  DEFAULT_DEPARTMENTS,
  DEFAULT_PREONBOARDING_FIELDS,
  DEFAULT_SHIFTS,
  DEFAULT_WORKSPACES,
  DemoState,
} from '../data/demoStore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  adjustEmployeeLeaveBalance,
  approveLeaveApplication,
  cancelLeaveApplication,
  deleteHolidayRecord,
  deleteOnboardingDocs,
  deletePulsePinDoc,
  ensureDefaultPolicies,
  fetchServerISTClock,
  markNotificationRead,
  pushNotification,
  recordAuditLog,
  recordRazorpaySyncLog,
  rejectLeaveApplication,
  resolveOrBootstrapUserAccount,
  runCompanyAccrualEngine,
  saveAssetDoc,
  saveAssetTypeDoc,
  saveCareerMilestoneDoc,
  saveCompanyIntegrationSettings,
  saveDepartmentDoc,
  saveEmployeeRecord,
  saveExitDoc,
  saveExtraWfhRequestDoc,
  saveHolidayRecord,
  saveLeaveTypeConfig,
  saveManagerProxyDoc,
  saveManualAttendanceAdjustment,
  saveMonthReviewDoc,
  saveOfferDoc,
  saveOnboardingProfileDoc,
  savePcProxyDoc,
  savePreOnboardingFieldsDoc,
  savePulsePinDoc,
  savePulseShareDoc,
  saveRegularisationRequestDoc,
  saveShiftDoc,
  saveWorkLocationRecord,
  saveWorkScheduleConfig,
  saveWorkspaceDoc,
  submitDailyPatchCheckInRecord,
  submitLeaveApplication,
  updateUserRoleAndEmployeeLink,
} from '../services/firestoreService';
import {
  AppNotification,
  AssetItem,
  AssetTypeConfig,
  AttendanceRecord,
  AuditLog,
  CareerMilestone,
  DepartmentConfig,
  Employee,
  ExitRecord,
  ExtraWfhRequest,
  Holiday,
  IntegrationSetting,
  LeaveApplication,
  LeaveBalance,
  LeaveCode,
  LeaveTransaction,
  LeaveTypeConfig,
  ManagerProxy,
  OfferRecord,
  OnboardingProfile,
  PcProxy,
  PreOnboardingFieldConfig,
  PulsePin,
  PulseShare,
  RazorpayXStatusResponse,
  RegularisationRequest,
  ReviewedMonth,
  ShiftConfig,
  SyncLog,
  UserAccount,
  UserRole,
  WorkLocationRecord,
  WorkSchedule,
  Workspace,
} from '../types/hrms';
import { addMonthsIST, getTimeIST, getTodayIST, ServerISTClock } from '../utils/istDate';
import {
  computeEmployeeAccrualPlan,
  DEFAULT_LEAVE_TYPES,
  getApplicableWorkingDates,
  getLeavePoolBucket,
  roundHalfUnit,
} from '../utils/leaveEngine';
import {
  DEFAULT_COMPANY_SCHEDULE,
  holidayAppliesToWorkspace,
  resolveEmployeeWorkspaceAndShift,
  resolveScheduledWorkLocation,
} from '../utils/workSchedule';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

interface AppContextValue {
  authLoading: boolean;
  firebaseUser: User | null;
  userAccount: UserAccount | null;
  currentEmployee: Employee | null;
  effectiveRole: UserRole;
  isPcAdmin: boolean;
  isFounderAdmin: boolean;
  isFinanceAdmin: boolean;
  isManager: boolean;
  isLeadershipViewer: boolean;
  hasActivePcProxy: boolean;
  canExportExcel: boolean;
  directReports: Employee[];
  canApproveForEmployee: (targetEmployeeId: string) => boolean;
  canApproveLeaveFor: (application: LeaveApplication) => boolean;
  canManageEmployeeLocation: (targetEmployeeId: string) => boolean;
  domainRejectedReason: string | null;
  isDemoMode: boolean;
  demoRolePreview: UserRole;
  demoEmployeeId: string;
  preOnboardingGuestId: string | null;
  setPreOnboardingGuestId: (id: string | null) => void;
  setDemoMode: (enabled: boolean) => void;
  setDemoRolePreview: (role: UserRole) => void;
  setDemoEmployeeId: (employeeId: string) => void;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;

  // Server IST Clock
  serverOffsetMs: number;
  getAuthoritativeIST: () => { dateStr: string; timeStr: string; epochMs: number };

  // Domain Data
  companySettings: IntegrationSetting;
  workspaces: Workspace[];
  shifts: ShiftConfig[];
  departments: DepartmentConfig[];
  preOnboardingFields: PreOnboardingFieldConfig[];
  assetTypes: AssetTypeConfig[];
  users: UserAccount[];
  employees: Employee[];
  attendance: AttendanceRecord[];
  companySchedule: WorkSchedule;
  employeeOverrides: Record<string, WorkSchedule>;
  workLocationRecords: WorkLocationRecord[];
  extraWfhRequests: ExtraWfhRequest[];
  regularisationRequests: RegularisationRequest[];
  monthReviews: ReviewedMonth[];
  managerProxies: ManagerProxy[];
  pcProxies: PcProxy[];
  leaveTypes: Record<LeaveCode, LeaveTypeConfig>;
  leaveBalances: Record<string, LeaveBalance>;
  leaveTransactions: LeaveTransaction[];
  leaveApplications: LeaveApplication[];
  holidays: Holiday[];
  offers: OfferRecord[];
  onboardingProfiles: OnboardingProfile[];
  assets: AssetItem[];
  exits: ExitRecord[];
  careerMilestones: CareerMilestone[];
  pulsePins: PulsePin[];
  pulseShares: PulseShare[];
  notifications: AppNotification[];
  auditLogs: AuditLog[];
  syncLogs: SyncLog[];
  razorpayStatus: RazorpayXStatusResponse | null;
  dataLoading: boolean;

  // Toasts
  toasts: ToastItem[];
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;

  // Core Actions
  logExportAudit: (details: string) => void;
  submitDailyPatchCheckIn: (workLocation: 'WFO' | 'WFH' | 'ON_SITE', isSwitchWithinWindow?: boolean) => Promise<void>;
  submitExtraWfhRequest: (dateStr: string, reason: string) => Promise<void>;
  reviewExtraWfhRequest: (req: ExtraWfhRequest, status: 'Approved' | 'Rejected', note?: string) => Promise<void>;
  submitRegularisationRequest: (dateStr: string, requestedLocation: 'WFO' | 'WFH' | 'ON_SITE', reason: string) => Promise<void>;
  reviewRegularisationRequest: (req: RegularisationRequest, status: 'Approved' | 'Rejected', note?: string) => Promise<void>;
  toggleMonthReviewLock: (month: string, locked: boolean, notes?: string) => Promise<void>;

  saveEmployee: (employee: Employee, isNew: boolean) => Promise<void>;
  moveEmployeeHierarchy: (params: {
    employeeId: string;
    newManagerId?: string;
    newDepartment?: string;
    mode: 'WITH_TEAM' | 'ALONE';
    replacementManagerIdForReports?: string;
  }) => Promise<void>;
  adjustAttendance: (record: AttendanceRecord) => Promise<void>;
  saveSchedule: (schedule: WorkSchedule, scheduleId: string) => Promise<void>;
  saveLocationException: (record: WorkLocationRecord) => Promise<void>;
  saveWorkspace: (ws: Workspace) => Promise<void>;
  saveShift: (shift: ShiftConfig) => Promise<void>;
  saveDepartment: (dept: DepartmentConfig) => Promise<void>;
  saveManagerProxy: (proxy: ManagerProxy) => Promise<void>;
  savePcProxy: (proxy: PcProxy) => Promise<void>;

  applyLeave: (input: Omit<LeaveApplication, 'id' | 'status' | 'appliedAt' | 'updatedAt'>) => Promise<void>;
  approveLeave: (application: LeaveApplication, reviewNote?: string) => Promise<void>;
  rejectLeave: (application: LeaveApplication, reviewNote: string) => Promise<void>;
  cancelLeave: (application: LeaveApplication) => Promise<void>;
  adjustLeaveBalance: (employee: Employee, leaveCode: LeaveCode, delta: number, reason: string) => Promise<void>;
  triggerAccrualEngine: () => Promise<number>;
  saveHoliday: (holiday: Holiday) => Promise<void>;
  publishBulkHolidays: (items: Array<{ date: string; name: string; appliesTo: string; optional?: boolean }>) => Promise<{ saved: number; skippedLocked: number; refundedLeaves: number }>;
  deleteHoliday: (holidayId: string) => Promise<void>;

  saveOffer: (offer: OfferRecord) => Promise<void>;
  saveOnboardingProfile: (profile: OnboardingProfile) => Promise<void>;
  markDidNotJoin: (offerId: string) => Promise<void>;
  saveAsset: (asset: AssetItem) => Promise<void>;
  saveAssetType: (assetType: AssetTypeConfig) => Promise<void>;
  saveExit: (exitRec: ExitRecord, milestone?: CareerMilestone) => Promise<void>;
  addCareerMilestone: (milestone: CareerMilestone) => Promise<void>;
  savePreOnboardingFields: (fields: PreOnboardingFieldConfig[]) => Promise<void>;
  savePulsePin: (pin: PulsePin) => Promise<void>;
  deletePulsePin: (pinId: string) => Promise<void>;
  savePulseShare: (share: PulseShare) => Promise<void>;

  saveSettings: (settings: IntegrationSetting) => Promise<void>;
  saveLeaveType: (leaveType: LeaveTypeConfig) => Promise<void>;
  updateUserRole: (targetUser: UserAccount, role: UserRole, employeeId?: string, isLeadershipViewer?: boolean) => Promise<void>;
  markNotifRead: (id: string) => Promise<void>;
  syncRazorpayX: (fromDate: string, toDate: string) => Promise<void>;
  refreshRazorpayStatus: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authLoading, setAuthLoading] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [matchedEmployeeState, setMatchedEmployeeState] = useState<Employee | null>(null);
  const [domainRejectedReason, setDomainRejectedReason] = useState<string | null>(null);

  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoRolePreview, setDemoRolePreviewState] = useState<UserRole>('ADMIN');
  const [demoEmployeeId, setDemoEmployeeIdState] = useState<string>('EMP001');
  const [preOnboardingGuestId, setPreOnboardingGuestId] = useState<string | null>(null);
  const [demoState, setDemoState] = useState<DemoState>(() => createInitialDemoState());

  // Server IST offset tracking
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  // Live Firestore states
  const [liveCompanySettings, setLiveCompanySettings] = useState<IntegrationSetting>({
    settingKey: 'company',
    companyName: 'AgResearch Labs',
    approvedDomain: 'agresearchlabs.com',
    timezone: 'Asia/Kolkata',
    creditDayOfMonth: 1,
    policyEffectiveDate: `${getTodayIST().slice(0, 4)}-01-01`,
    monthlyExtraWfhLimit: 2,
    monthlyRegularisationLimit: 3,
    undoWindowMinutes: 5,
    defaultProbationMonths: 3,
    employeeIdPrefix: 'ARL',
    nextEmployeeNumber: 34,
    syncFrequency: 'Manual',
    syncDirection: 'READ_ONLY_FROM_RAZORPAYX',
  });
  const [liveWorkspaces, setLiveWorkspaces] = useState<Workspace[]>(DEFAULT_WORKSPACES);
  const [liveShifts, setLiveShifts] = useState<ShiftConfig[]>(DEFAULT_SHIFTS);
  const [liveDepartments, setLiveDepartments] = useState<DepartmentConfig[]>(DEFAULT_DEPARTMENTS);
  const [livePreOnboardingFields, setLivePreOnboardingFields] = useState<PreOnboardingFieldConfig[]>(DEFAULT_PREONBOARDING_FIELDS);
  const [liveAssetTypes, setLiveAssetTypes] = useState<AssetTypeConfig[]>(DEFAULT_ASSET_TYPES);
  const [liveUsers, setLiveUsers] = useState<UserAccount[]>([]);
  const [liveEmployees, setLiveEmployees] = useState<Employee[]>([]);
  const [liveAttendance, setLiveAttendance] = useState<AttendanceRecord[]>([]);
  const [liveSchedules, setLiveSchedules] = useState<WorkSchedule[]>([]);
  const [liveLocationRecords, setLiveLocationRecords] = useState<WorkLocationRecord[]>([]);
  const [liveExtraWfh, setLiveExtraWfh] = useState<ExtraWfhRequest[]>([]);
  const [liveRegularisations, setLiveRegularisations] = useState<RegularisationRequest[]>([]);
  const [liveMonthReviews, setLiveMonthReviews] = useState<ReviewedMonth[]>([]);
  const [liveManagerProxies, setLiveManagerProxies] = useState<ManagerProxy[]>([]);
  const [livePcProxies, setLivePcProxies] = useState<PcProxy[]>([]);
  const [liveLeaveTypes, setLiveLeaveTypes] = useState<Record<LeaveCode, LeaveTypeConfig>>(DEFAULT_LEAVE_TYPES);
  const [liveLeaveBalances, setLiveLeaveBalances] = useState<Record<string, LeaveBalance>>({});
  const [liveLeaveTransactions, setLiveLeaveTransactions] = useState<LeaveTransaction[]>([]);
  const [liveLeaveApplications, setLiveLeaveApplications] = useState<LeaveApplication[]>([]);
  const [liveHolidays, setLiveHolidays] = useState<Holiday[]>([]);
  const [liveOffers, setLiveOffers] = useState<OfferRecord[]>([]);
  const [liveOnboardingProfiles, setLiveOnboardingProfiles] = useState<OnboardingProfile[]>([]);
  const [liveAssets, setLiveAssets] = useState<AssetItem[]>([]);
  const [liveExits, setLiveExits] = useState<ExitRecord[]>([]);
  const [liveCareerMilestones, setLiveCareerMilestones] = useState<CareerMilestone[]>([]);
  const [livePulsePins, setLivePulsePins] = useState<PulsePin[]>([]);
  const [livePulseShares, setLivePulseShares] = useState<PulseShare[]>([]);
  const [liveNotifications, setLiveNotifications] = useState<AppNotification[]>([]);
  const [liveAuditLogs, setLiveAuditLogs] = useState<AuditLog[]>([]);
  const [liveSyncLogs, setLiveSyncLogs] = useState<SyncLog[]>([]);
  const [razorpayStatus, setRazorpayStatus] = useState<RazorpayXStatusResponse | null>(null);
  const [dataLoading, setDataLoading] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const accrualAutoCheckedRef = useRef(false);

  const addToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Sync authoritative IST server clock on boot & every 5 minutes
  useEffect(() => {
    const syncClock = async () => {
      const serverClock: ServerISTClock | null = await fetchServerISTClock();
      if (serverClock?.epochMs) {
        setServerOffsetMs(serverClock.epochMs - Date.now());
      }
    };
    void syncClock();
    const timer = window.setInterval(syncClock, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  const getAuthoritativeIST = useCallback(() => {
    const epochMs = Date.now() + serverOffsetMs;
    const refDate = new Date(epochMs);
    return {
      dateStr: getTodayIST(refDate),
      timeStr: getTimeIST(refDate),
      epochMs,
    };
  }, [serverOffsetMs]);

  const refreshRazorpayStatus = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/integrations/razorpayx/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setRazorpayStatus((await res.json()) as RazorpayXStatusResponse);
      }
    } catch {
      // ignore network blip
    }
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setDomainRejectedReason(null);

      if (!user) {
        setUserAccount(null);
        setMatchedEmployeeState(null);
        setAuthLoading(false);
        return;
      }

      try {
        const result = await resolveOrBootstrapUserAccount(user);
        if (result.domainRejectedReason) {
          setDomainRejectedReason(result.domainRejectedReason);
          setUserAccount(null);
          setMatchedEmployeeState(null);
          await signOut(auth);
        } else {
          setUserAccount(result.userAccount);
          setMatchedEmployeeState(result.matchedEmployee);
          if (result.userAccount.role === 'ADMIN' || result.userAccount.role === 'HR') {
            await ensureDefaultPolicies(user.uid);
          }
          void refreshRazorpayStatus();
        }
      } catch (err) {
        addToast({
          type: 'error',
          title: 'Account Resolution Error',
          message: err instanceof Error ? err.message : 'Unable to verify user permissions.',
        });
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsub();
  }, [addToast, refreshRazorpayStatus]);

  // Live Firestore subscriptions
  useEffect(() => {
    if (!firebaseUser || !userAccount || domainRejectedReason || isDemoMode) {
      return;
    }

    setDataLoading(true);
    const unsubs: Array<() => void> = [];
    const role = userAccount.role;
    const isElevated = role === 'ADMIN' || role === 'HR';
    const uid = firebaseUser.uid;
    const userEmail = (firebaseUser.email || '').toLowerCase();

    unsubs.push(
      onSnapshot(
        doc(db, 'integration_settings', 'company'),
        (snap) => {
          if (snap.exists()) setLiveCompanySettings(snap.data() as IntegrationSetting);
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'integration_settings/company')
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'integration_settings', 'preonboarding_fields'),
        (snap) => {
          if (snap.exists() && Array.isArray(snap.data().fields)) {
            setLivePreOnboardingFields(snap.data().fields as PreOnboardingFieldConfig[]);
          }
        },
        () => {}
      )
    );

    const safeSubscribeCollection = <T,>(
      colName: string,
      setter: (items: T[]) => void,
      mapDoc?: (id: string, data: Record<string, unknown>) => T
    ) => {
      unsubs.push(
        onSnapshot(
          collection(db, colName),
          (snap) => {
            const list: T[] = [];
            snap.forEach((d) => {
              list.push(mapDoc ? mapDoc(d.id, d.data()) : ({ id: d.id, ...d.data() } as unknown as T));
            });
            setter(list);
          },
          () => {}
        )
      );
    };

    safeSubscribeCollection<Workspace>('workspaces', (list) => {
      if (list.length > 0) setLiveWorkspaces(list);
    });
    safeSubscribeCollection<ShiftConfig>('shifts', (list) => {
      if (list.length > 0) setLiveShifts(list);
    });
    safeSubscribeCollection<DepartmentConfig>('departments', (list) => {
      if (list.length > 0) setLiveDepartments(list.sort((a, b) => a.orderIndex - b.orderIndex));
    });
    safeSubscribeCollection<AssetTypeConfig>('asset_types', (list) => {
      if (list.length > 0) setLiveAssetTypes(list);
    });
    safeSubscribeCollection<ManagerProxy>('manager_proxies', setLiveManagerProxies);
    safeSubscribeCollection<PcProxy>('pc_proxies', setLivePcProxies);
    safeSubscribeCollection<ReviewedMonth>('month_reviews', setLiveMonthReviews);
    if (isElevated || userAccount.isLeadershipViewer) {
      safeSubscribeCollection<PulsePin>('pulse_pins', setLivePulsePins);
      safeSubscribeCollection<PulseShare>('pulse_shares', setLivePulseShares);
    }

    if (isElevated) {
      safeSubscribeCollection<CareerMilestone>('career_milestones', setLiveCareerMilestones);
    } else if (userAccount.employeeId) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'career_milestones'), where('employeeId', '==', userAccount.employeeId)),
          (snap) => {
            const list: CareerMilestone[] = [];
            snap.forEach((d) => list.push({ ...(d.data() as CareerMilestone), id: d.id }));
            setLiveCareerMilestones(list);
          },
          () => {}
        )
      );
    }

    unsubs.push(
      onSnapshot(
        collection(db, 'leave_types'),
        (snap) => {
          const map: Record<LeaveCode, LeaveTypeConfig> = { ...DEFAULT_LEAVE_TYPES };
          snap.forEach((d) => {
            const val = d.data() as LeaveTypeConfig;
            if (val.code) map[val.code] = val;
          });
          setLiveLeaveTypes(map);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'leave_types')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'work_schedules'),
        (snap) => {
          const list: WorkSchedule[] = [];
          snap.forEach((d) => list.push({ id: d.id, ...(d.data() as WorkSchedule) }));
          setLiveSchedules(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'work_schedules')
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'holidays'),
        (snap) => {
          const list: Holiday[] = [];
          snap.forEach((d) => list.push({ id: d.id, ...(d.data() as Holiday) }));
          list.sort((a, b) => a.date.localeCompare(b.date));
          setLiveHolidays(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'holidays')
      )
    );

    if (isElevated) {
      unsubs.push(
        onSnapshot(
          collection(db, 'employees'),
          (snap) => {
            const list: Employee[] = [];
            snap.forEach((d) => list.push(d.data() as Employee));
            list.sort((a, b) => a.employeeId.localeCompare(b.employeeId));
            setLiveEmployees(list);
            const mine = list.find((e) => e.email.toLowerCase() === userEmail);
            if (mine) setMatchedEmployeeState(mine);
            setDataLoading(false);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'employees')
        )
      );
    } else {
      let ownEmps: Employee[] = [];
      let reportEmps: Employee[] = [];
      const syncScopedEmployees = () => {
        const merged = new Map<string, Employee>();
        for (const e of ownEmps) merged.set(e.employeeId, e);
        for (const e of reportEmps) merged.set(e.employeeId, e);
        const list = Array.from(merged.values()).sort((a, b) => a.employeeId.localeCompare(b.employeeId));
        setLiveEmployees(list);
        const mine = list.find((e) => e.email.toLowerCase() === userEmail || e.uid === uid);
        if (mine) setMatchedEmployeeState(mine);
        setDataLoading(false);
      };
      unsubs.push(
        onSnapshot(
          query(collection(db, 'employees'), where('uid', '==', uid)),
          (snap) => {
            ownEmps = snap.docs.map((d) => d.data() as Employee);
            syncScopedEmployees();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'employees')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'employees'), where('managerUid', '==', uid)),
          (snap) => {
            reportEmps = snap.docs.map((d) => d.data() as Employee);
            syncScopedEmployees();
          },
          () => {}
        )
      );
    }

    // Attendance & Work Locations
    const attQuery = isElevated
      ? collection(db, 'attendance')
      : query(collection(db, 'attendance'), where('ownerUid', '==', uid));
    unsubs.push(
      onSnapshot(
        attQuery,
        (snap) => {
          const list: AttendanceRecord[] = [];
          snap.forEach((d) => list.push({ ...(d.data() as AttendanceRecord), id: d.id }));
          list.sort((a, b) => b.date.localeCompare(a.date));
          setLiveAttendance(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
      )
    );

    const locQuery = isElevated
      ? collection(db, 'work_location_records')
      : query(collection(db, 'work_location_records'), where('ownerUid', '==', uid));
    unsubs.push(
      onSnapshot(
        locQuery,
        (snap) => {
          const list: WorkLocationRecord[] = [];
          snap.forEach((d) => list.push({ ...(d.data() as WorkLocationRecord), id: d.id }));
          setLiveLocationRecords(list);
        },
        () => {}
      )
    );

    if (isElevated) {
      safeSubscribeCollection<ExtraWfhRequest>('extra_wfh_requests', setLiveExtraWfh);
      safeSubscribeCollection<RegularisationRequest>('regularisation_requests', setLiveRegularisations);
    } else if (userAccount.employeeId) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'extra_wfh_requests'), where('employeeId', '==', userAccount.employeeId)),
          (snap) => {
            setLiveExtraWfh(snap.docs.map((d) => ({ ...(d.data() as ExtraWfhRequest), id: d.id })));
          },
          () => {}
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'regularisation_requests'), where('employeeId', '==', userAccount.employeeId)),
          (snap) => {
            setLiveRegularisations(snap.docs.map((d) => ({ ...(d.data() as RegularisationRequest), id: d.id })));
          },
          () => {}
        )
      );
    }

    if (isElevated) {
      unsubs.push(
        onSnapshot(
          collection(db, 'leave_balances'),
          (snap) => {
            const map: Record<string, LeaveBalance> = {};
            snap.forEach((d) => {
              const b = d.data() as LeaveBalance;
              map[b.employeeId] = b;
            });
            setLiveLeaveBalances(map);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'leave_balances')
        )
      );
    } else {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'leave_balances'), where('ownerUid', '==', uid)),
          (snap) => {
            const map: Record<string, LeaveBalance> = {};
            snap.forEach((d) => {
              const b = d.data() as LeaveBalance;
              map[b.employeeId] = b;
            });
            setLiveLeaveBalances(map);
          },
          () => {}
        )
      );
    }

    const txQuery = isElevated
      ? collection(db, 'leave_transactions')
      : query(collection(db, 'leave_transactions'), where('ownerUid', '==', uid));
    unsubs.push(
      onSnapshot(
        txQuery,
        (snap) => {
          const list: LeaveTransaction[] = [];
          snap.forEach((d) => list.push({ ...(d.data() as LeaveTransaction), id: d.id }));
          list.sort((a, b) => b.date.localeCompare(a.date));
          setLiveLeaveTransactions(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'leave_transactions')
      )
    );

    if (isElevated) {
      unsubs.push(
        onSnapshot(
          collection(db, 'leave_applications'),
          (snap) => {
            const list: LeaveApplication[] = [];
            snap.forEach((d) => list.push({ ...(d.data() as LeaveApplication), id: d.id }));
            list.sort((a, b) => b.startDate.localeCompare(a.startDate));
            setLiveLeaveApplications(list);
          },
          () => {}
        )
      );
    } else {
      let ownLeaves: LeaveApplication[] = [];
      let teamLeaves: LeaveApplication[] = [];
      const syncLeaves = () => {
        const merged = new Map<string, LeaveApplication>();
        for (const l of ownLeaves) merged.set(l.id, l);
        for (const l of teamLeaves) merged.set(l.id, l);
        setLiveLeaveApplications(Array.from(merged.values()).sort((a, b) => b.startDate.localeCompare(a.startDate)));
      };
      unsubs.push(
        onSnapshot(
          query(collection(db, 'leave_applications'), where('applicantUid', '==', uid)),
          (snap) => {
            ownLeaves = snap.docs.map((d) => ({ ...(d.data() as LeaveApplication), id: d.id }));
            syncLeaves();
          },
          () => {}
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'leave_applications'), where('approverUid', '==', uid)),
          (snap) => {
            teamLeaves = snap.docs.map((d) => ({ ...(d.data() as LeaveApplication), id: d.id }));
            syncLeaves();
          },
          () => {}
        )
      );
    }

    if (isElevated || role === 'FINANCE_ADMIN') {
      safeSubscribeCollection<OnboardingProfile>('onboarding_profiles', setLiveOnboardingProfiles);
    }
    if (isElevated) {
      safeSubscribeCollection<OfferRecord>('offers', setLiveOffers);
      safeSubscribeCollection<AssetItem>('assets', setLiveAssets);
      safeSubscribeCollection<ExitRecord>('exits', setLiveExits);
      unsubs.push(
        onSnapshot(
          collection(db, 'users'),
          (snap) => {
            const list: UserAccount[] = [];
            snap.forEach((d) => list.push(d.data() as UserAccount));
            setLiveUsers(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'audit_logs'), orderBy('timestamp', 'desc')),
          (snap) => {
            const list: AuditLog[] = [];
            snap.forEach((d) => list.push({ ...(d.data() as AuditLog), id: d.id }));
            setLiveAuditLogs(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'sync_logs'), orderBy('timestamp', 'desc')),
          (snap) => {
            const list: SyncLog[] = [];
            snap.forEach((d) => list.push({ ...(d.data() as SyncLog), id: d.id }));
            setLiveSyncLogs(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'sync_logs')
        )
      );
    }

    const notifQuery = isElevated
      ? collection(db, 'notifications')
      : query(collection(db, 'notifications'), where('recipientUid', '==', uid));
    unsubs.push(
      onSnapshot(
        notifQuery,
        (snap) => {
          const list: AppNotification[] = [];
          snap.forEach((d) => list.push({ ...(d.data() as AppNotification), id: d.id }));
          setLiveNotifications(list);
        },
        () => {}
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, userAccount, domainRejectedReason, isDemoMode]);

  const effectiveRole: UserRole = isDemoMode ? demoRolePreview : userAccount?.role || 'EMPLOYEE';

  const companySettings = isDemoMode ? demoState.companySettings : liveCompanySettings;
  const workspaces = isDemoMode ? demoState.workspaces : liveWorkspaces;
  const shifts = isDemoMode ? demoState.shifts : liveShifts;
  const departments = isDemoMode ? demoState.departments : liveDepartments;
  const preOnboardingFields = isDemoMode ? demoState.preOnboardingFields : livePreOnboardingFields;
  const assetTypes = isDemoMode ? demoState.assetTypes : liveAssetTypes;
  const users = isDemoMode ? demoState.users : liveUsers;
  const employees = isDemoMode ? demoState.employees : liveEmployees;
  const attendance = isDemoMode ? demoState.attendance : liveAttendance;
  const extraWfhRequests = isDemoMode ? demoState.extraWfhRequests : liveExtraWfh;
  const regularisationRequests = isDemoMode ? demoState.regularisationRequests : liveRegularisations;
  const monthReviews = isDemoMode ? demoState.monthReviews : liveMonthReviews;
  const managerProxies = isDemoMode ? demoState.managerProxies : liveManagerProxies;
  const pcProxies = isDemoMode ? demoState.pcProxies : livePcProxies;

  const scheduleSource = isDemoMode ? demoState.workSchedules : liveSchedules;
  const companySchedule = useMemo(
    () => scheduleSource.find((s) => s.scope === 'COMPANY_DEFAULT') || DEFAULT_COMPANY_SCHEDULE,
    [scheduleSource]
  );
  const employeeOverrides = useMemo(() => {
    const map: Record<string, WorkSchedule> = {};
    for (const s of scheduleSource) {
      if (s.scope === 'EMPLOYEE_OVERRIDE' && s.employeeId) {
        map[s.employeeId] = s;
      }
    }
    return map;
  }, [scheduleSource]);

  const workLocationRecords = isDemoMode ? demoState.workLocationRecords : liveLocationRecords;
  const leaveTypes = isDemoMode ? demoState.leaveTypes : liveLeaveTypes;
  const leaveBalances = isDemoMode ? demoState.leaveBalances : liveLeaveBalances;
  const leaveTransactions = isDemoMode ? demoState.leaveTransactions : liveLeaveTransactions;
  const leaveApplications = isDemoMode ? demoState.leaveApplications : liveLeaveApplications;
  const holidays = isDemoMode ? demoState.holidays : liveHolidays;
  const offers = isDemoMode ? demoState.offers : liveOffers;
  const onboardingProfiles = isDemoMode ? demoState.onboardingProfiles : liveOnboardingProfiles;
  const assets = isDemoMode ? demoState.assets : liveAssets;
  const exits = isDemoMode ? demoState.exits : liveExits;
  const careerMilestones = isDemoMode ? demoState.careerMilestones : liveCareerMilestones;
  const pulsePins = isDemoMode ? demoState.pulsePins : livePulsePins;
  const pulseShares = isDemoMode ? demoState.pulseShares : livePulseShares;
  const notifications = isDemoMode ? demoState.notifications : liveNotifications;
  const auditLogs = isDemoMode ? demoState.auditLogs : liveAuditLogs;
  const syncLogs = isDemoMode ? demoState.syncLogs : liveSyncLogs;

  const currentEmployee = useMemo(() => {
    if (isDemoMode) {
      return (
        demoState.employees.find((e) => e.employeeId === demoEmployeeId) ||
        demoState.employees[0] ||
        null
      );
    }
    if (matchedEmployeeState) return matchedEmployeeState;
    if (userAccount?.employeeId) {
      return liveEmployees.find((e) => e.employeeId === userAccount.employeeId) || null;
    }
    if (userAccount?.email) {
      return liveEmployees.find((e) => e.email.toLowerCase() === userAccount.email.toLowerCase()) || null;
    }
    return null;
  }, [isDemoMode, demoEmployeeId, demoState.employees, matchedEmployeeState, userAccount, liveEmployees]);

  const todayIST = getAuthoritativeIST().dateStr;

  const hasActivePcProxy = useMemo(() => {
    if (!currentEmployee) return false;
    return pcProxies.some(
      (p) =>
        p.active &&
        !p.revokedAt &&
        p.proxyEmployeeId === currentEmployee.employeeId &&
        todayIST >= p.startDate &&
        todayIST <= p.endDate
    );
  }, [currentEmployee, pcProxies, todayIST]);

  const isPcAdmin = effectiveRole === 'HR' || hasActivePcProxy;
  const isFounderAdmin = effectiveRole === 'ADMIN';
  const isFinanceAdmin = effectiveRole === 'FINANCE_ADMIN';
  const canExportExcel = isPcAdmin; // Strictly P&C only across entire app (Section 10)
  const isLeadershipViewer = Boolean(currentEmployee?.isLeadershipViewer || userAccount?.isLeadershipViewer);

  const directReports = useMemo(() => {
    if (!currentEmployee) return [];
    return employees.filter((e) => e.reportingManagerId === currentEmployee.employeeId && e.employmentStatus !== 'Inactive');
  }, [employees, currentEmployee]);

  const isManager = directReports.length > 0;

  // Determine whether current employee can approve for targetEmployeeId (Direct Manager, active Proxy, Leave-Escalation, or P&C/Admin)
  const canApproveForEmployee = useCallback(
    (targetEmployeeId: string): boolean => {
      if (currentEmployee && targetEmployeeId === currentEmployee.employeeId) {
        return isFounderAdmin && !currentEmployee.reportingManagerId;
      }
      if (isFounderAdmin || isPcAdmin) return true;
      if (!currentEmployee) return false;

      const target = employees.find((e) => e.employeeId === targetEmployeeId);
      if (!target || !target.reportingManagerId) return false;
      if (target.reportingManagerId === currentEmployee.employeeId) return true;

      // Active ManagerProxy for the target's direct manager
      const activeProxy = managerProxies.find(
        (p) =>
          p.active &&
          p.managerEmployeeId === target.reportingManagerId &&
          p.proxyEmployeeId === currentEmployee.employeeId &&
          todayIST >= p.startDate &&
          todayIST <= p.endDate
      );
      if (activeProxy) return true;

      // Upward escalation: if direct manager is on approved leave today with no active proxy -> escalate to manager's manager
      const mgrOnLeaveToday = leaveApplications.some(
        (l) =>
          l.employeeId === target.reportingManagerId &&
          l.status === 'Approved' &&
          todayIST >= l.startDate &&
          todayIST <= l.endDate
      );
      const mgrHasAnyProxyToday = managerProxies.some(
        (p) =>
          p.active &&
          p.managerEmployeeId === target.reportingManagerId &&
          todayIST >= p.startDate &&
          todayIST <= p.endDate
      );
      if (mgrOnLeaveToday && !mgrHasAnyProxyToday) {
        const mgrEmp = employees.find((e) => e.employeeId === target.reportingManagerId);
        if (mgrEmp?.reportingManagerId === currentEmployee.employeeId) return true;
      }

      return false;
    },
    [currentEmployee, isFounderAdmin, isPcAdmin, employees, managerProxies, leaveApplications, todayIST]
  );

  const canApproveLeaveFor = useCallback(
    (app: LeaveApplication): boolean => {
      if (canApproveForEmployee(app.employeeId)) return true;
      if (currentEmployee && app.approverEmployeeId === currentEmployee.employeeId && app.employeeId !== currentEmployee.employeeId) {
        return true;
      }
      return false;
    },
    [canApproveForEmployee, currentEmployee]
  );

  const canManageEmployeeLocation = useCallback(
    (targetEmployeeId: string): boolean => {
      return canApproveForEmployee(targetEmployeeId);
    },
    [canApproveForEmployee]
  );

  const setDemoEmployeeId = useCallback(
    (empId: string) => {
      setDemoEmployeeIdState(empId);
      const matchedUser = demoState.users.find((u) => u.employeeId === empId);
      if (matchedUser) {
        setDemoRolePreviewState(matchedUser.role);
      }
    },
    [demoState.users]
  );

  const setDemoRolePreview = useCallback(
    (role: UserRole) => {
      setDemoRolePreviewState(role);
      const currentDemoUser = demoState.users.find((u) => u.employeeId === demoEmployeeId);
      if (!currentDemoUser || currentDemoUser.role !== role) {
        if (role === 'ADMIN') setDemoEmployeeIdState('EMP001');
        else if (role === 'HR') setDemoEmployeeIdState('EMP028');
        else if (role === 'FINANCE_ADMIN') setDemoEmployeeIdState('EMP018');
        else setDemoEmployeeIdState('EMP007');
      }
    },
    [demoState.users, demoEmployeeId]
  );

  // Automatic accrual check for elevated role
  useEffect(() => {
    if (
      !isDemoMode &&
      firebaseUser &&
      userAccount &&
      (userAccount.role === 'ADMIN' || userAccount.role === 'HR') &&
      liveEmployees.length > 0 &&
      !accrualAutoCheckedRef.current
    ) {
      accrualAutoCheckedRef.current = true;
      void runCompanyAccrualEngine({
        employees: liveEmployees,
        leaveBalances: liveLeaveBalances,
        existingTransactions: liveLeaveTransactions,
        leaveTypes: liveLeaveTypes,
        companySettings: liveCompanySettings,
        actor: { uid: firebaseUser.uid, email: firebaseUser.email || '' },
      });
    }
  }, [
    isDemoMode,
    firebaseUser,
    userAccount,
    liveEmployees,
    liveLeaveBalances,
    liveLeaveTransactions,
    liveLeaveTypes,
    liveCompanySettings,
  ]);

  const signInWithGoogle = useCallback(async () => {
    setDomainRejectedReason(null);
    await signInWithPopup(auth, googleProvider);
  }, []);

  const logout = useCallback(async () => {
    if (firebaseUser && userAccount) {
      try {
        await recordAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: userAccount.email,
          action: 'USER_LOGOUT',
          targetCollection: 'users',
          targetId: firebaseUser.uid,
          details: 'User signed out.',
        });
      } catch {
        // ignore
      }
    }
    setIsDemoMode(false);
    setPreOnboardingGuestId(null);
    accrualAutoCheckedRef.current = false;
    await signOut(auth);
  }, [firebaseUser, userAccount]);

  const setDemoMode = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        setDemoState(createInitialDemoState());
        setDemoEmployeeIdState('EMP001');
        setDemoRolePreviewState('ADMIN');
        addToast({
          type: 'info',
          title: 'AgResearch Labs Sandbox Active',
          message: 'Switch across Founder, Bhavesh (P&C), Harsha (Finance), Managers, Farm & Hybrid staff.',
        });
      }
      setIsDemoMode(enabled);
    },
    [addToast]
  );

  const logExportAudit = useCallback(
    (details: string) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          auditLogs: [
            {
              id: `audit-exp-${Date.now()}`,
              actorUid: currentEmployee?.uid || 'demo',
              actorEmail: currentEmployee?.email || 'bhavesh@agresearchlabs.com',
              action: 'EXCEL_EXPORT',
              targetCollection: 'exports',
              targetId: getTodayIST(),
              details,
              timestamp: new Date().toISOString(),
            },
            ...prev.auditLogs,
          ],
        }));
      } else if (firebaseUser && userAccount) {
        void recordAuditLog({
          actorUid: firebaseUser.uid,
          actorEmail: userAccount.email,
          action: 'EXCEL_EXPORT',
          targetCollection: 'exports',
          targetId: getTodayIST(),
          details,
        });
      }
    },
    [isDemoMode, currentEmployee, firebaseUser, userAccount]
  );

  const submitDailyPatchCheckIn = useCallback(
    async (workLocation: 'WFO' | 'WFH' | 'ON_SITE', isSwitchWithinWindow = false) => {
      if (!currentEmployee) return;
      const freshClock = await fetchServerISTClock();
      const clock = freshClock
        ? { dateStr: freshClock.dateStr, timeStr: freshClock.timeStr, epochMs: freshClock.epochMs }
        : getAuthoritativeIST();

      if (freshClock?.epochMs) {
        setServerOffsetMs(freshClock.epochMs - Date.now());
      }

      const { workspace, shift } = resolveEmployeeWorkspaceAndShift(currentEmployee, workspaces, shifts);
      const scheduledLocation = resolveScheduledWorkLocation(
        clock.dateStr,
        companySchedule,
        employeeOverrides[currentEmployee.employeeId],
        holidays,
        workspace,
        shift
      );

      if (isDemoMode) {
        const docId = `${currentEmployee.employeeId}_${clock.dateStr}`;
        setDemoState((prev) => {
          const attEntry: AttendanceRecord = {
            id: docId,
            employeeId: currentEmployee.employeeId,
            employeeName: currentEmployee.fullName,
            department: currentEmployee.department,
            ownerUid: currentEmployee.uid,
            managerUid: currentEmployee.managerUid,
            date: clock.dateStr,
            checkIn: clock.timeStr,
            checkInEpochMs: clock.epochMs,
            status: 'Present',
            workLocation,
            workspaceId: workspace?.id || currentEmployee.workspaceId,
            shiftId: shift?.id || currentEmployee.shiftId,
            shiftName: shift?.name || 'Standard',
            source: 'Daily Patch',
            attendanceSource: 'app',
          };
          const locEntry: WorkLocationRecord = {
            id: docId,
            employeeId: currentEmployee.employeeId,
            employeeName: currentEmployee.fullName,
            ownerUid: currentEmployee.uid,
            managerUid: currentEmployee.managerUid,
            date: clock.dateStr,
            scheduledLocation,
            actualLocation: workLocation,
            isException: false,
            updatedBy: currentEmployee.fullName,
            updatedAt: new Date().toISOString(),
          };
          return {
            ...prev,
            attendance: prev.attendance.some((a) => a.employeeId === currentEmployee.employeeId && a.date === clock.dateStr)
              ? prev.attendance.map((a) => (a.employeeId === currentEmployee.employeeId && a.date === clock.dateStr ? attEntry : a))
              : [attEntry, ...prev.attendance],
            workLocationRecords: prev.workLocationRecords.some((l) => l.employeeId === currentEmployee.employeeId && l.date === clock.dateStr)
              ? prev.workLocationRecords.map((l) => (l.employeeId === currentEmployee.employeeId && l.date === clock.dateStr ? locEntry : l))
              : [locEntry, ...prev.workLocationRecords],
            auditLogs: [
              {
                id: `audit-dp-${Date.now()}`,
                actorUid: currentEmployee.uid || 'demo',
                actorEmail: currentEmployee.email,
                action: isSwitchWithinWindow ? 'DAILY_PATCH_SWITCHED' : 'DAILY_PATCH_CHECK_IN',
                targetCollection: 'attendance',
                targetId: docId,
                details: `${currentEmployee.fullName} ${isSwitchWithinWindow ? 'switched to' : 'checked in as'} ${workLocation} at ${clock.timeStr} IST.`,
                timestamp: new Date().toISOString(),
              },
              ...prev.auditLogs,
            ],
          };
        });
        addToast({
          type: 'success',
          title: isSwitchWithinWindow ? `Switched to ${workLocation}` : `Checked in: ${workLocation}`,
          message: `${clock.timeStr} IST recorded.`,
        });
        return;
      }

      if (!firebaseUser || !userAccount) return;
      await submitDailyPatchCheckInRecord({
        employee: currentEmployee,
        dateStr: clock.dateStr,
        checkInTime: clock.timeStr,
        checkInEpochMs: clock.epochMs,
        workLocation,
        scheduledLocation,
        workspaceId: workspace?.id || currentEmployee.workspaceId,
        shiftId: shift?.id || currentEmployee.shiftId,
        shiftName: shift?.name || 'Standard',
        isSwitchWithinWindow,
        actor: {
          uid: firebaseUser.uid,
          email: userAccount.email,
          displayName: currentEmployee.fullName,
        },
      });
      addToast({
        type: 'success',
        title: isSwitchWithinWindow ? `Switched to ${workLocation}` : `Checked in: ${workLocation}`,
        message: `${clock.timeStr} IST recorded.`,
      });
    },
    [currentEmployee, workspaces, shifts, companySchedule, employeeOverrides, holidays, isDemoMode, firebaseUser, userAccount, getAuthoritativeIST, addToast]
  );

  const submitExtraWfhRequest = useCallback(
    async (dateStr: string, reason: string) => {
      if (!currentEmployee) return;
      const mgr = employees.find((e) => e.employeeId === currentEmployee.reportingManagerId);
      const req: ExtraWfhRequest = {
        id: `EW-${Date.now().toString().slice(-6)}`,
        employeeId: currentEmployee.employeeId,
        employeeName: currentEmployee.fullName,
        department: currentEmployee.department,
        month: dateStr.slice(0, 7),
        date: dateStr,
        reason: reason.trim(),
        approverEmployeeId: mgr?.employeeId,
        approverName: mgr?.fullName,
        status: 'Pending',
      };
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          extraWfhRequests: [req, ...prev.extraWfhRequests],
        }));
      } else if (firebaseUser && userAccount) {
        await saveExtraWfhRequestDoc(req, { uid: firebaseUser.uid, email: userAccount.email, displayName: currentEmployee.fullName });
      }
      addToast({ type: 'success', title: 'Extra WFH Request Submitted', message: `${dateStr} sent to ${mgr?.fullName || 'Manager'}.` });
    },
    [currentEmployee, employees, isDemoMode, firebaseUser, userAccount, addToast]
  );

  const reviewExtraWfhRequest = useCallback(
    async (req: ExtraWfhRequest, status: 'Approved' | 'Rejected', note?: string) => {
      const reviewerName = currentEmployee?.fullName || userAccount?.displayName || 'Reviewer';
      const updated: ExtraWfhRequest = { ...req, status, reviewerName, reviewNote: note };
      const emp = employees.find((e) => e.employeeId === req.employeeId);

      if (isDemoMode) {
        setDemoState((prev) => {
          let nextLocs = prev.workLocationRecords;
          if (status === 'Approved' && emp) {
            const locId = `${req.employeeId}_${req.date}`;
            const entry: WorkLocationRecord = {
              id: locId,
              employeeId: req.employeeId,
              employeeName: req.employeeName,
              ownerUid: emp.uid,
              managerUid: emp.managerUid,
              date: req.date,
              scheduledLocation: 'WFO',
              actualLocation: 'WFH',
              isException: true,
              exceptionReason: `Approved Extra WFH: ${req.reason}`,
              updatedBy: reviewerName,
              updatedAt: new Date().toISOString(),
            };
            nextLocs = nextLocs.some((l) => l.employeeId === req.employeeId && l.date === req.date)
              ? nextLocs.map((l) => (l.employeeId === req.employeeId && l.date === req.date ? entry : l))
              : [entry, ...nextLocs];
          }
          return {
            ...prev,
            extraWfhRequests: prev.extraWfhRequests.map((r) => (r.id === req.id ? updated : r)),
            workLocationRecords: nextLocs,
          };
        });
      } else if (firebaseUser && userAccount) {
        await saveExtraWfhRequestDoc(updated, { uid: firebaseUser.uid, email: userAccount.email, displayName: reviewerName });
        if (status === 'Approved' && emp) {
          await saveWorkLocationRecord(
            {
              employeeId: req.employeeId,
              employeeName: req.employeeName,
              ownerUid: emp.uid,
              managerUid: emp.managerUid,
              date: req.date,
              scheduledLocation: 'WFO',
              actualLocation: 'WFH',
              isException: true,
              exceptionReason: `Approved Extra WFH: ${req.reason}`,
            },
            { uid: firebaseUser.uid, email: userAccount.email, displayName: reviewerName }
          );
        }
      }
      addToast({ type: status === 'Approved' ? 'success' : 'info', title: `Extra WFH ${status}` });
    },
    [currentEmployee, userAccount, employees, isDemoMode, firebaseUser, addToast]
  );

  const submitRegularisationRequest = useCallback(
    async (dateStr: string, requestedLocation: 'WFO' | 'WFH' | 'ON_SITE', reason: string) => {
      if (!currentEmployee) return;
      const mgr = employees.find((e) => e.employeeId === currentEmployee.reportingManagerId);
      const req: RegularisationRequest = {
        id: `REG-${Date.now().toString().slice(-6)}`,
        employeeId: currentEmployee.employeeId,
        employeeName: currentEmployee.fullName,
        department: currentEmployee.department,
        month: dateStr.slice(0, 7),
        date: dateStr,
        requestedLocation,
        reason: reason.trim(),
        approverEmployeeId: mgr?.employeeId,
        approverName: mgr?.fullName,
        status: 'Pending',
      };
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          regularisationRequests: [req, ...prev.regularisationRequests],
        }));
      } else if (firebaseUser && userAccount) {
        await saveRegularisationRequestDoc(req, { uid: firebaseUser.uid, email: userAccount.email, displayName: currentEmployee.fullName });
      }
      addToast({ type: 'success', title: 'Regularisation Requested', message: `${dateStr} (${requestedLocation}) sent for approval.` });
    },
    [currentEmployee, employees, isDemoMode, firebaseUser, userAccount, addToast]
  );

  const reviewRegularisationRequest = useCallback(
    async (req: RegularisationRequest, status: 'Approved' | 'Rejected', note?: string) => {
      const reviewerName = currentEmployee?.fullName || userAccount?.displayName || 'Reviewer';
      const updated: RegularisationRequest = { ...req, status, reviewerName, reviewNote: note };
      const emp = employees.find((e) => e.employeeId === req.employeeId);

      if (isDemoMode) {
        setDemoState((prev) => {
          let nextAtt = prev.attendance;
          let nextLocs = prev.workLocationRecords;
          if (status === 'Approved' && emp) {
            const docId = `${req.employeeId}_${req.date}`;
            const attEntry: AttendanceRecord = {
              id: docId,
              employeeId: req.employeeId,
              employeeName: req.employeeName,
              department: req.department,
              ownerUid: emp.uid,
              managerUid: emp.managerUid,
              date: req.date,
              checkIn: '10:00',
              status: 'Present',
              workLocation: req.requestedLocation,
              workspaceId: emp.workspaceId,
              shiftId: emp.shiftId,
              source: 'Regularisation',
              attendanceSource: 'manual',
              regularised: true,
              adjustedBy: reviewerName,
            };
            nextAtt = nextAtt.some((a) => a.employeeId === req.employeeId && a.date === req.date)
              ? nextAtt.map((a) => (a.employeeId === req.employeeId && a.date === req.date ? attEntry : a))
              : [attEntry, ...nextAtt];

            const locEntry: WorkLocationRecord = {
              id: docId,
              employeeId: req.employeeId,
              employeeName: req.employeeName,
              ownerUid: emp.uid,
              managerUid: emp.managerUid,
              date: req.date,
              scheduledLocation: 'WFO',
              actualLocation: req.requestedLocation,
              isException: false,
              updatedBy: reviewerName,
              updatedAt: new Date().toISOString(),
            };
            nextLocs = nextLocs.some((l) => l.employeeId === req.employeeId && l.date === req.date)
              ? nextLocs.map((l) => (l.employeeId === req.employeeId && l.date === req.date ? locEntry : l))
              : [locEntry, ...nextLocs];
          }
          return {
            ...prev,
            regularisationRequests: prev.regularisationRequests.map((r) => (r.id === req.id ? updated : r)),
            attendance: nextAtt,
            workLocationRecords: nextLocs,
          };
        });
      } else if (firebaseUser && userAccount) {
        await saveRegularisationRequestDoc(updated, { uid: firebaseUser.uid, email: userAccount.email, displayName: reviewerName });
        if (status === 'Approved' && emp) {
          await saveManualAttendanceAdjustment({
            record: {
              employeeId: req.employeeId,
              employeeName: req.employeeName,
              department: req.department,
              ownerUid: emp.uid,
              managerUid: emp.managerUid,
              date: req.date,
              checkIn: '10:00',
              status: 'Present',
              workLocation: req.requestedLocation,
              workspaceId: emp.workspaceId,
              shiftId: emp.shiftId,
              source: 'Regularisation',
              attendanceSource: 'manual',
              regularised: true,
              adjustmentReason: req.reason,
            },
            actor: { uid: firebaseUser.uid, email: userAccount.email, displayName: reviewerName },
          });
          await saveWorkLocationRecord(
            {
              employeeId: req.employeeId,
              employeeName: req.employeeName,
              ownerUid: emp.uid,
              managerUid: emp.managerUid,
              date: req.date,
              scheduledLocation: 'WFO',
              actualLocation: req.requestedLocation,
              isException: false,
            },
            { uid: firebaseUser.uid, email: userAccount.email, displayName: reviewerName }
          );
        }
      }
      addToast({ type: status === 'Approved' ? 'success' : 'info', title: `Regularisation ${status}` });
    },
    [currentEmployee, userAccount, employees, isDemoMode, firebaseUser, addToast]
  );

  const toggleMonthReviewLock = useCallback(
    async (month: string, locked: boolean, notes?: string) => {
      const rev: ReviewedMonth = {
        month,
        locked,
        reviewedBy: currentEmployee?.fullName || userAccount?.displayName || 'P&C',
        reviewedAt: getAuthoritativeIST().dateStr,
        notes,
      };
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          monthReviews: [...prev.monthReviews.filter((m) => m.month !== month), rev],
        }));
      } else if (firebaseUser && userAccount) {
        await saveMonthReviewDoc(rev, { uid: firebaseUser.uid, email: userAccount.email });
      }
      addToast({ type: 'success', title: locked ? `${month} Marked Reviewed & Locked` : `${month} Unlocked` });
    },
    [currentEmployee, userAccount, getAuthoritativeIST, isDemoMode, firebaseUser, addToast]
  );

  const saveEmployee = useCallback(
    async (employee: Employee, isNew: boolean) => {
      if (isDemoMode) {
        setDemoState((prev) => {
          const exists = prev.employees.some((e) => e.employeeId === employee.employeeId);
          const nextEmployees = exists
            ? prev.employees.map((e) => (e.employeeId === employee.employeeId ? employee : e))
            : [...prev.employees, employee];
          const nextBalances = { ...prev.leaveBalances };
          if (!nextBalances[employee.employeeId]) {
            nextBalances[employee.employeeId] = {
              employeeId: employee.employeeId,
              sickCredited: 1,
              sickUsed: 0,
              sickAvailable: 1,
              earnedCredited: 1.5,
              earnedUsed: 0,
              earnedAvailable: 1.5,
              compOffAvailable: 0,
              unpaidUsed: 0,
              specialLeaveUsed: {},
            };
          }
          return { ...prev, employees: nextEmployees, leaveBalances: nextBalances };
        });
        addToast({ type: 'success', title: isNew ? 'Employee Added' : 'Employee Updated' });
        return;
      }
      if (!firebaseUser) return;
      await saveEmployeeRecord(employee, isNew, { uid: firebaseUser.uid, email: firebaseUser.email || '' });
      addToast({ type: 'success', title: isNew ? 'Employee Added' : 'Employee Updated' });
    },
    [isDemoMode, firebaseUser, addToast]
  );

  const moveEmployeeHierarchy = useCallback(
    async (params: {
      employeeId: string;
      newManagerId?: string;
      newDepartment?: string;
      mode: 'WITH_TEAM' | 'ALONE';
      replacementManagerIdForReports?: string;
    }) => {
      const target = employees.find((e) => e.employeeId === params.employeeId);
      if (!target) return;
      const newMgr = params.newManagerId ? employees.find((e) => e.employeeId === params.newManagerId) : undefined;
      const replacementMgr = params.replacementManagerIdForReports
        ? employees.find((e) => e.employeeId === params.replacementManagerIdForReports)
        : undefined;

      const updatedTarget: Employee = {
        ...target,
        reportingManagerId: newMgr?.employeeId,
        reportingManager: newMgr?.fullName,
        managerUid: newMgr?.uid,
        department: params.newDepartment || target.department,
      };

      const milestone: CareerMilestone = {
        id: `CM-${Date.now()}`,
        employeeId: target.employeeId,
        date: getAuthoritativeIST().dateStr,
        title: 'Reporting / Team Update',
        detail: `${newMgr ? `Reports to ${newMgr.fullName}` : 'Founder level'}${params.newDepartment ? ` · ${params.newDepartment}` : ''}`,
        category: 'manager_change',
      };

      const affectedReports =
        params.mode === 'ALONE' && replacementMgr
          ? employees.filter((e) => e.reportingManagerId === target.employeeId)
          : [];

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          employees: prev.employees.map((e) => {
            if (e.employeeId === updatedTarget.employeeId) return updatedTarget;
            if (params.mode === 'ALONE' && replacementMgr && e.reportingManagerId === target.employeeId) {
              return {
                ...e,
                reportingManagerId: replacementMgr.employeeId,
                reportingManager: replacementMgr.fullName,
                managerUid: replacementMgr.uid,
              };
            }
            return e;
          }),
          // Immediately re-route pending leave approvals of moved reports
          leaveApplications: prev.leaveApplications.map((l) => {
            if (l.status !== 'Pending') return l;
            if (params.mode === 'ALONE' && replacementMgr && affectedReports.some((r) => r.employeeId === l.employeeId)) {
              return {
                ...l,
                approverEmployeeId: replacementMgr.employeeId,
                approverName: replacementMgr.fullName,
                approverUid: replacementMgr.uid,
              };
            }
            return l;
          }),
          careerMilestones: [milestone, ...prev.careerMilestones],
        }));
      } else if (firebaseUser && userAccount) {
        await saveEmployeeRecord(updatedTarget, false, { uid: firebaseUser.uid, email: userAccount.email });
        for (const r of affectedReports) {
          if (replacementMgr) {
            await saveEmployeeRecord(
              {
                ...r,
                reportingManagerId: replacementMgr.employeeId,
                reportingManager: replacementMgr.fullName,
                managerUid: replacementMgr.uid,
              },
              false,
              { uid: firebaseUser.uid, email: userAccount.email }
            );
          }
        }
        await saveCareerMilestoneDoc(milestone);
      }

      addToast({ type: 'success', title: `Moved ${target.fullName} in The Roots` });
    },
    [employees, getAuthoritativeIST, isDemoMode, firebaseUser, userAccount, addToast]
  );

  const adjustAttendance = useCallback(
    async (record: AttendanceRecord) => {
      if (isDemoMode) {
        setDemoState((prev) => {
          const id = `${record.employeeId}_${record.date}`;
          const updated: AttendanceRecord = { ...record, id, source: 'Manual Adjustment', attendanceSource: 'manual', adjustedBy: currentEmployee?.fullName || 'Reviewer' };
          const exists = prev.attendance.some((a) => a.employeeId === record.employeeId && a.date === record.date);
          return {
            ...prev,
            attendance: exists
              ? prev.attendance.map((a) => (a.employeeId === record.employeeId && a.date === record.date ? updated : a))
              : [updated, ...prev.attendance],
          };
        });
        addToast({ type: 'success', title: 'Attendance Adjusted' });
        return;
      }
      if (!firebaseUser || !userAccount) return;
      await saveManualAttendanceAdjustment({
        record,
        actor: { uid: firebaseUser.uid, email: userAccount.email, displayName: userAccount.displayName },
      });
      addToast({ type: 'success', title: 'Attendance Adjusted' });
    },
    [isDemoMode, currentEmployee, firebaseUser, userAccount, addToast]
  );

  const saveSchedule = useCallback(
    async (schedule: WorkSchedule, scheduleId: string) => {
      if (isDemoMode) {
        setDemoState((prev) => {
          const exists = prev.workSchedules.some((s) => s.id === scheduleId || (s.scope === schedule.scope && s.employeeId === schedule.employeeId));
          const next = exists
            ? prev.workSchedules.map((s) => (s.id === scheduleId || (s.scope === schedule.scope && s.employeeId === schedule.employeeId) ? { ...schedule, id: scheduleId } : s))
            : [...prev.workSchedules, { ...schedule, id: scheduleId }];
          return { ...prev, workSchedules: next };
        });
        addToast({ type: 'success', title: 'Work Schedule Saved' });
        return;
      }
      if (!firebaseUser || !userAccount) return;
      await saveWorkScheduleConfig(schedule, scheduleId, { uid: firebaseUser.uid, email: userAccount.email, displayName: userAccount.displayName });
      addToast({ type: 'success', title: 'Work Schedule Saved' });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  const saveLocationException = useCallback(
    async (record: WorkLocationRecord) => {
      if (isDemoMode) {
        setDemoState((prev) => {
          const id = `${record.employeeId}_${record.date}`;
          const exists = prev.workLocationRecords.some((r) => r.employeeId === record.employeeId && r.date === record.date);
          const nextRecord = { ...record, id, updatedAt: new Date().toISOString() };
          return {
            ...prev,
            workLocationRecords: exists
              ? prev.workLocationRecords.map((r) => (r.employeeId === record.employeeId && r.date === record.date ? nextRecord : r))
              : [nextRecord, ...prev.workLocationRecords],
          };
        });
        addToast({ type: 'success', title: 'Work Location Updated' });
        return;
      }
      if (!firebaseUser || !userAccount) return;
      await saveWorkLocationRecord(record, { uid: firebaseUser.uid, email: userAccount.email, displayName: userAccount.displayName });
      addToast({ type: 'success', title: 'Work Location Updated' });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  const saveWorkspace = useCallback(
    async (ws: Workspace) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          workspaces: prev.workspaces.some((w) => w.id === ws.id) ? prev.workspaces.map((w) => (w.id === ws.id ? ws : w)) : [...prev.workspaces, ws],
        }));
      } else if (firebaseUser && userAccount) {
        await saveWorkspaceDoc(ws, { uid: firebaseUser.uid, email: userAccount.email });
      }
      addToast({ type: 'success', title: `Workspace "${ws.name}" Saved` });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  const saveShift = useCallback(
    async (shift: ShiftConfig) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          shifts: prev.shifts.some((s) => s.id === shift.id) ? prev.shifts.map((s) => (s.id === shift.id ? shift : s)) : [...prev.shifts, shift],
        }));
      } else if (firebaseUser && userAccount) {
        await saveShiftDoc(shift, { uid: firebaseUser.uid, email: userAccount.email });
      }
      addToast({ type: 'success', title: `Shift "${shift.name}" Saved` });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  const saveDepartment = useCallback(
    async (dept: DepartmentConfig) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          departments: prev.departments.some((d) => d.id === dept.id) ? prev.departments.map((d) => (d.id === dept.id ? dept : d)) : [...prev.departments, dept],
        }));
      } else if (firebaseUser && userAccount) {
        await saveDepartmentDoc(dept, { uid: firebaseUser.uid, email: userAccount.email });
      }
      addToast({ type: 'success', title: `Department "${dept.name}" Saved` });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  const saveManagerProxy = useCallback(
    async (proxy: ManagerProxy) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          managerProxies: prev.managerProxies.some((p) => p.id === proxy.id)
            ? prev.managerProxies.map((p) => (p.id === proxy.id ? proxy : p))
            : [proxy, ...prev.managerProxies],
        }));
      } else if (firebaseUser && userAccount) {
        await saveManagerProxyDoc(proxy, { uid: firebaseUser.uid, email: userAccount.email });
      }
      addToast({ type: 'success', title: proxy.active ? 'Manager Proxy Set' : 'Manager Proxy Removed' });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  const savePcProxy = useCallback(
    async (proxy: PcProxy) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          pcProxies: prev.pcProxies.some((p) => p.id === proxy.id)
            ? prev.pcProxies.map((p) => (p.id === proxy.id ? proxy : p))
            : [proxy, ...prev.pcProxies],
        }));
      } else if (firebaseUser && userAccount) {
        await savePcProxyDoc(proxy, { uid: firebaseUser.uid, email: userAccount.email });
      }
      addToast({ type: 'success', title: proxy.active ? 'P&C Proxy Assigned' : 'P&C Proxy Revoked' });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  const applyLeave = useCallback(
    async (input: Omit<LeaveApplication, 'id' | 'status' | 'appliedAt' | 'updatedAt'>) => {
      if (isDemoMode) {
        const newApp: LeaveApplication = {
          ...input,
          id: `APP-DEMO-${Date.now().toString().slice(-4)}`,
          status: 'Pending',
          appliedAt: getTodayIST(),
        };
        setDemoState((prev) => ({
          ...prev,
          leaveApplications: [newApp, ...prev.leaveApplications],
          notifications: [
            {
              id: `notif-${Date.now()}`,
              recipientRole: 'HR',
              title: 'New Leave Application',
              message: `${input.employeeName} applied for ${input.workingDays}d ${input.leaveCode}.`,
              category: 'leave',
              read: false,
              link: '/leave',
              createdAt: new Date().toISOString(),
            },
            ...prev.notifications,
          ],
        }));
        addToast({ type: 'success', title: 'Leave Request Submitted' });
        return;
      }
      if (!firebaseUser || !userAccount) return;
      await submitLeaveApplication(input, { uid: firebaseUser.uid, email: userAccount.email });
      addToast({ type: 'success', title: 'Leave Request Submitted' });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  const approveLeave = useCallback(
    async (application: LeaveApplication, reviewNote?: string) => {
      const emp = employees.find((e) => e.employeeId === application.employeeId);
      if (!emp) throw new Error('Employee record not found.');
      const { workspace, shift } = resolveEmployeeWorkspaceAndShift(emp, workspaces, shifts);

      if (isDemoMode) {
        const reviewerDisplayName = currentEmployee?.fullName || 'Reviewer';
        const reviewerUid = currentEmployee?.uid || 'demo';
        setDemoState((prev) => {
          const bal = prev.leaveBalances[application.employeeId] || {
            employeeId: application.employeeId,
            sickCredited: 0,
            sickUsed: 0,
            sickAvailable: 0,
            earnedCredited: 0,
            earnedUsed: 0,
            earnedAvailable: 0,
            compOffAvailable: 0,
            unpaidUsed: 0,
            specialLeaveUsed: {},
          };
          const pool = getLeavePoolBucket(application.leaveCode);
          let nextAvail = 0;
          const nextBal: LeaveBalance = { ...bal };
          if (pool === 'SC') {
            if (bal.sickAvailable < application.workingDays) throw new Error('Insufficient S/C balance.');
            nextAvail = roundHalfUnit(bal.sickAvailable - application.workingDays);
            nextBal.sickUsed = roundHalfUnit(bal.sickUsed + application.workingDays);
            nextBal.sickAvailable = nextAvail;
          } else if (pool === 'EL') {
            if (bal.earnedAvailable < application.workingDays) throw new Error('Insufficient EL balance.');
            nextAvail = roundHalfUnit(bal.earnedAvailable - application.workingDays);
            nextBal.earnedUsed = roundHalfUnit(bal.earnedUsed + application.workingDays);
            nextBal.earnedAvailable = nextAvail;
          } else if (pool === 'COMP_OFF') {
            const avail = bal.compOffAvailable ?? 0;
            if (avail < application.workingDays) throw new Error('Insufficient Comp Off balance.');
            nextAvail = roundHalfUnit(avail - application.workingDays);
            nextBal.compOffAvailable = nextAvail;
          } else if (pool === 'UNPAID') {
            nextBal.unpaidUsed = roundHalfUnit((bal.unpaidUsed ?? 0) + application.workingDays);
            nextAvail = nextBal.unpaidUsed;
          } else {
            const map = { ...(bal.specialLeaveUsed || {}) };
            map[application.leaveCode] = roundHalfUnit((map[application.leaveCode] ?? 0) + application.workingDays);
            nextBal.specialLeaveUsed = map;
            nextAvail = map[application.leaveCode];
          }

          const dates = getApplicableWorkingDates(
            application.startDate,
            application.endDate,
            prev.holidays,
            shift?.weeklyOffDays || companySchedule.weeklyOffDays,
            emp.workspaceId
          );
          let nextAttendance = [...prev.attendance];
          let nextLocations = [...prev.workLocationRecords];
          for (const d of dates) {
            const attId = `${application.employeeId}_${d}`;
            const attEntry: AttendanceRecord = {
              id: attId,
              employeeId: application.employeeId,
              employeeName: emp.fullName,
              department: emp.department,
              ownerUid: emp.uid,
              managerUid: emp.managerUid,
              date: d,
              status: application.durationType === 'Half Day' ? 'Half Day' : 'On Leave',
              workLocation: 'Leave',
              workspaceId: emp.workspaceId,
              shiftId: emp.shiftId,
              source: 'Leave System',
              attendanceSource: 'app',
            };
            nextAttendance = nextAttendance.some((a) => a.employeeId === application.employeeId && a.date === d)
              ? nextAttendance.map((a) => (a.employeeId === application.employeeId && a.date === d ? attEntry : a))
              : [attEntry, ...nextAttendance];

            const locEntry: WorkLocationRecord = {
              id: attId,
              employeeId: application.employeeId,
              employeeName: emp.fullName,
              ownerUid: emp.uid,
              managerUid: emp.managerUid,
              date: d,
              scheduledLocation: resolveScheduledWorkLocation(d, companySchedule, employeeOverrides[emp.employeeId], prev.holidays, workspace, shift),
              actualLocation: 'Leave',
              isException: false,
              updatedBy: reviewerDisplayName,
              updatedAt: new Date().toISOString(),
            };
            nextLocations = nextLocations.some((l) => l.employeeId === application.employeeId && l.date === d)
              ? nextLocations.map((l) => (l.employeeId === application.employeeId && l.date === d ? locEntry : l))
              : [locEntry, ...nextLocations];
          }

          return {
            ...prev,
            leaveApplications: prev.leaveApplications.map((a) =>
              a.id === application.id ? { ...a, status: 'Approved', reviewerUid, reviewerName: reviewerDisplayName, reviewNote } : a
            ),
            leaveBalances: { ...prev.leaveBalances, [application.employeeId]: nextBal },
            leaveTransactions: [
              {
                id: `deduct_${application.id}`,
                employeeId: application.employeeId,
                ownerUid: emp.uid,
                managerUid: emp.managerUid,
                leaveCode: application.leaveCode,
                txType: 'Leave Deduction',
                credits: 0,
                debits: application.workingDays,
                balanceAfter: nextAvail,
                date: application.startDate,
                periodKey: `deduct_${application.id}`,
                description: `Approved ${application.leaveCode} (${application.startDate} to ${application.endDate}) by ${reviewerDisplayName}`,
                actorUid: reviewerUid,
                createdAt: new Date().toISOString(),
              },
              ...prev.leaveTransactions,
            ],
            attendance: nextAttendance,
            workLocationRecords: nextLocations,
          };
        });
        addToast({ type: 'success', title: `Approved by ${currentEmployee?.fullName || 'Reviewer'}` });
        return;
      }

      if (!firebaseUser || !userAccount) return;
      await approveLeaveApplication({
        application,
        employee: emp,
        holidays,
        companySchedule,
        employeeSchedule: employeeOverrides[emp.employeeId],
        workspace,
        shift,
        reviewNote,
        actor: {
          uid: firebaseUser.uid,
          email: userAccount.email,
          displayName: currentEmployee?.fullName || userAccount.displayName,
        },
      });
      addToast({ type: 'success', title: 'Leave Approved & Balance Updated' });
    },
    [employees, workspaces, shifts, isDemoMode, currentEmployee, companySchedule, employeeOverrides, holidays, firebaseUser, userAccount, addToast]
  );

  const rejectLeave = useCallback(
    async (application: LeaveApplication, reviewNote: string) => {
      if (isDemoMode) {
        const reviewerDisplayName = currentEmployee?.fullName || 'Reviewer';
        const reviewerUid = currentEmployee?.uid || 'demo';
        setDemoState((prev) => ({
          ...prev,
          leaveApplications: prev.leaveApplications.map((a) =>
            a.id === application.id ? { ...a, status: 'Rejected', reviewerUid, reviewerName: reviewerDisplayName, reviewNote } : a
          ),
        }));
        addToast({ type: 'info', title: 'Leave Request Rejected' });
        return;
      }
      if (!firebaseUser || !userAccount) return;
      await rejectLeaveApplication({
        application,
        reviewNote,
        actor: { uid: firebaseUser.uid, email: userAccount.email, displayName: currentEmployee?.fullName || userAccount.displayName },
      });
      addToast({ type: 'info', title: 'Leave Request Rejected' });
    },
    [isDemoMode, currentEmployee, firebaseUser, userAccount, addToast]
  );

  const cancelLeave = useCallback(
    async (application: LeaveApplication) => {
      const isSelfFutureApproved =
        Boolean(currentEmployee && application.employeeId === currentEmployee.employeeId) &&
        application.status === 'Approved' &&
        application.startDate > todayIST;
      const canReverseApproved = canApproveLeaveFor(application) || isSelfFutureApproved;

      if (isDemoMode) {
        const reviewerDisplayName = currentEmployee?.fullName || 'Employee';
        const reviewerUid = currentEmployee?.uid || 'demo';
        setDemoState((prev) => {
          if (application.status === 'Pending') {
            return {
              ...prev,
              leaveApplications: prev.leaveApplications.map((a) => (a.id === application.id ? { ...a, status: 'Cancelled' } : a)),
            };
          }
          if (application.status === 'Approved' && canReverseApproved) {
            const bal = prev.leaveBalances[application.employeeId];
            const pool = getLeavePoolBucket(application.leaveCode);
            const nextBal: LeaveBalance = { ...bal };
            let restored = 0;
            if (pool === 'SC') {
              restored = roundHalfUnit(bal.sickAvailable + application.workingDays);
              nextBal.sickUsed = Math.max(0, roundHalfUnit(bal.sickUsed - application.workingDays));
              nextBal.sickAvailable = restored;
            } else if (pool === 'EL') {
              restored = roundHalfUnit(bal.earnedAvailable + application.workingDays);
              nextBal.earnedUsed = Math.max(0, roundHalfUnit(bal.earnedUsed - application.workingDays));
              nextBal.earnedAvailable = restored;
            } else if (pool === 'COMP_OFF') {
              restored = roundHalfUnit((bal.compOffAvailable ?? 0) + application.workingDays);
              nextBal.compOffAvailable = restored;
            }
            return {
              ...prev,
              leaveApplications: prev.leaveApplications.map((a) =>
                a.id === application.id
                  ? { ...a, status: 'Cancelled', reviewerUid, reviewerName: reviewerDisplayName, reviewNote: 'Leave cancelled and balance restored' }
                  : a
              ),
              leaveBalances: { ...prev.leaveBalances, [application.employeeId]: nextBal },
              leaveTransactions: [
                {
                  id: `rev_${application.id}`,
                  employeeId: application.employeeId,
                  leaveCode: application.leaveCode,
                  txType: 'Leave Cancellation / Reversal',
                  credits: application.workingDays,
                  debits: 0,
                  balanceAfter: restored,
                  date: todayIST,
                  periodKey: `rev_${application.id}`,
                  description: `Reversal for cancelled ${application.leaveCode} by ${reviewerDisplayName}`,
                  actorUid: reviewerUid,
                  createdAt: new Date().toISOString(),
                },
                ...prev.leaveTransactions,
              ],
            };
          }
          return prev;
        });
        addToast({ type: 'info', title: 'Leave Cancelled & Balance Restored' });
        return;
      }

      if (!firebaseUser || !userAccount) return;
      await cancelLeaveApplication({
        application,
        actor: { uid: firebaseUser.uid, email: userAccount.email, displayName: currentEmployee?.fullName || userAccount.displayName },
        canReverseApproved,
      });
      addToast({ type: 'info', title: 'Leave Cancelled' });
    },
    [currentEmployee, todayIST, canApproveLeaveFor, isDemoMode, firebaseUser, userAccount, addToast]
  );

  const adjustLeaveBalance = useCallback(
    async (employee: Employee, leaveCode: LeaveCode, delta: number, reason: string) => {
      if (isDemoMode) {
        setDemoState((prev) => {
          const bal = prev.leaveBalances[employee.employeeId] || {
            employeeId: employee.employeeId,
            sickCredited: 0,
            sickUsed: 0,
            sickAvailable: 0,
            earnedCredited: 0,
            earnedUsed: 0,
            earnedAvailable: 0,
            compOffAvailable: 0,
          };
          const pool = getLeavePoolBucket(leaveCode);
          const nextBal = { ...bal };
          let nextAvail = 0;
          if (pool === 'SC') {
            nextAvail = roundHalfUnit(Math.max(0, bal.sickAvailable + delta));
            if (delta > 0) nextBal.sickCredited = roundHalfUnit(bal.sickCredited + delta);
            if (delta < 0) nextBal.sickUsed = roundHalfUnit(bal.sickUsed + Math.abs(delta));
            nextBal.sickAvailable = nextAvail;
          } else if (pool === 'COMP_OFF') {
            nextAvail = roundHalfUnit(Math.max(0, (bal.compOffAvailable ?? 0) + delta));
            nextBal.compOffAvailable = nextAvail;
          } else {
            nextAvail = roundHalfUnit(Math.max(0, bal.earnedAvailable + delta));
            if (delta > 0) nextBal.earnedCredited = roundHalfUnit(bal.earnedCredited + delta);
            if (delta < 0) nextBal.earnedUsed = roundHalfUnit(bal.earnedUsed + Math.abs(delta));
            nextBal.earnedAvailable = nextAvail;
          }
          return {
            ...prev,
            leaveBalances: { ...prev.leaveBalances, [employee.employeeId]: nextBal },
            leaveTransactions: [
              {
                id: `adj_${Date.now()}`,
                employeeId: employee.employeeId,
                leaveCode,
                txType: 'Admin Adjustment',
                credits: delta > 0 ? delta : 0,
                debits: delta < 0 ? Math.abs(delta) : 0,
                balanceAfter: nextAvail,
                date: todayIST,
                periodKey: `adj_${Date.now()}`,
                description: reason,
                actorUid: 'demo',
                createdAt: new Date().toISOString(),
              },
              ...prev.leaveTransactions,
            ],
          };
        });
        addToast({ type: 'success', title: 'Leave Balance Adjusted' });
        return;
      }

      if (!firebaseUser || !userAccount) return;
      await adjustEmployeeLeaveBalance({
        employee,
        leaveCode,
        delta,
        reason,
        actor: { uid: firebaseUser.uid, email: userAccount.email },
      });
      addToast({ type: 'success', title: 'Leave Balance Adjusted' });
    },
    [isDemoMode, todayIST, firebaseUser, userAccount, addToast]
  );

  const triggerAccrualEngine = useCallback(async () => {
    if (isDemoMode) {
      let written = 0;
      setDemoState((prev) => {
        const nextBalances = { ...prev.leaveBalances };
        const newTxs: LeaveTransaction[] = [];
        for (const emp of prev.employees) {
          const existingKeys = new Set(
            prev.leaveTransactions.filter((t) => t.employeeId === emp.employeeId).map((t) => t.periodKey)
          );
          const plan = computeEmployeeAccrualPlan({
            employeeId: emp.employeeId,
            joiningDate: emp.joiningDate,
            currentBalance: nextBalances[emp.employeeId] || {
              employeeId: emp.employeeId,
              sickCredited: 0,
              sickUsed: 0,
              sickAvailable: 0,
              earnedCredited: 0,
              earnedUsed: 0,
              earnedAvailable: 0,
            },
            existingPeriodKeys: existingKeys,
            leaveTypes: prev.leaveTypes,
            policyEffectiveDate: prev.companySettings.policyEffectiveDate || `${todayIST.slice(0, 4)}-01-01`,
            creditDayOfMonth: prev.companySettings.creditDayOfMonth || 1,
            todayIST,
            actorUid: 'demo',
          });
          if (plan) {
            nextBalances[emp.employeeId] = plan.nextBalance;
            for (const t of plan.transactions) {
              newTxs.push({ ...t, createdAt: new Date().toISOString() });
              written += 1;
            }
          }
        }
        return {
          ...prev,
          leaveBalances: nextBalances,
          leaveTransactions: [...newTxs, ...prev.leaveTransactions],
        };
      });
      addToast({
        type: 'info',
        title: written > 0 ? `Processed ${written} Accrual Entries` : 'All Leave Credits Up to Date',
      });
      return written;
    }

    if (!firebaseUser || !userAccount) return 0;
    const count = await runCompanyAccrualEngine({
      employees,
      leaveBalances,
      existingTransactions: leaveTransactions,
      leaveTypes,
      companySettings,
      actor: { uid: firebaseUser.uid, email: userAccount.email },
    });
    addToast({
      type: count > 0 ? 'success' : 'info',
      title: count > 0 ? `Credited ${count} Ledger Entries` : 'All Leave Balances Up to Date',
    });
    return count;
  }, [isDemoMode, todayIST, firebaseUser, userAccount, employees, leaveBalances, leaveTransactions, leaveTypes, companySettings, addToast]);

  const saveHoliday = useCallback(
    async (holiday: Holiday) => {
      const month = holiday.date.slice(0, 7);
      const isLocked = monthReviews.some((r) => r.month === month && r.locked);
      if (isLocked) {
        addToast({ type: 'error', title: 'Month Reviewed & Locked', message: `${month} is locked. Unlock it first to modify holidays.` });
        return;
      }

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          holidays: [
            ...prev.holidays.filter((h) => h.id !== (holiday.id || `${holiday.date}_${holiday.appliesTo}`)),
            { ...holiday, id: holiday.id || `${holiday.date}_${holiday.appliesTo}` },
          ].sort((a, b) => a.date.localeCompare(b.date)),
        }));
        addToast({ type: 'success', title: 'Holiday Saved' });
        return;
      }
      if (!firebaseUser || !userAccount) return;
      await saveHolidayRecord(holiday, { uid: firebaseUser.uid, email: userAccount.email });
      addToast({ type: 'success', title: 'Holiday Saved' });
    },
    [monthReviews, isDemoMode, firebaseUser, userAccount, addToast]
  );

  // Spec Section 3.3: Bulk Holiday publish with reviewed-month skip + auto-refund for affected leaves!
  const publishBulkHolidays = useCallback(
    async (items: Array<{ date: string; name: string; appliesTo: string; optional?: boolean }>) => {
      const lockedSet = new Set(monthReviews.filter((r) => r.locked).map((r) => r.month));
      let saved = 0;
      let skippedLocked = 0;
      let refundedLeaves = 0;

      const resolvedHolidays: Holiday[] = [];
      for (const item of items) {
        if (lockedSet.has(item.date.slice(0, 7))) {
          skippedLocked += 1;
          continue;
        }
        const matchedWs = workspaces.find((w) => w.name.toLowerCase() === item.appliesTo.toLowerCase() || w.id === item.appliesTo);
        const scope = item.appliesTo.toLowerCase() === 'all' || !matchedWs ? 'All' : matchedWs.id;
        resolvedHolidays.push({
          id: `${item.date}_${scope}`,
          date: item.date,
          name: item.name,
          appliesTo: scope,
          optional: Boolean(item.optional),
        });
      }

      for (const hol of resolvedHolidays) {
        if (isDemoMode) {
          setDemoState((prev) => {
            const nextBalances = { ...prev.leaveBalances };
            const newTxs: LeaveTransaction[] = [];
            const newNotifs: AppNotification[] = [];

            for (const app of prev.leaveApplications) {
              if (app.status !== 'Approved') continue;
              if (hol.date >= app.startDate && hol.date <= app.endDate) {
                const emp = prev.employees.find((e) => e.employeeId === app.employeeId);
                if (!emp || !holidayAppliesToWorkspace(hol, emp.workspaceId)) continue;

                const refundAmt = app.durationType === 'Half Day' ? 0.5 : 1;
                const pool = getLeavePoolBucket(app.leaveCode);
                const bal = nextBalances[emp.employeeId];
                if (bal && (pool === 'EL' || pool === 'SC')) {
                  if (pool === 'SC') {
                    nextBalances[emp.employeeId] = {
                      ...bal,
                      sickUsed: Math.max(0, roundHalfUnit(bal.sickUsed - refundAmt)),
                      sickAvailable: roundHalfUnit(bal.sickAvailable + refundAmt),
                    };
                  } else {
                    nextBalances[emp.employeeId] = {
                      ...bal,
                      earnedUsed: Math.max(0, roundHalfUnit(bal.earnedUsed - refundAmt)),
                      earnedAvailable: roundHalfUnit(bal.earnedAvailable + refundAmt),
                    };
                  }
                  newTxs.push({
                    id: `hol_refund_${app.id}_${hol.date}`,
                    employeeId: emp.employeeId,
                    leaveCode: app.leaveCode,
                    txType: 'Holiday Auto-Refund',
                    credits: refundAmt,
                    debits: 0,
                    balanceAfter: pool === 'SC' ? nextBalances[emp.employeeId].sickAvailable : nextBalances[emp.employeeId].earnedAvailable,
                    date: hol.date,
                    periodKey: `HOL_REFUND_${app.id}_${hol.date}`,
                    description: `Auto-refunded ${refundAmt}d due to holiday "${hol.name}" on ${hol.date}`,
                    actorUid: 'system',
                    createdAt: new Date().toISOString(),
                  });
                  newNotifs.push({
                    id: `notif_ref_${app.id}_${hol.date}`,
                    recipientUid: emp.uid,
                    recipientEmployeeId: emp.employeeId,
                    recipientRole: 'USER',
                    title: 'Leave Auto-Refunded for Holiday',
                    message: `${refundAmt} day(s) of ${app.leaveCode} was refunded because "${hol.name}" falls on ${hol.date}.`,
                    category: 'leave',
                    read: false,
                    link: '/leave',
                    createdAt: new Date().toISOString(),
                  });
                  refundedLeaves += 1;
                }
              }
            }

            return {
              ...prev,
              holidays: [...prev.holidays.filter((h) => h.id !== hol.id), hol].sort((a, b) => a.date.localeCompare(b.date)),
              leaveBalances: nextBalances,
              leaveTransactions: [...newTxs, ...prev.leaveTransactions],
              notifications: [...newNotifs, ...prev.notifications],
            };
          });
          saved += 1;
        } else if (firebaseUser && userAccount) {
          await saveHolidayRecord(hol, { uid: firebaseUser.uid, email: userAccount.email });
          saved += 1;
          // Auto-refund overlapping approved leaves
          for (const app of leaveApplications) {
            if (app.status === 'Approved' && hol.date >= app.startDate && hol.date <= app.endDate) {
              const emp = employees.find((e) => e.employeeId === app.employeeId);
              if (emp && holidayAppliesToWorkspace(hol, emp.workspaceId)) {
                const refundAmt = app.durationType === 'Half Day' ? 0.5 : 1;
                await adjustEmployeeLeaveBalance({
                  employee: emp,
                  leaveCode: app.leaveCode,
                  delta: refundAmt,
                  reason: `Holiday auto-refund for ${hol.name} (${hol.date})`,
                  actor: { uid: firebaseUser.uid, email: userAccount.email },
                });
                await pushNotification({
                  recipientUid: emp.uid,
                  recipientEmployeeId: emp.employeeId,
                  recipientRole: 'USER',
                  title: 'Leave Auto-Refunded for Holiday',
                  message: `${refundAmt}d ${app.leaveCode} refunded because "${hol.name}" falls on ${hol.date}.`,
                  category: 'leave',
                  read: false,
                  link: '/leave',
                });
                refundedLeaves += 1;
              }
            }
          }
        }
      }

      addToast({
        type: 'success',
        title: `Published ${saved} Holiday(s)`,
        message: `${skippedLocked > 0 ? `${skippedLocked} skipped (locked month). ` : ''}${refundedLeaves > 0 ? `${refundedLeaves} leave day(s) auto-refunded.` : ''}`,
      });
      return { saved, skippedLocked, refundedLeaves };
    },
    [monthReviews, workspaces, isDemoMode, firebaseUser, userAccount, leaveApplications, employees, addToast]
  );

  const deleteHoliday = useCallback(
    async (holidayId: string) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          holidays: prev.holidays.filter((h) => h.id !== holidayId && h.date !== holidayId),
        }));
        addToast({ type: 'info', title: 'Holiday Removed' });
        return;
      }
      if (!firebaseUser || !userAccount) return;
      await deleteHolidayRecord(holidayId, { uid: firebaseUser.uid, email: userAccount.email });
      addToast({ type: 'info', title: 'Holiday Removed' });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  // Launchpad, Assets, Offboarding & Pulse Actions
  const saveOffer = useCallback(
    async (offer: OfferRecord) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          offers: prev.offers.some((o) => o.id === offer.id) ? prev.offers.map((o) => (o.id === offer.id ? offer : o)) : [offer, ...prev.offers],
        }));
      } else if (firebaseUser && userAccount) {
        await saveOfferDoc(offer, { uid: firebaseUser.uid, email: userAccount.email });
      }
      addToast({ type: 'success', title: `Offer Saved (${offer.candidateName})` });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  const saveOnboardingProfile = useCallback(
    async (profile: OnboardingProfile) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          onboardingProfiles: prev.onboardingProfiles.some((p) => p.id === profile.id)
            ? prev.onboardingProfiles.map((p) => (p.id === profile.id ? profile : p))
            : [profile, ...prev.onboardingProfiles],
        }));
      } else if (firebaseUser && userAccount) {
        await saveOnboardingProfileDoc(profile, { uid: firebaseUser.uid, email: userAccount.email });
      }
      addToast({ type: 'success', title: `Launchpad Profile Saved (${profile.candidateName})` });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  const markDidNotJoin = useCallback(
    async (offerId: string) => {
      const offer = offers.find((o) => o.id === offerId);
      const profile = onboardingProfiles.find((p) => p.offerId === offerId);
      if (!offer) return;
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          offers: prev.offers.map((o) => (o.id === offerId ? { ...o, offerStatus: 'No-show', stage: 'DID_NOT_JOIN' } : o)),
          onboardingProfiles: prev.onboardingProfiles.filter((p) => p.offerId !== offerId),
        }));
      } else if (firebaseUser && userAccount) {
        await saveOfferDoc({ ...offer, offerStatus: 'No-show', stage: 'DID_NOT_JOIN' }, { uid: firebaseUser.uid, email: userAccount.email });
        if (profile) await deleteOnboardingDocs(offerId, profile.id);
      }
      addToast({ type: 'info', title: 'Marked Did Not Join', message: 'Personal docs deleted; Offer-to-Join metric preserved.' });
    },
    [offers, onboardingProfiles, isDemoMode, firebaseUser, userAccount, addToast]
  );

  const saveAsset = useCallback(
    async (asset: AssetItem) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          assets: prev.assets.some((a) => a.id === asset.id) ? prev.assets.map((a) => (a.id === asset.id ? asset : a)) : [asset, ...prev.assets],
        }));
      } else if (firebaseUser && userAccount) {
        await saveAssetDoc(asset, { uid: firebaseUser.uid, email: userAccount.email });
      }
      addToast({ type: 'success', title: `Asset ${asset.assetCode} Saved` });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  const saveAssetType = useCallback(
    async (assetType: AssetTypeConfig) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          assetTypes: prev.assetTypes.some((t) => t.id === assetType.id)
            ? prev.assetTypes.map((t) => (t.id === assetType.id ? assetType : t))
            : [...prev.assetTypes, assetType],
        }));
      } else {
        await saveAssetTypeDoc(assetType);
      }
      addToast({ type: 'success', title: `Asset Type "${assetType.name}" Updated` });
    },
    [isDemoMode, addToast]
  );

  const saveExit = useCallback(
    async (exitRec: ExitRecord, milestone?: CareerMilestone) => {
      const targetEmp = employees.find((e) => e.employeeId === exitRec.employeeId);
      const nextEmpStatus: Employee['employmentStatus'] =
        exitRec.status === 'Exited' ? 'Inactive' : exitRec.status === 'Serving notice' ? 'On Notice' : 'Active';

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          exits: prev.exits.some((e) => e.id === exitRec.id) ? prev.exits.map((e) => (e.id === exitRec.id ? exitRec : e)) : [exitRec, ...prev.exits],
          employees: prev.employees.map((e) =>
            e.employeeId === exitRec.employeeId
              ? {
                  ...e,
                  employmentStatus: nextEmpStatus,
                  exitDate: exitRec.status === 'Cancelled' ? undefined : exitRec.lastWorkingDay,
                  exitType: exitRec.status === 'Cancelled' ? undefined : exitRec.exitType,
                }
              : e
          ),
          careerMilestones: milestone ? [milestone, ...prev.careerMilestones] : prev.careerMilestones,
        }));
      } else if (firebaseUser && userAccount) {
        await saveExitDoc(exitRec, { uid: firebaseUser.uid, email: userAccount.email });
        if (targetEmp) {
          await saveEmployeeRecord(
            {
              ...targetEmp,
              employmentStatus: nextEmpStatus,
              exitDate: exitRec.status === 'Cancelled' ? undefined : exitRec.lastWorkingDay,
              exitType: exitRec.status === 'Cancelled' ? undefined : exitRec.exitType,
            },
            false,
            { uid: firebaseUser.uid, email: userAccount.email }
          );
        }
        if (milestone) await saveCareerMilestoneDoc(milestone);
      }
      addToast({ type: 'success', title: `Offboarding Updated (${exitRec.employeeName})` });
    },
    [employees, isDemoMode, firebaseUser, userAccount, addToast]
  );

  const addCareerMilestone = useCallback(
    async (milestone: CareerMilestone) => {
      if (isDemoMode) {
        setDemoState((prev) => ({ ...prev, careerMilestones: [milestone, ...prev.careerMilestones] }));
      } else {
        await saveCareerMilestoneDoc(milestone);
      }
    },
    [isDemoMode]
  );

  const savePreOnboardingFields = useCallback(
    async (fields: PreOnboardingFieldConfig[]) => {
      if (isDemoMode) {
        setDemoState((prev) => ({ ...prev, preOnboardingFields: fields }));
      } else {
        await savePreOnboardingFieldsDoc(fields);
      }
      addToast({ type: 'success', title: 'Pre-Onboarding Fields Saved' });
    },
    [isDemoMode, addToast]
  );

  const savePulsePin = useCallback(
    async (pin: PulsePin) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          pulsePins: prev.pulsePins.some((p) => p.id === pin.id) ? prev.pulsePins.map((p) => (p.id === pin.id ? pin : p)) : [pin, ...prev.pulsePins],
        }));
      } else {
        await savePulsePinDoc(pin);
      }
      addToast({ type: 'success', title: `Pinned "${pin.title}" to Pulse Dashboard` });
    },
    [isDemoMode, addToast]
  );

  const deletePulsePin = useCallback(
    async (pinId: string) => {
      if (isDemoMode) {
        setDemoState((prev) => ({ ...prev, pulsePins: prev.pulsePins.filter((p) => p.id !== pinId) }));
      } else {
        await deletePulsePinDoc(pinId);
      }
      addToast({ type: 'info', title: 'Pinned Tile Removed' });
    },
    [isDemoMode, addToast]
  );

  const savePulseShare = useCallback(
    async (share: PulseShare) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          pulseShares: prev.pulseShares.some((s) => s.id === share.id) ? prev.pulseShares.map((s) => (s.id === share.id ? share : s)) : [share, ...prev.pulseShares],
        }));
      } else {
        await savePulseShareDoc(share);
      }
      addToast({ type: 'success', title: share.revoked ? 'Share Link Revoked' : 'View-Only Share Link Created' });
    },
    [isDemoMode, addToast]
  );

  const saveSettings = useCallback(
    async (settings: IntegrationSetting) => {
      if (isDemoMode) {
        setDemoState((prev) => ({ ...prev, companySettings: settings }));
        addToast({ type: 'success', title: 'Settings Saved' });
        return;
      }
      if (!firebaseUser || !userAccount) return;
      await saveCompanyIntegrationSettings(settings, { uid: firebaseUser.uid, email: userAccount.email });
      addToast({ type: 'success', title: 'P&C Settings Saved' });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  const saveLeaveType = useCallback(
    async (leaveType: LeaveTypeConfig) => {
      if (isDemoMode) {
        setDemoState((prev) => ({ ...prev, leaveTypes: { ...prev.leaveTypes, [leaveType.code]: leaveType } }));
        addToast({ type: 'success', title: 'Leave Policy Updated' });
        return;
      }
      if (!firebaseUser || !userAccount) return;
      await saveLeaveTypeConfig(leaveType, { uid: firebaseUser.uid, email: userAccount.email });
      addToast({ type: 'success', title: 'Leave Policy Updated' });
    },
    [isDemoMode, firebaseUser, userAccount, addToast]
  );

  const updateUserRole = useCallback(
    async (targetUser: UserAccount, role: UserRole, employeeId?: string, leadershipViewer?: boolean) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          users: prev.users.map((u) => {
            // Enforce single P&C Admin (HR) rule: demote previous HR if assigning HR to someone else
            if (role === 'HR' && u.role === 'HR' && u.uid !== targetUser.uid) {
              return { ...u, role: 'EMPLOYEE' };
            }
            if (u.uid === targetUser.uid) {
              return { ...u, role, employeeId, isLeadershipViewer: Boolean(leadershipViewer) };
            }
            return u;
          }),
          employees: prev.employees.map((e) =>
            e.employeeId === employeeId ? { ...e, isLeadershipViewer: Boolean(leadershipViewer) } : e
          ),
        }));
        addToast({ type: 'success', title: 'Role & Access Updated' });
        return;
      }
      if (!firebaseUser || !userAccount) return;
      // Demote existing HR if switching single P&C Admin
      if (role === 'HR') {
        const prevHr = users.find((u) => u.role === 'HR' && u.uid !== targetUser.uid);
        if (prevHr) {
          await updateUserRoleAndEmployeeLink(prevHr, 'EMPLOYEE', prevHr.employeeId, { uid: firebaseUser.uid, email: userAccount.email }, prevHr.isLeadershipViewer);
        }
      }
      await updateUserRoleAndEmployeeLink(targetUser, role, employeeId, { uid: firebaseUser.uid, email: userAccount.email }, leadershipViewer);
      addToast({ type: 'success', title: 'User Role Updated' });
    },
    [isDemoMode, firebaseUser, userAccount, users, addToast]
  );

  const markNotifRead = useCallback(
    async (id: string) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
        }));
        return;
      }
      await markNotificationRead(id);
    },
    [isDemoMode]
  );

  const syncRazorpayX = useCallback(
    async (fromDate: string, toDate: string) => {
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          syncLogs: [
            {
              id: `sync-demo-${Date.now()}`,
              provider: 'RazorpayX Payroll',
              status: 'NOT_CONFIGURED',
              recordsSynced: 0,
              message: 'Demo Sandbox does not call live RazorpayX endpoints.',
              triggeredBy: currentEmployee?.fullName || 'Demo Admin',
              timestamp: new Date().toISOString(),
            },
            ...prev.syncLogs,
          ],
        }));
        addToast({ type: 'info', title: 'RazorpayX Read-Only in Demo', message: 'Live sync uses server-side RAZORPAYX_PAYROLL_API_ID & KEY.' });
        return;
      }

      if (!firebaseUser || !userAccount) return;
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/integrations/razorpayx/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ fromDate, toDate }),
      });

      const result = (await res.json()) as { ok: boolean; status: SyncLog['status']; recordsSynced: number; message: string };
      await recordRazorpaySyncLog({
        provider: 'RazorpayX Payroll',
        status: result.status,
        recordsSynced: result.recordsSynced || 0,
        message: result.message || 'Sync finished.',
        triggeredBy: userAccount.displayName,
      });
      addToast({ type: result.ok ? 'success' : 'error', title: `RazorpayX: ${result.status}`, message: result.message });
    },
    [isDemoMode, currentEmployee, firebaseUser, userAccount, addToast]
  );

  // Suppress unused import warning on addMonthsIST if kept for future consumers
  void addMonthsIST;

  const value: AppContextValue = {
    authLoading,
    firebaseUser,
    userAccount,
    currentEmployee,
    effectiveRole,
    isPcAdmin,
    isFounderAdmin,
    isFinanceAdmin,
    isManager,
    isLeadershipViewer,
    hasActivePcProxy,
    canExportExcel,
    directReports,
    canApproveForEmployee,
    canApproveLeaveFor,
    canManageEmployeeLocation,
    domainRejectedReason,
    isDemoMode,
    demoRolePreview,
    demoEmployeeId,
    preOnboardingGuestId,
    setPreOnboardingGuestId,
    setDemoMode,
    setDemoRolePreview,
    setDemoEmployeeId,
    signInWithGoogle,
    logout,
    serverOffsetMs,
    getAuthoritativeIST,
    companySettings,
    workspaces,
    shifts,
    departments,
    preOnboardingFields,
    assetTypes,
    users,
    employees,
    attendance,
    companySchedule,
    employeeOverrides,
    workLocationRecords,
    extraWfhRequests,
    regularisationRequests,
    monthReviews,
    managerProxies,
    pcProxies,
    leaveTypes,
    leaveBalances,
    leaveTransactions,
    leaveApplications,
    holidays,
    offers,
    onboardingProfiles,
    assets,
    exits,
    careerMilestones,
    pulsePins,
    pulseShares,
    notifications,
    auditLogs,
    syncLogs,
    razorpayStatus,
    dataLoading,
    toasts,
    addToast,
    dismissToast,
    logExportAudit,
    submitDailyPatchCheckIn,
    submitExtraWfhRequest,
    reviewExtraWfhRequest,
    submitRegularisationRequest,
    reviewRegularisationRequest,
    toggleMonthReviewLock,
    saveEmployee,
    moveEmployeeHierarchy,
    adjustAttendance,
    saveSchedule,
    saveLocationException,
    saveWorkspace,
    saveShift,
    saveDepartment,
    saveManagerProxy,
    savePcProxy,
    applyLeave,
    approveLeave,
    rejectLeave,
    cancelLeave,
    adjustLeaveBalance,
    triggerAccrualEngine,
    saveHoliday,
    publishBulkHolidays,
    deleteHoliday,
    saveOffer,
    saveOnboardingProfile,
    markDidNotJoin,
    saveAsset,
    saveAssetType,
    saveExit,
    addCareerMilestone,
    savePreOnboardingFields,
    savePulsePin,
    deletePulsePin,
    savePulseShare,
    saveSettings,
    saveLeaveType,
    updateUserRole,
    markNotifRead,
    syncRazorpayX,
    refreshRazorpayStatus,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
