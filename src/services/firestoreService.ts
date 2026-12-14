import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AppNotification,
  AssetItem,
  AssetTypeConfig,
  AttendanceRecord,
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
import { getTodayIST, ServerISTClock } from '../utils/istDate';
import {
  computeEmployeeAccrualPlan,
  DEFAULT_LEAVE_TYPES,
  getApplicableWorkingDates,
  getLeavePoolBucket,
  roundHalfUnit,
} from '../utils/leaveEngine';
import { DEFAULT_COMPANY_SCHEDULE, resolveScheduledWorkLocation } from '../utils/workSchedule';
import {
  DEFAULT_ASSET_TYPES,
  DEFAULT_DEPARTMENTS,
  DEFAULT_PREONBOARDING_FIELDS,
  DEFAULT_SHIFTS,
  DEFAULT_WORKSPACES,
} from '../data/demoStore';

function omitUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function fetchServerISTClock(): Promise<ServerISTClock | null> {
  try {
    const res = await fetch('/api/time/ist', { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as ServerISTClock;
  } catch {
    return null;
  }
}

export async function recordAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  details: string;
}): Promise<void> {
  const id = makeId('audit');
  const path = `audit_logs/${id}`;
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: params.action.slice(0, 120),
      targetCollection: params.targetCollection.slice(0, 64),
      targetId: params.targetId.slice(0, 128),
      details: params.details.slice(0, 500),
      timestamp: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function getCompanySettings(): Promise<IntegrationSetting | null> {
  const path = 'integration_settings/company';
  try {
    const snap = await getDoc(doc(db, 'integration_settings', 'company'));
    return snap.exists() ? (snap.data() as IntegrationSetting) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function resolveOrBootstrapUserAccount(firebaseUser: User): Promise<{
  userAccount: UserAccount;
  matchedEmployee: Employee | null;
  domainRejectedReason?: string;
}> {
  const email = (firebaseUser.email || '').trim().toLowerCase();
  const uid = firebaseUser.uid;
  const domain = email.split('@')[1] || '';

  const companySetting = await getCompanySettings();
  const approvedDomain = (companySetting?.approvedDomain || 'agresearchlabs.com').trim().toLowerCase();
  const todayIST = getTodayIST();

  let existingUserSnap;
  try {
    existingUserSnap = await getDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  const isBootstrapOwner = email === 'harsheeys.but.3d@gmail.com';
  const existingRole = existingUserSnap.exists() ? (existingUserSnap.data() as UserAccount).role : null;

  // Rule 1: Wrong email domain
  if (approvedDomain && domain !== approvedDomain && existingRole !== 'ADMIN' && !isBootstrapOwner) {
    return {
      userAccount: {
        uid,
        email,
        displayName: firebaseUser.displayName || email,
        photoURL: firebaseUser.photoURL || undefined,
        role: 'EMPLOYEE',
        status: 'DISABLED',
      },
      matchedEmployee: null,
      domainRejectedReason: 'Please sign in with your ARL work account.',
    };
  }

  // Match against employee directory by email
  let matchedEmployee: Employee | null = null;
  try {
    const empQ = query(collection(db, 'employees'), where('email', '==', email));
    const empSnap = await getDocs(empQ);
    if (!empSnap.empty) {
      matchedEmployee = empSnap.docs[0].data() as Employee;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'employees');
  }

  // Rule 2: Exited employee (access disabled after Last Working Day)
  if (
    matchedEmployee &&
    (matchedEmployee.employmentStatus === 'Inactive' ||
      (matchedEmployee.exitDate && todayIST > matchedEmployee.exitDate)) &&
    existingRole !== 'ADMIN' &&
    !isBootstrapOwner
  ) {
    return {
      userAccount: {
        uid,
        email,
        displayName: matchedEmployee.fullName || email,
        role: existingRole || 'EMPLOYEE',
        employeeId: matchedEmployee.employeeId,
        status: 'DISABLED',
      },
      matchedEmployee,
      domainRejectedReason: 'Access ended on your last working day.',
    };
  }

  if (existingUserSnap.exists()) {
    const existing = existingUserSnap.data() as UserAccount;
    if (existing.status === 'DISABLED' && existing.role !== 'ADMIN' && !isBootstrapOwner) {
      return {
        userAccount: existing,
        matchedEmployee,
        domainRejectedReason: 'Access ended on your last working day.',
      };
    }

    const updatedFields = omitUndefined({
      displayName: (firebaseUser.displayName || existing.displayName || email).slice(0, 120),
      photoURL: firebaseUser.photoURL || existing.photoURL,
      employeeId: matchedEmployee?.employeeId || existing.employeeId,
      status: matchedEmployee ? 'ACTIVE' : existing.status,
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    try {
      await setDoc(doc(db, 'users', uid), { ...existing, ...updatedFields }, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }

    if (matchedEmployee && (!matchedEmployee.uid || matchedEmployee.avatarUrl !== firebaseUser.photoURL)) {
      try {
        await setDoc(
          doc(db, 'employees', matchedEmployee.employeeId),
          omitUndefined({
            uid,
            avatarUrl: firebaseUser.photoURL || matchedEmployee.avatarUrl,
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `employees/${matchedEmployee.employeeId}`);
      }
    }

    if (existing.status === 'PENDING_ONBOARDING' && !matchedEmployee && !isBootstrapOwner) {
      return {
        userAccount: existing,
        matchedEmployee: null,
        domainRejectedReason: "You're not on the system yet. P&C will add you soon.",
      };
    }

    return {
      userAccount: {
        ...existing,
        ...updatedFields,
      } as UserAccount,
      matchedEmployee,
    };
  }

  // First-time user registration
  let bootstrapExists = false;
  try {
    const bootSnap = await getDoc(doc(db, 'integration_settings', 'bootstrap'));
    bootstrapExists = bootSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'integration_settings/bootstrap');
  }

  const assignedRole: UserRole = !bootstrapExists || isBootstrapOwner ? 'ADMIN' : 'EMPLOYEE';
  const accountStatus: UserAccount['status'] =
    matchedEmployee || assignedRole === 'ADMIN' ? 'ACTIVE' : 'PENDING_ONBOARDING';

  const accountPayload: UserAccount = omitUndefined({
    uid,
    email,
    displayName: (firebaseUser.displayName || matchedEmployee?.fullName || email.split('@')[0]).slice(0, 120),
    photoURL: firebaseUser.photoURL || undefined,
    role: assignedRole,
    employeeId: matchedEmployee?.employeeId,
    status: accountStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
  });

  if (!bootstrapExists) {
    const batch = writeBatch(db);
    batch.set(doc(db, 'integration_settings', 'bootstrap'), {
      settingKey: 'bootstrap',
      adminUid: uid,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid), accountPayload);
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
  } else {
    try {
      await setDoc(doc(db, 'users', uid), accountPayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
    }
  }

  // Rule 3: Right domain but not yet added to employees -> block access & alert P&C
  if (accountStatus === 'PENDING_ONBOARDING') {
    try {
      await setDoc(doc(db, 'notifications', makeId('notif_unadded')), {
        recipientRole: 'HR',
        title: 'Unadded ARL Account Attempted Sign-In',
        message: `${email} signed in with a verified ARL account but is not in the employee directory yet.`,
        category: 'launchpad',
        read: false,
        link: '/launchpad',
        createdAt: serverTimestamp(),
      });
    } catch {
      // non-fatal
    }

    return {
      userAccount: accountPayload,
      matchedEmployee: null,
      domainRejectedReason: "You're not on the system yet. P&C will add you soon.",
    };
  }

  if (matchedEmployee) {
    try {
      await setDoc(
        doc(db, 'employees', matchedEmployee.employeeId),
        omitUndefined({
          uid,
          avatarUrl: firebaseUser.photoURL || matchedEmployee.avatarUrl,
          updatedAt: serverTimestamp(),
        }),
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `employees/${matchedEmployee.employeeId}`);
    }
  }

  await recordAuditLog({
    actorUid: uid,
    actorEmail: email,
    action: 'USER_LOGIN_CREATED',
    targetCollection: 'users',
    targetId: uid,
    details: `First Google Sign-In completed (${assignedRole}${matchedEmployee ? ` · linked to ${matchedEmployee.employeeId}` : ''}).`,
  });

  return { userAccount: accountPayload, matchedEmployee };
}

export async function ensureDefaultPolicies(actorUid: string): Promise<void> {
  const today = getTodayIST();
  const yearStart = `${today.slice(0, 4)}-01-01`;

  try {
    const companySnap = await getDoc(doc(db, 'integration_settings', 'company'));
    if (!companySnap.exists()) {
      await setDoc(doc(db, 'integration_settings', 'company'), {
        settingKey: 'company',
        companyName: 'AgResearch Labs',
        approvedDomain: 'agresearchlabs.com',
        timezone: 'Asia/Kolkata',
        creditDayOfMonth: 1,
        policyEffectiveDate: yearStart,
        monthlyExtraWfhLimit: 2,
        monthlyRegularisationLimit: 3,
        undoWindowMinutes: 5,
        defaultProbationMonths: 3,
        employeeIdPrefix: 'ARL',
        nextEmployeeNumber: 34,
        syncFrequency: 'Manual',
        syncDirection: 'READ_ONLY_FROM_RAZORPAYX',
        updatedAt: serverTimestamp(),
      });
    }

    for (const lt of Object.values(DEFAULT_LEAVE_TYPES)) {
      const ref = doc(db, 'leave_types', lt.code);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, omitUndefined({ ...lt, updatedAt: serverTimestamp() }));
      }
    }

    for (const ws of DEFAULT_WORKSPACES) {
      const ref = doc(db, 'workspaces', ws.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, omitUndefined({ ...ws, updatedAt: serverTimestamp() }));
      }
    }

    for (const sh of DEFAULT_SHIFTS) {
      const ref = doc(db, 'shifts', sh.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, omitUndefined({ ...sh, updatedAt: serverTimestamp() }));
      }
    }

    for (const dept of DEFAULT_DEPARTMENTS) {
      const ref = doc(db, 'departments', dept.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, dept);
      }
    }

    for (const at of DEFAULT_ASSET_TYPES) {
      const ref = doc(db, 'asset_types', at.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, at);
      }
    }

    const preOnbSnap = await getDoc(doc(db, 'integration_settings', 'preonboarding_fields'));
    if (!preOnbSnap.exists()) {
      await setDoc(doc(db, 'integration_settings', 'preonboarding_fields'), {
        settingKey: 'preonboarding_fields',
        fields: DEFAULT_PREONBOARDING_FIELDS,
        updatedAt: serverTimestamp(),
      });
    }

    const schedSnap = await getDoc(doc(db, 'work_schedules', 'company_default'));
    if (!schedSnap.exists()) {
      await setDoc(doc(db, 'work_schedules', 'company_default'), {
        scope: 'COMPANY_DEFAULT',
        name: DEFAULT_COMPANY_SCHEDULE.name,
        weeks: DEFAULT_COMPANY_SCHEDULE.weeks,
        fifthWeekRule: DEFAULT_COMPANY_SCHEDULE.fifthWeekRule,
        weeklyOffDays: DEFAULT_COMPANY_SCHEDULE.weeklyOffDays,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'integration_settings/company');
  }
}

export async function saveEmployeeRecord(
  employee: Employee,
  isNew: boolean,
  actor: { uid: string; email: string }
): Promise<void> {
  const empId = employee.employeeId.trim();
  const normalizedEmail = employee.email.trim().toLowerCase();
  const path = `employees/${empId}`;

  try {
    const payload = omitUndefined({
      ...employee,
      employeeId: empId,
      email: normalizedEmail,
      employeeCategory: employee.employeeCategory || 'office',
      workspaceId: employee.workspaceId || 'ws_greenhouse',
      shiftId: employee.shiftId || 'shift_greenhouse',
      updatedAt: serverTimestamp(),
      createdAt: isNew ? serverTimestamp() : employee.createdAt || serverTimestamp(),
    });
    await setDoc(doc(db, 'employees', empId), payload, { merge: !isNew });

    const balRef = doc(db, 'leave_balances', empId);
    const balSnap = await getDoc(balRef);
    if (!balSnap.exists()) {
      await setDoc(
        balRef,
        omitUndefined({
          employeeId: empId,
          ownerUid: employee.uid,
          managerUid: employee.managerUid,
          sickCredited: 0,
          sickUsed: 0,
          sickAvailable: 0,
          earnedCredited: 0,
          earnedUsed: 0,
          earnedAvailable: 0,
          compOffAvailable: 0,
          unpaidUsed: 0,
          specialLeaveUsed: {},
          updatedAt: serverTimestamp(),
        })
      );
    } else if (employee.managerUid || employee.uid) {
      await setDoc(
        balRef,
        omitUndefined({
          ownerUid: employee.uid,
          managerUid: employee.managerUid,
          updatedAt: serverTimestamp(),
        }),
        { merge: true }
      );
    }

    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: isNew ? 'EMPLOYEE_CREATED' : 'EMPLOYEE_UPDATED',
      targetCollection: 'employees',
      targetId: empId,
      details: `${isNew ? 'Added' : 'Updated'} employee ${employee.fullName} (${empId}).`,
    });
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function submitDailyPatchCheckInRecord(params: {
  employee: Employee;
  dateStr: string;
  checkInTime: string;
  checkInEpochMs: number;
  workLocation: 'WFO' | 'WFH' | 'ON_SITE';
  scheduledLocation: WorkLocationRecord['scheduledLocation'];
  workspaceId: string;
  shiftId: string;
  shiftName: string;
  isSwitchWithinWindow: boolean;
  actor: { uid: string; email: string; displayName: string };
}): Promise<void> {
  const {
    employee,
    dateStr,
    checkInTime,
    checkInEpochMs,
    workLocation,
    scheduledLocation,
    workspaceId,
    shiftId,
    shiftName,
    isSwitchWithinWindow,
    actor,
  } = params;
  const docId = `${employee.employeeId}_${dateStr}`;

  try {
    const attRef = doc(db, 'attendance', docId);
    const existingAttSnap = await getDoc(attRef);
    const attCreatedAt = existingAttSnap.exists() ? existingAttSnap.data().createdAt : serverTimestamp();

    const batch = writeBatch(db);
    batch.set(
      attRef,
      omitUndefined({
        employeeId: employee.employeeId,
        employeeName: employee.fullName,
        department: employee.department,
        ownerUid: employee.uid,
        managerUid: employee.managerUid,
        date: dateStr,
        checkIn: checkInTime,
        checkInEpochMs,
        status: 'Present',
        workLocation,
        workspaceId,
        shiftId,
        shiftName,
        source: 'Daily Patch',
        attendanceSource: 'app',
        updatedAt: serverTimestamp(),
        createdAt: attCreatedAt,
      }),
      { merge: true }
    );

    batch.set(
      doc(db, 'work_location_records', docId),
      omitUndefined({
        employeeId: employee.employeeId,
        employeeName: employee.fullName,
        ownerUid: employee.uid,
        managerUid: employee.managerUid,
        date: dateStr,
        scheduledLocation,
        actualLocation: workLocation,
        isException: false,
        updatedBy: actor.displayName,
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );

    await batch.commit();

    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: isSwitchWithinWindow ? 'DAILY_PATCH_SWITCHED' : 'DAILY_PATCH_CHECK_IN',
      targetCollection: 'attendance',
      targetId: docId,
      details: `${employee.fullName} ${isSwitchWithinWindow ? 'switched check-in to' : 'checked in as'} ${workLocation} at ${checkInTime} IST.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `attendance/${docId}`);
  }
}

export async function saveManualAttendanceAdjustment(params: {
  record: AttendanceRecord;
  actor: { uid: string; email: string; displayName: string };
}): Promise<void> {
  const { record, actor } = params;
  const docId = `${record.employeeId}_${record.date}`;
  const path = `attendance/${docId}`;

  try {
    const ref = doc(db, 'attendance', docId);
    const existingSnap = await getDoc(ref);
    const createdAt = existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp();

    await setDoc(
      ref,
      omitUndefined({
        ...record,
        id: docId,
        source: record.source || 'Manual Adjustment',
        attendanceSource: record.attendanceSource || 'manual',
        adjustedBy: actor.displayName,
        createdAt,
        updatedAt: serverTimestamp(),
      })
    );

    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'ATTENDANCE_MANUAL_ADJUSTMENT',
      targetCollection: 'attendance',
      targetId: docId,
      details: `Adjusted attendance for ${record.employeeName} (${record.date}) -> ${record.status}/${record.workLocation}. Reason: ${record.adjustmentReason}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveWorkScheduleConfig(
  schedule: WorkSchedule,
  scheduleId: string,
  actor: { uid: string; email: string; displayName: string }
): Promise<void> {
  const path = `work_schedules/${scheduleId}`;
  try {
    await setDoc(
      doc(db, 'work_schedules', scheduleId),
      omitUndefined({
        scope: schedule.scope,
        employeeId: schedule.employeeId,
        name: schedule.name,
        weeks: schedule.weeks,
        fifthWeekRule: schedule.fifthWeekRule,
        weeklyOffDays: schedule.weeklyOffDays,
        updatedBy: actor.displayName,
        updatedAt: serverTimestamp(),
      })
    );
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'WORK_SCHEDULE_UPDATED',
      targetCollection: 'work_schedules',
      targetId: scheduleId,
      details: `Updated work schedule (${scheduleId}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveWorkLocationRecord(
  record: WorkLocationRecord,
  actor: { uid: string; email: string; displayName: string }
): Promise<void> {
  const docId = `${record.employeeId}_${record.date}`;
  const path = `work_location_records/${docId}`;
  try {
    await setDoc(
      doc(db, 'work_location_records', docId),
      omitUndefined({
        employeeId: record.employeeId,
        employeeName: record.employeeName,
        ownerUid: record.ownerUid,
        managerUid: record.managerUid,
        date: record.date,
        scheduledLocation: record.scheduledLocation,
        actualLocation: record.actualLocation,
        exceptionReason: record.exceptionReason,
        isException: record.isException,
        updatedBy: actor.displayName,
        updatedAt: serverTimestamp(),
      })
    );
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'WORK_LOCATION_UPDATED',
      targetCollection: 'work_location_records',
      targetId: docId,
      details: `Updated work location for ${record.employeeName} on ${record.date} -> ${record.actualLocation}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveExtraWfhRequestDoc(
  req: ExtraWfhRequest,
  actor: { uid: string; email: string; displayName: string }
): Promise<void> {
  try {
    await setDoc(
      doc(db, 'extra_wfh_requests', req.id),
      omitUndefined({ ...req, updatedAt: serverTimestamp(), createdAt: req.createdAt || serverTimestamp() }),
      { merge: true }
    );
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: `EXTRA_WFH_${req.status.toUpperCase()}`,
      targetCollection: 'extra_wfh_requests',
      targetId: req.id,
      details: `${req.employeeName} (${req.date}) Extra WFH status: ${req.status}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `extra_wfh_requests/${req.id}`);
  }
}

export async function saveRegularisationRequestDoc(
  req: RegularisationRequest,
  actor: { uid: string; email: string; displayName: string }
): Promise<void> {
  try {
    await setDoc(
      doc(db, 'regularisation_requests', req.id),
      omitUndefined({ ...req, updatedAt: serverTimestamp(), createdAt: req.createdAt || serverTimestamp() }),
      { merge: true }
    );
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: `REGULARISATION_${req.status.toUpperCase()}`,
      targetCollection: 'regularisation_requests',
      targetId: req.id,
      details: `${req.employeeName} (${req.date} -> ${req.requestedLocation}) Regularisation: ${req.status}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `regularisation_requests/${req.id}`);
  }
}

export async function submitLeaveApplication(
  appInput: Omit<LeaveApplication, 'id' | 'status' | 'appliedAt' | 'updatedAt'>,
  actor: { uid: string; email: string }
): Promise<string> {
  const id = makeId('LAPP');
  const path = `leave_applications/${id}`;
  try {
    await setDoc(
      doc(db, 'leave_applications', id),
      omitUndefined({
        ...appInput,
        applicantUid: actor.uid,
        status: 'Pending',
        appliedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    await setDoc(doc(db, 'notifications', makeId('notif')), {
      recipientRole: 'HR',
      title: 'New Leave Application',
      message: `${appInput.employeeName} requested ${appInput.workingDays} day(s) of ${appInput.leaveCode} (${appInput.startDate} to ${appInput.endDate}).`,
      category: 'leave',
      read: false,
      link: '/leave',
      createdAt: serverTimestamp(),
    });

    if (appInput.approverUid) {
      await setDoc(doc(db, 'notifications', makeId('notif_mgr')), {
        recipientUid: appInput.approverUid,
        recipientRole: 'USER',
        title: 'Direct Report Leave Request',
        message: `${appInput.employeeName} requested ${appInput.workingDays} day(s) of ${appInput.leaveCode} (${appInput.startDate} to ${appInput.endDate}).`,
        category: 'leave',
        read: false,
        link: '/leave',
        createdAt: serverTimestamp(),
      });
    }

    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'LEAVE_APPLIED',
      targetCollection: 'leave_applications',
      targetId: id,
      details: `${appInput.employeeName} applied for ${appInput.workingDays}d ${appInput.leaveCode} (${appInput.startDate} to ${appInput.endDate}).`,
    });

    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function approveLeaveApplication(params: {
  application: LeaveApplication;
  employee: Employee;
  holidays: Holiday[];
  companySchedule: WorkSchedule;
  employeeSchedule?: WorkSchedule;
  workspace?: Workspace;
  shift?: ShiftConfig;
  reviewNote?: string;
  actor: { uid: string; email: string; displayName: string };
}): Promise<void> {
  const { application, employee, holidays, companySchedule, employeeSchedule, workspace, shift, reviewNote, actor } = params;
  const appRef = doc(db, 'leave_applications', application.id);
  const balRef = doc(db, 'leave_balances', application.employeeId);
  const txId = `deduct_${application.id}`;
  const txRef = doc(db, 'leave_transactions', txId);

  try {
    await runTransaction(db, async (tx) => {
      const appSnap = await tx.get(appRef);
      if (!appSnap.exists()) throw new Error('Leave application not found.');
      const appData = appSnap.data() as LeaveApplication;
      if (appData.status !== 'Pending') {
        throw new Error(`Cannot approve application with status ${appData.status}.`);
      }

      const txSnap = await tx.get(txRef);
      if (txSnap.exists()) {
        throw new Error('Duplicate leave deduction prevented.');
      }

      const balSnap = await tx.get(balRef);
      const currentBal: LeaveBalance = balSnap.exists()
        ? (balSnap.data() as LeaveBalance)
        : {
            employeeId: application.employeeId,
            ownerUid: employee.uid,
            managerUid: employee.managerUid,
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
      let nextBalanceAfter = 0;
      const updatedBal: LeaveBalance = {
        ...currentBal,
        ownerUid: employee.uid || currentBal.ownerUid,
        managerUid: employee.managerUid || currentBal.managerUid,
      };

      if (pool === 'SC') {
        if (currentBal.sickAvailable < application.workingDays) {
          throw new Error(`Insufficient S/C balance (${currentBal.sickAvailable} available).`);
        }
        nextBalanceAfter = roundHalfUnit(currentBal.sickAvailable - application.workingDays);
        updatedBal.sickUsed = roundHalfUnit(currentBal.sickUsed + application.workingDays);
        updatedBal.sickAvailable = nextBalanceAfter;
      } else if (pool === 'EL') {
        if (currentBal.earnedAvailable < application.workingDays) {
          throw new Error(`Insufficient EL balance (${currentBal.earnedAvailable} available).`);
        }
        nextBalanceAfter = roundHalfUnit(currentBal.earnedAvailable - application.workingDays);
        updatedBal.earnedUsed = roundHalfUnit(currentBal.earnedUsed + application.workingDays);
        updatedBal.earnedAvailable = nextBalanceAfter;
      } else if (pool === 'COMP_OFF') {
        const compAvail = currentBal.compOffAvailable ?? 0;
        if (compAvail < application.workingDays) {
          throw new Error(`Insufficient Comp Off balance (${compAvail} available).`);
        }
        nextBalanceAfter = roundHalfUnit(compAvail - application.workingDays);
        updatedBal.compOffAvailable = nextBalanceAfter;
      } else if (pool === 'UNPAID') {
        updatedBal.unpaidUsed = roundHalfUnit((currentBal.unpaidUsed ?? 0) + application.workingDays);
        nextBalanceAfter = updatedBal.unpaidUsed;
      } else {
        const map = { ...(currentBal.specialLeaveUsed || {}) };
        map[application.leaveCode] = roundHalfUnit((map[application.leaveCode] ?? 0) + application.workingDays);
        updatedBal.specialLeaveUsed = map;
        nextBalanceAfter = map[application.leaveCode];
      }

      tx.set(balRef, omitUndefined({ ...updatedBal, updatedAt: serverTimestamp() }));
      tx.set(
        txRef,
        omitUndefined({
          employeeId: application.employeeId,
          ownerUid: employee.uid,
          managerUid: employee.managerUid,
          leaveCode: application.leaveCode,
          txType: 'Leave Deduction',
          credits: 0,
          debits: application.workingDays,
          balanceAfter: nextBalanceAfter,
          date: application.startDate,
          periodKey: txId,
          description: `Approved ${application.leaveCode} (${application.startDate} to ${application.endDate}) by ${actor.displayName}`,
          actorUid: actor.uid,
          createdAt: serverTimestamp(),
        })
      );

      tx.update(
        appRef,
        omitUndefined({
          status: 'Approved',
          reviewerUid: actor.uid,
          reviewerName: actor.displayName,
          reviewNote: reviewNote?.trim() || undefined,
          updatedAt: serverTimestamp(),
        })
      );
    });

    const applicableDates = getApplicableWorkingDates(
      application.startDate,
      application.endDate,
      holidays,
      shift?.weeklyOffDays || companySchedule.weeklyOffDays,
      employee.workspaceId
    );

    const batch = writeBatch(db);
    for (const dateStr of applicableDates) {
      const attRef = doc(db, 'attendance', `${application.employeeId}_${dateStr}`);
      const existingAtt = await getDoc(attRef);
      const attCreated = existingAtt.exists() ? existingAtt.data().createdAt : serverTimestamp();
      batch.set(
        attRef,
        omitUndefined({
          employeeId: application.employeeId,
          employeeName: employee.fullName,
          department: employee.department,
          ownerUid: employee.uid,
          managerUid: employee.managerUid,
          date: dateStr,
          status: application.durationType === 'Half Day' ? 'Half Day' : 'On Leave',
          workLocation: 'Leave',
          workspaceId: employee.workspaceId,
          shiftId: employee.shiftId,
          source: 'Leave System',
          attendanceSource: 'app',
          createdAt: attCreated,
          updatedAt: serverTimestamp(),
        })
      );

      const scheduledLoc = resolveScheduledWorkLocation(dateStr, companySchedule, employeeSchedule, holidays, workspace, shift);
      const locRef = doc(db, 'work_location_records', `${application.employeeId}_${dateStr}`);
      batch.set(
        locRef,
        omitUndefined({
          employeeId: application.employeeId,
          employeeName: employee.fullName,
          ownerUid: employee.uid,
          managerUid: employee.managerUid,
          date: dateStr,
          scheduledLocation: scheduledLoc,
          actualLocation: 'Leave',
          isException: false,
          updatedBy: actor.displayName,
          updatedAt: serverTimestamp(),
        })
      );
    }

    batch.set(
      doc(db, 'notifications', makeId('notif')),
      omitUndefined({
        recipientUid: application.applicantUid,
        recipientRole: 'USER',
        title: 'Leave Request Approved',
        message: `Your ${application.leaveCode} request (${application.startDate} to ${application.endDate}) was approved by ${actor.displayName}.`,
        category: 'leave',
        read: false,
        link: '/leave',
        createdAt: serverTimestamp(),
      })
    );

    await batch.commit();

    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'LEAVE_APPROVED',
      targetCollection: 'leave_applications',
      targetId: application.id,
      details: `${actor.displayName} approved ${application.workingDays}d ${application.leaveCode} for ${employee.fullName}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `leave_applications/${application.id}`);
  }
}

export async function rejectLeaveApplication(params: {
  application: LeaveApplication;
  reviewNote: string;
  actor: { uid: string; email: string; displayName: string };
}): Promise<void> {
  const { application, reviewNote, actor } = params;
  const path = `leave_applications/${application.id}`;
  try {
    await setDoc(
      doc(db, 'leave_applications', application.id),
      omitUndefined({
        ...application,
        status: 'Rejected',
        reviewerUid: actor.uid,
        reviewerName: actor.displayName,
        reviewNote,
        updatedAt: serverTimestamp(),
      })
    );

    await setDoc(
      doc(db, 'notifications', makeId('notif')),
      omitUndefined({
        recipientUid: application.applicantUid,
        recipientRole: 'USER',
        title: 'Leave Request Rejected',
        message: `Your ${application.leaveCode} request (${application.startDate} to ${application.endDate}) was declined by ${actor.displayName}.`,
        category: 'leave',
        read: false,
        link: '/leave',
        createdAt: serverTimestamp(),
      })
    );

    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'LEAVE_REJECTED',
      targetCollection: 'leave_applications',
      targetId: application.id,
      details: `${actor.displayName} rejected ${application.leaveCode} for ${application.employeeName}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function cancelLeaveApplication(params: {
  application: LeaveApplication;
  actor: { uid: string; email: string; displayName: string };
  canReverseApproved: boolean;
}): Promise<void> {
  const { application, actor, canReverseApproved } = params;
  const appRef = doc(db, 'leave_applications', application.id);

  try {
    if (application.status === 'Pending') {
      await setDoc(
        appRef,
        omitUndefined({
          ...application,
          status: 'Cancelled',
          updatedAt: serverTimestamp(),
        })
      );
      await recordAuditLog({
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: 'LEAVE_CANCELLED',
        targetCollection: 'leave_applications',
        targetId: application.id,
        details: `Cancelled pending ${application.leaveCode} request for ${application.employeeName}.`,
      });
      return;
    }

    if (application.status === 'Approved' && canReverseApproved) {
      const balRef = doc(db, 'leave_balances', application.employeeId);
      const reversalId = `reversal_${application.id}`;
      const revRef = doc(db, 'leave_transactions', reversalId);

      await runTransaction(db, async (tx) => {
        const appSnap = await tx.get(appRef);
        if (!appSnap.exists() || appSnap.data().status !== 'Approved') {
          throw new Error('Only Approved applications can be reversed.');
        }
        const revSnap = await tx.get(revRef);
        if (revSnap.exists()) {
          throw new Error('Reversal transaction already recorded.');
        }

        const balSnap = await tx.get(balRef);
        if (!balSnap.exists()) throw new Error('Leave balance record missing.');
        const currentBal = balSnap.data() as LeaveBalance;

        const pool = getLeavePoolBucket(application.leaveCode);
        let restored = 0;
        const nextBal: LeaveBalance = { ...currentBal };

        if (pool === 'SC') {
          restored = roundHalfUnit(currentBal.sickAvailable + application.workingDays);
          nextBal.sickUsed = Math.max(0, roundHalfUnit(currentBal.sickUsed - application.workingDays));
          nextBal.sickAvailable = restored;
        } else if (pool === 'EL') {
          restored = roundHalfUnit(currentBal.earnedAvailable + application.workingDays);
          nextBal.earnedUsed = Math.max(0, roundHalfUnit(currentBal.earnedUsed - application.workingDays));
          nextBal.earnedAvailable = restored;
        } else if (pool === 'COMP_OFF') {
          restored = roundHalfUnit((currentBal.compOffAvailable ?? 0) + application.workingDays);
          nextBal.compOffAvailable = restored;
        } else if (pool === 'UNPAID') {
          nextBal.unpaidUsed = Math.max(0, roundHalfUnit((currentBal.unpaidUsed ?? 0) - application.workingDays));
        }

        tx.set(balRef, omitUndefined({ ...nextBal, updatedAt: serverTimestamp() }));
        tx.set(
          revRef,
          omitUndefined({
            employeeId: application.employeeId,
            ownerUid: currentBal.ownerUid,
            managerUid: currentBal.managerUid,
            leaveCode: application.leaveCode,
            txType: 'Leave Cancellation / Reversal',
            credits: application.workingDays,
            debits: 0,
            balanceAfter: restored,
            date: getTodayIST(),
            periodKey: reversalId,
            description: `Reversal for cancelled ${application.leaveCode} (${application.startDate} to ${application.endDate}) by ${actor.displayName}`,
            actorUid: actor.uid,
            createdAt: serverTimestamp(),
          })
        );

        tx.update(appRef, {
          status: 'Cancelled',
          reviewerUid: actor.uid,
          reviewerName: actor.displayName,
          reviewNote: 'Leave cancelled and balance restored',
          updatedAt: serverTimestamp(),
        });
      });

      await recordAuditLog({
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: 'APPROVED_LEAVE_REVERSED',
        targetCollection: 'leave_applications',
        targetId: application.id,
        details: `${actor.displayName} cancelled approved ${application.leaveCode} and restored ${application.workingDays}d to ${application.employeeName}.`,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `leave_applications/${application.id}`);
  }
}

export async function adjustEmployeeLeaveBalance(params: {
  employee: Employee;
  leaveCode: LeaveCode;
  delta: number;
  reason: string;
  actor: { uid: string; email: string };
}): Promise<void> {
  const { employee, leaveCode, delta, reason, actor } = params;
  const balRef = doc(db, 'leave_balances', employee.employeeId);
  const txId = makeId(`adj_${employee.employeeId}_${leaveCode}`);
  const txRef = doc(db, 'leave_transactions', txId);

  try {
    await runTransaction(db, async (tx) => {
      const balSnap = await tx.get(balRef);
      const currentBal: LeaveBalance = balSnap.exists()
        ? (balSnap.data() as LeaveBalance)
        : {
            employeeId: employee.employeeId,
            ownerUid: employee.uid,
            sickCredited: 0,
            sickUsed: 0,
            sickAvailable: 0,
            earnedCredited: 0,
            earnedUsed: 0,
            earnedAvailable: 0,
            compOffAvailable: 0,
          };

      const pool = getLeavePoolBucket(leaveCode);
      const nextBal: LeaveBalance = { ...currentBal, ownerUid: employee.uid || currentBal.ownerUid };
      let nextAvail = 0;

      if (pool === 'SC') {
        nextAvail = roundHalfUnit(Math.max(0, currentBal.sickAvailable + delta));
        if (delta > 0) nextBal.sickCredited = roundHalfUnit(currentBal.sickCredited + delta);
        if (delta < 0) nextBal.sickUsed = roundHalfUnit(currentBal.sickUsed + Math.abs(delta));
        nextBal.sickAvailable = nextAvail;
      } else if (pool === 'COMP_OFF') {
        nextAvail = roundHalfUnit(Math.max(0, (currentBal.compOffAvailable ?? 0) + delta));
        nextBal.compOffAvailable = nextAvail;
      } else {
        nextAvail = roundHalfUnit(Math.max(0, currentBal.earnedAvailable + delta));
        if (delta > 0) nextBal.earnedCredited = roundHalfUnit(currentBal.earnedCredited + delta);
        if (delta < 0) nextBal.earnedUsed = roundHalfUnit(currentBal.earnedUsed + Math.abs(delta));
        nextBal.earnedAvailable = nextAvail;
      }

      tx.set(balRef, omitUndefined({ ...nextBal, updatedAt: serverTimestamp() }));
      tx.set(
        txRef,
        omitUndefined({
          employeeId: employee.employeeId,
          ownerUid: employee.uid,
          leaveCode,
          txType: 'Admin Adjustment',
          credits: delta > 0 ? roundHalfUnit(delta) : 0,
          debits: delta < 0 ? roundHalfUnit(Math.abs(delta)) : 0,
          balanceAfter: nextAvail,
          date: getTodayIST(),
          periodKey: txId,
          description: reason,
          actorUid: actor.uid,
          createdAt: serverTimestamp(),
        })
      );
    });

    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'LEAVE_BALANCE_ADJUSTED',
      targetCollection: 'leave_balances',
      targetId: employee.employeeId,
      details: `Adjusted ${leaveCode} by ${delta > 0 ? `+${delta}` : delta}d for ${employee.fullName}. Reason: ${reason}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `leave_balances/${employee.employeeId}`);
  }
}

export async function runCompanyAccrualEngine(params: {
  employees: Employee[];
  leaveBalances: Record<string, LeaveBalance>;
  existingTransactions: LeaveTransaction[];
  leaveTypes: Record<LeaveCode, LeaveTypeConfig>;
  companySettings: IntegrationSetting | null;
  actor: { uid: string; email: string };
}): Promise<number> {
  const { employees, leaveBalances, existingTransactions, leaveTypes, companySettings, actor } = params;
  const todayIST = getTodayIST();
  const policyEffectiveDate = companySettings?.policyEffectiveDate || `${todayIST.slice(0, 4)}-01-01`;
  const creditDayOfMonth = companySettings?.creditDayOfMonth || 1;

  const existingByEmp = new Map<string, Set<string>>();
  for (const tx of existingTransactions) {
    if (!existingByEmp.has(tx.employeeId)) existingByEmp.set(tx.employeeId, new Set());
    existingByEmp.get(tx.employeeId)!.add(tx.periodKey);
  }

  let totalTransactionsWritten = 0;

  for (const emp of employees) {
    if (emp.employmentStatus === 'Inactive') continue;

    const currentBalance = leaveBalances[emp.employeeId] || {
      employeeId: emp.employeeId,
      ownerUid: emp.uid,
      sickCredited: 0,
      sickUsed: 0,
      sickAvailable: 0,
      earnedCredited: 0,
      earnedUsed: 0,
      earnedAvailable: 0,
      compOffAvailable: 0,
    };

    const plan = computeEmployeeAccrualPlan({
      employeeId: emp.employeeId,
      ownerUid: emp.uid,
      joiningDate: emp.joiningDate,
      currentBalance,
      existingPeriodKeys: existingByEmp.get(emp.employeeId) || new Set(),
      leaveTypes,
      policyEffectiveDate,
      creditDayOfMonth,
      todayIST,
      actorUid: actor.uid,
    });

    if (!plan || plan.transactions.length === 0) continue;

    try {
      await runTransaction(db, async (tx) => {
        const freshChecks = await Promise.all(
          plan.transactions.map((t) => tx.get(doc(db, 'leave_transactions', t.id!)))
        );
        const unrecorded = plan.transactions.filter((_, idx) => !freshChecks[idx].exists());
        if (unrecorded.length === 0) return;

        tx.set(
          doc(db, 'leave_balances', emp.employeeId),
          omitUndefined({
            ...plan.nextBalance,
            updatedAt: serverTimestamp(),
          })
        );

        for (const t of unrecorded) {
          tx.set(
            doc(db, 'leave_transactions', t.id!),
            omitUndefined({
              employeeId: t.employeeId,
              ownerUid: t.ownerUid,
              leaveCode: t.leaveCode,
              txType: t.txType,
              credits: t.credits,
              debits: t.debits,
              balanceAfter: t.balanceAfter,
              date: t.date,
              periodKey: t.periodKey,
              description: t.description,
              actorUid: actor.uid,
              createdAt: serverTimestamp(),
            })
          );
        }
        totalTransactionsWritten += unrecorded.length;
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `leave_balances/${emp.employeeId}`);
    }
  }

  if (totalTransactionsWritten > 0) {
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'LEAVE_ACCRUAL_ENGINE_RUN',
      targetCollection: 'leave_transactions',
      targetId: todayIST,
      details: `Processed ${totalTransactionsWritten} accrual & year-end cap entries.`,
    });
  }

  return totalTransactionsWritten;
}

export async function saveHolidayRecord(
  holiday: Holiday,
  actor: { uid: string; email: string }
): Promise<void> {
  const docId = holiday.id || `${holiday.date}_${holiday.appliesTo || 'All'}`;
  const path = `holidays/${docId}`;
  try {
    await setDoc(doc(db, 'holidays', docId), {
      date: holiday.date,
      name: holiday.name.trim(),
      appliesTo: holiday.appliesTo || 'All',
      optional: Boolean(holiday.optional),
      createdAt: holiday.createdAt || serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'HOLIDAY_SAVED',
      targetCollection: 'holidays',
      targetId: docId,
      details: `Configured public holiday "${holiday.name}" on ${holiday.date} (${holiday.appliesTo || 'All'}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteHolidayRecord(
  holidayId: string,
  actor: { uid: string; email: string }
): Promise<void> {
  const path = `holidays/${holidayId}`;
  try {
    await deleteDoc(doc(db, 'holidays', holidayId));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'HOLIDAY_DELETED',
      targetCollection: 'holidays',
      targetId: holidayId,
      details: `Removed public holiday ${holidayId}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveWorkspaceDoc(workspace: Workspace, actor: { uid: string; email: string }): Promise<void> {
  try {
    await setDoc(doc(db, 'workspaces', workspace.id), omitUndefined({ ...workspace, updatedAt: serverTimestamp() }));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'WORKSPACE_SAVED',
      targetCollection: 'workspaces',
      targetId: workspace.id,
      details: `Saved workspace ${workspace.name} (${workspace.type}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${workspace.id}`);
  }
}

export async function saveShiftDoc(shift: ShiftConfig, actor: { uid: string; email: string }): Promise<void> {
  try {
    await setDoc(doc(db, 'shifts', shift.id), omitUndefined({ ...shift, updatedAt: serverTimestamp() }));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'SHIFT_SAVED',
      targetCollection: 'shifts',
      targetId: shift.id,
      details: `Saved shift ${shift.name} (${shift.checkInOpens}–${shift.checkInDeadline}, ends ${shift.endTime}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shifts/${shift.id}`);
  }
}

export async function saveDepartmentDoc(dept: DepartmentConfig, actor: { uid: string; email: string }): Promise<void> {
  try {
    await setDoc(doc(db, 'departments', dept.id), omitUndefined(dept as unknown as Record<string, unknown>));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'DEPARTMENT_SAVED',
      targetCollection: 'departments',
      targetId: dept.id,
      details: `Saved department "${dept.name}" in The Roots.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `departments/${dept.id}`);
  }
}

export async function saveMonthReviewDoc(review: ReviewedMonth, actor: { uid: string; email: string }): Promise<void> {
  try {
    await setDoc(doc(db, 'month_reviews', review.month), omitUndefined(review as unknown as Record<string, unknown>));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: review.locked ? 'MONTH_COMPLIANCE_LOCKED' : 'MONTH_COMPLIANCE_UNLOCKED',
      targetCollection: 'month_reviews',
      targetId: review.month,
      details: `${review.month} compliance marked ${review.locked ? 'Reviewed / Locked' : 'Unlocked'} by ${review.reviewedBy}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `month_reviews/${review.month}`);
  }
}

export async function saveManagerProxyDoc(proxy: ManagerProxy, actor: { uid: string; email: string }): Promise<void> {
  try {
    await setDoc(
      doc(db, 'manager_proxies', proxy.id),
      omitUndefined({ ...proxy, createdAt: proxy.createdAt || serverTimestamp() })
    );
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'MANAGER_PROXY_UPDATED',
      targetCollection: 'manager_proxies',
      targetId: proxy.id,
      details: `${proxy.managerName} set proxy ${proxy.proxyName} (${proxy.startDate} to ${proxy.endDate}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `manager_proxies/${proxy.id}`);
  }
}

export async function savePcProxyDoc(proxy: PcProxy, actor: { uid: string; email: string }): Promise<void> {
  try {
    await setDoc(doc(db, 'pc_proxies', proxy.id), omitUndefined(proxy as unknown as Record<string, unknown>));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: proxy.active ? 'PC_PROXY_ASSIGNED' : 'PC_PROXY_REVOKED',
      targetCollection: 'pc_proxies',
      targetId: proxy.id,
      details: `P&C proxy ${proxy.proxyName} (${proxy.startDate} to ${proxy.endDate}, CTC=${proxy.includeCtc}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `pc_proxies/${proxy.id}`);
  }
}

export async function saveOfferDoc(offer: OfferRecord, actor: { uid: string; email: string }): Promise<void> {
  try {
    await setDoc(
      doc(db, 'offers', offer.id),
      omitUndefined({ ...offer, createdAt: offer.createdAt || serverTimestamp() })
    );
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'OFFER_SAVED',
      targetCollection: 'offers',
      targetId: offer.id,
      details: `Saved Launchpad offer for ${offer.candidateName} (${offer.stage}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `offers/${offer.id}`);
  }
}

export async function saveOnboardingProfileDoc(
  profile: OnboardingProfile,
  actor: { uid: string; email: string }
): Promise<void> {
  try {
    await setDoc(
      doc(db, 'onboarding_profiles', profile.id),
      omitUndefined({ ...profile, updatedAt: serverTimestamp() })
    );
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'ONBOARDING_PROFILE_SAVED',
      targetCollection: 'onboarding_profiles',
      targetId: profile.id,
      details: `Updated Launchpad profile for ${profile.candidateName} (Verification: ${profile.verificationStatus}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `onboarding_profiles/${profile.id}`);
  }
}

export async function deleteOnboardingDocs(offerId: string, profileId?: string): Promise<void> {
  try {
    if (profileId) {
      await deleteDoc(doc(db, 'onboarding_profiles', profileId));
    }
    await deleteDoc(doc(db, 'offers', offerId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `offers/${offerId}`);
  }
}

export async function saveAssetDoc(asset: AssetItem, actor: { uid: string; email: string }): Promise<void> {
  try {
    await setDoc(doc(db, 'assets', asset.id), omitUndefined(asset as unknown as Record<string, unknown>));
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'ASSET_UPDATED',
      targetCollection: 'assets',
      targetId: asset.id,
      details: `${asset.assetCode} (${asset.assetType}) status: ${asset.status}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `assets/${asset.id}`);
  }
}

export async function saveAssetTypeDoc(assetType: AssetTypeConfig): Promise<void> {
  try {
    await setDoc(doc(db, 'asset_types', assetType.id), assetType);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `asset_types/${assetType.id}`);
  }
}

export async function saveExitDoc(exitRec: ExitRecord, actor: { uid: string; email: string }): Promise<void> {
  try {
    await setDoc(
      doc(db, 'exits', exitRec.id),
      omitUndefined({
        ...exitRec,
        createdAt: exitRec.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: `OFFBOARDING_${exitRec.status.toUpperCase().replace(/\s+/g, '_')}`,
      targetCollection: 'exits',
      targetId: exitRec.id,
      details: `Offboarding ${exitRec.employeeName} (${exitRec.exitType}, LWD=${exitRec.lastWorkingDay}): ${exitRec.status}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `exits/${exitRec.id}`);
  }
}

export async function saveCareerMilestoneDoc(milestone: CareerMilestone): Promise<void> {
  try {
    await setDoc(doc(db, 'career_milestones', milestone.id), milestone);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `career_milestones/${milestone.id}`);
  }
}

export async function savePulsePinDoc(pin: PulsePin): Promise<void> {
  try {
    await setDoc(doc(db, 'pulse_pins', pin.id), omitUndefined(pin as unknown as Record<string, unknown>));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `pulse_pins/${pin.id}`);
  }
}

export async function deletePulsePinDoc(pinId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'pulse_pins', pinId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `pulse_pins/${pinId}`);
  }
}

export async function savePulseShareDoc(share: PulseShare): Promise<void> {
  try {
    await setDoc(doc(db, 'pulse_shares', share.id), omitUndefined(share as unknown as Record<string, unknown>));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `pulse_shares/${share.id}`);
  }
}

export async function savePreOnboardingFieldsDoc(fields: PreOnboardingFieldConfig[]): Promise<void> {
  try {
    await setDoc(doc(db, 'integration_settings', 'preonboarding_fields'), {
      settingKey: 'preonboarding_fields',
      fields,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'integration_settings/preonboarding_fields');
  }
}

export async function saveCompanyIntegrationSettings(
  settings: IntegrationSetting,
  actor: { uid: string; email: string }
): Promise<void> {
  const path = 'integration_settings/company';
  try {
    await setDoc(
      doc(db, 'integration_settings', 'company'),
      omitUndefined({
        ...settings,
        settingKey: 'company',
        approvedDomain: settings.approvedDomain?.trim().toLowerCase(),
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'COMPANY_SETTINGS_UPDATED',
      targetCollection: 'integration_settings',
      targetId: 'company',
      details: `Updated company, attendance, launchpad, offboarding, or RazorpayX settings.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveLeaveTypeConfig(
  leaveType: LeaveTypeConfig,
  actor: { uid: string; email: string }
): Promise<void> {
  const path = `leave_types/${leaveType.code}`;
  try {
    await setDoc(
      doc(db, 'leave_types', leaveType.code),
      omitUndefined({
        ...leaveType,
        updatedAt: serverTimestamp(),
      })
    );
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'LEAVE_POLICY_UPDATED',
      targetCollection: 'leave_types',
      targetId: leaveType.code,
      details: `Updated ${leaveType.code} policy (active=${leaveType.active}, monthlyCredit=${leaveType.monthlyCredit}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserRoleAndEmployeeLink(
  targetUser: UserAccount,
  role: UserRole,
  employeeId: string | undefined,
  actor: { uid: string; email: string },
  isLeadershipViewer?: boolean
): Promise<void> {
  const path = `users/${targetUser.uid}`;
  try {
    await setDoc(
      doc(db, 'users', targetUser.uid),
      omitUndefined({
        ...targetUser,
        role,
        employeeId: employeeId || undefined,
        isLeadershipViewer: Boolean(isLeadershipViewer),
        status: 'ACTIVE',
        updatedAt: serverTimestamp(),
      })
    );
    await recordAuditLog({
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: 'USER_ROLE_UPDATED',
      targetCollection: 'users',
      targetId: targetUser.uid,
      details: `Updated ${targetUser.email} role to ${role}${employeeId ? ` (linked ${employeeId})` : ''}.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  const path = `notifications/${id}`;
  try {
    await setDoc(doc(db, 'notifications', id), { read: true }, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function pushNotification(notif: Omit<AppNotification, 'id' | 'createdAt'>): Promise<void> {
  const id = makeId('notif');
  try {
    await setDoc(
      doc(db, 'notifications', id),
      omitUndefined({
        ...notif,
        createdAt: serverTimestamp(),
      })
    );
  } catch {
    // non-fatal
  }
}

export async function recordRazorpaySyncLog(log: Omit<SyncLog, 'id' | 'timestamp'>): Promise<void> {
  const id = makeId('sync');
  const path = `sync_logs/${id}`;
  try {
    await setDoc(doc(db, 'sync_logs', id), {
      ...log,
      timestamp: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
