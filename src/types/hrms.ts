export type UserRole = 'ADMIN' | 'HR' | 'FINANCE_ADMIN' | 'EMPLOYEE';
export type AccountStatus = 'ACTIVE' | 'PENDING_ONBOARDING' | 'DISABLED';

export type EmploymentType = 'Full-time' | 'Part-time' | 'Contract' | 'Intern';
export type EmploymentStatus = 'Active' | 'On Notice' | 'Inactive';
export type EmployeeCategory = 'office' | 'blue-collar';

export type WorkspaceType = 'Hybrid' | 'On-site';

export interface Workspace {
  id: string;
  name: string;
  type: WorkspaceType;
  address?: string;
  active: boolean;
  updatedAt?: unknown;
}

export type DayName = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';

export interface ShiftConfig {
  id: string;
  name: string;
  checkInOpens: string; // HH:mm IST
  startTime: string; // HH:mm IST
  checkInDeadline: string; // HH:mm IST
  endTime: string; // HH:mm IST
  weeklyOffDays: DayName[];
  allowedWorkspaces: string[]; // workspace IDs
  active: boolean;
  updatedAt?: unknown;
}

export interface DepartmentConfig {
  id: string;
  name: string;
  emoji: string;
  founderId: string; // EMP001, EMP002, EMP003
  dualFounderId?: string; // e.g., Founders' Office under Arvind & Pradeep
  headEmployeeId: string;
  groups?: Array<{
    name: string;
    memberIds: string[];
  }>;
  orderIndex: number;
}

export type AttendanceStatus =
  | 'Present'
  | 'Absent'
  | 'Half Day'
  | 'On Leave'
  | 'Weekly Off'
  | 'Holiday'
  | 'Missed';

export type WorkLocationType =
  | 'WFO'
  | 'WFH'
  | 'ON_SITE'
  | 'Leave'
  | 'Weekly Off'
  | 'Holiday'
  | 'Unassigned';

export type AttendanceSource =
  | 'Daily Patch'
  | 'Regularisation'
  | 'RazorpayX'
  | 'Manual Adjustment'
  | 'Leave System'
  | 'Schedule';

export type AttendanceCaptureSource = 'app' | 'biometric' | 'manual';

export type LeaveCode =
  | 'EL'
  | 'EL_HALF'
  | 'SC'
  | 'SC_HALF'
  | 'UNPAID'
  | 'PATERNITY'
  | 'MATERNITY'
  | 'BEREAVEMENT'
  | 'COMP_OFF';

export type LeaveDurationType = 'Full Day' | 'Half Day';
export type HalfDayPortion = 'First Half' | 'Second Half';
export type LeaveApplicationStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
export type LeaveTxType =
  | 'Monthly Credit'
  | 'Leave Deduction'
  | 'Leave Cancellation / Reversal'
  | 'Holiday Auto-Refund'
  | 'Admin Adjustment'
  | 'Year-end Expiry'
  | 'Year-end EL Cap';

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  employeeId?: string;
  isLeadershipViewer?: boolean;
  status: AccountStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
  lastLoginAt?: unknown;
}

export interface EmployeePersonalInfo {
  dateOfBirth?: string;
  gender?: 'Male' | 'Female' | 'Non-binary' | 'Prefer not to say' | string;
  maritalStatus?: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  bloodGroup?: string;
}

export interface EmployeeCtcSummary {
  annualCtcInr: number;
  monthlyGrossInr: number;
  razorpayXLink?: string;
  lastSyncedAt?: string;
}

export interface Employee {
  employeeId: string;
  uid?: string;
  fullName: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
  designation: string;
  department: string;
  employmentType: EmploymentType;
  employmentStatus: EmploymentStatus;
  employeeCategory: EmployeeCategory;
  workspaceId: string; // Required link to Workspace ('ws_greenhouse' | 'ws_farm1' | 'ws_farm2')
  workspaceEffectiveDate?: string; // YYYY-MM-DD when workspace transfer took effect
  previousWorkspaceId?: string;
  shiftId: string; // Required link to ShiftConfig
  shiftEffectiveDate?: string;
  joiningDate: string; // YYYY-MM-DD IST
  reportingManagerId?: string;
  reportingManager?: string;
  dottedManagerId?: string; // Dual-reporting dotted line manager (e.g., Jhalak -> Arvind)
  groupName?: string; // e.g., 'Admin' group under Bhavesh
  isEa?: boolean; // Executive Assistant badge on Founder card (Fiza)
  hasCrewPlaceholder?: boolean; // Farm crew · 40+ indicator (Ashwin)
  managerUid?: string;
  officeLocation?: string;
  probationMonths?: number;
  probationEndDate?: string; // YYYY-MM-DD
  probationStatus?: 'On Probation' | 'Extended' | 'Confirmed' | 'Not Confirmed';
  exitDate?: string; // YYYY-MM-DD (Last Working Day)
  exitType?: 'Voluntary resignation' | 'Probation exit' | 'Termination';
  isLeadershipViewer?: boolean;
  ctcSummary?: EmployeeCtcSummary;
  personalInfo?: EmployeePersonalInfo;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id?: string;
  employeeId: string;
  employeeName: string;
  department: string;
  ownerUid?: string;
  managerUid?: string;
  date: string; // YYYY-MM-DD IST
  checkIn?: string; // HH:mm IST
  checkOut?: string;
  checkInEpochMs?: number; // Server IST epoch for strict 5-min undo/switch window
  workingMinutes?: number;
  status: AttendanceStatus;
  workLocation: WorkLocationType;
  workspaceId?: string;
  shiftId?: string;
  shiftName?: string;
  source: AttendanceSource;
  attendanceSource: AttendanceCaptureSource;
  regularised?: boolean;
  missed?: boolean;
  isLate?: boolean;
  adjustmentReason?: string;
  adjustedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type WeekKey = 'WEEK_1' | 'WEEK_2' | 'WEEK_3' | 'WEEK_4';
export type ScheduledDayMode = 'WFO' | 'WFH' | 'ON_SITE' | 'Weekly Off';

export type WeekdayRow = Record<'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday', 'WFO' | 'WFH'> & {
  Saturday?: ScheduledDayMode;
};

export interface WeeklyScheduleMatrix {
  WEEK_1: WeekdayRow;
  WEEK_2: WeekdayRow;
  WEEK_3: WeekdayRow;
  WEEK_4: WeekdayRow;
}

export interface WorkSchedule {
  id?: string;
  scope: 'COMPANY_DEFAULT' | 'EMPLOYEE_OVERRIDE';
  employeeId?: string;
  name: string;
  weeks: WeeklyScheduleMatrix;
  fifthWeekRule: WeekKey;
  weeklyOffDays: DayName[];
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface WorkLocationRecord {
  id?: string;
  employeeId: string;
  employeeName: string;
  ownerUid?: string;
  managerUid?: string;
  date: string; // YYYY-MM-DD IST
  scheduledLocation: 'WFO' | 'WFH' | 'ON_SITE' | 'Leave' | 'Weekly Off' | 'Holiday';
  actualLocation: 'WFO' | 'WFH' | 'ON_SITE' | 'Leave' | 'Weekly Off' | 'Holiday' | 'Pending' | 'Missed';
  exceptionReason?: string;
  isException: boolean;
  updatedBy?: string;
  updatedAt?: unknown;
}

export type RequestApprovalStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';

export interface ExtraWfhRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  month: string; // YYYY-MM
  date: string; // YYYY-MM-DD (requested WFO->WFH date)
  reason: string;
  approverEmployeeId?: string;
  approverName?: string;
  status: RequestApprovalStatus;
  reviewerName?: string;
  reviewNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RegularisationRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  month: string; // YYYY-MM
  date: string; // YYYY-MM-DD
  requestedLocation: 'WFO' | 'WFH' | 'ON_SITE';
  reason: string;
  approverEmployeeId?: string;
  approverName?: string;
  status: RequestApprovalStatus;
  reviewerName?: string;
  reviewNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReviewedMonth {
  month: string; // YYYY-MM
  locked: boolean;
  reviewedBy: string;
  reviewedAt: string;
  notes?: string;
}

export interface ManagerProxy {
  id: string;
  managerEmployeeId: string;
  managerName: string;
  proxyEmployeeId: string;
  proxyName: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  active: boolean;
  createdAt?: unknown;
}

export interface PcProxy {
  id: string;
  proxyEmployeeId: string;
  proxyName: string;
  startDate: string;
  endDate: string;
  includeCtc: boolean;
  revokedAt?: string;
  active: boolean;
  createdBy: string;
}

export interface LeaveTypeConfig {
  code: LeaveCode;
  name: string;
  monthlyCredit: number;
  annualCap?: number;
  fixedAllowanceDays?: number;
  carryoverMonthToMonth: boolean;
  carryoverYearToYear: boolean;
  yearEndExpiry: boolean;
  maxAccumulationLimit?: number;
  paid: boolean;
  parkedPlaceholder?: boolean;
  active: boolean;
  updatedAt?: unknown;
}

export interface LeaveBalance {
  employeeId: string;
  ownerUid?: string;
  managerUid?: string;
  sickCredited: number; // S/C
  sickUsed: number;
  sickAvailable: number;
  earnedCredited: number; // EL
  earnedUsed: number;
  earnedAvailable: number;
  compOffAvailable?: number;
  unpaidUsed?: number;
  specialLeaveUsed?: Record<string, number>;
  lastCreditedMonth?: string; // YYYY-MM
  lastExpiryYear?: number;
  updatedAt?: unknown;
}

export interface LeaveTransaction {
  id?: string;
  employeeId: string;
  ownerUid?: string;
  managerUid?: string;
  leaveCode: LeaveCode;
  txType: LeaveTxType;
  credits: number;
  debits: number;
  balanceAfter: number;
  date: string; // YYYY-MM-DD IST
  periodKey: string;
  description: string;
  actorUid: string;
  createdAt?: unknown;
}

export interface LeaveApplication {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  applicantUid: string;
  approverEmployeeId?: string;
  approverName?: string;
  approverUid?: string;
  dottedNotifyEmployeeId?: string;
  leaveCode: LeaveCode;
  startDate: string;
  endDate: string;
  durationType: LeaveDurationType;
  halfDayPortion?: HalfDayPortion;
  workingDays: number;
  reason: string;
  attachmentName?: string;
  status: LeaveApplicationStatus;
  reviewerUid?: string;
  reviewerName?: string;
  reviewNote?: string;
  appliedAt?: unknown;
  updatedAt?: unknown;
}

export type HolidayScope = 'All' | string; // 'All' or workspaceId ('ws_greenhouse', 'ws_farm1', 'ws_farm2')

export interface Holiday {
  id?: string;
  date: string; // YYYY-MM-DD
  name: string;
  appliesTo: HolidayScope;
  optional: boolean;
  createdAt?: unknown;
}

export type LaunchpadStage =
  | 'OFFER_ROLLED_OUT'
  | 'PROFILE_CREATED'
  | 'INVITE_SCHEDULED'
  | 'PRE_ONBOARDING_SUBMITTED'
  | 'FINANCE_VERIFICATION'
  | 'ID_AND_EMAIL_READY'
  | 'DAY_1_ACTIVE'
  | 'PROBATION'
  | 'CONFIRMED'
  | 'EXTENDED'
  | 'NOT_CONFIRMED'
  | 'DID_NOT_JOIN';

export interface OfferRecord {
  id: string;
  candidateName: string;
  personalEmail: string;
  phone?: string;
  designation: string;
  department: string;
  workspaceId: string;
  shiftId: string;
  reportingManagerId: string;
  expectedJoiningDate: string;
  offeredCtcInr: number;
  sourceChannel: string; // LinkedIn, Referral, Campus, Agency, Direct
  offerStatus: 'Offered' | 'Accepted' | 'Declined' | 'No-show';
  offerSentDate: string;
  timeToHireDays: number;
  isExistingEmployee?: boolean;
  employeeId?: string;
  stage: LaunchpadStage;
  startedDay1EarlyReason?: string;
  createdAt?: unknown;
}

export interface PreOnboardingFieldConfig {
  key: string;
  label: string;
  required: boolean;
  enabled: boolean;
  masked?: boolean;
}

export interface OnboardingChecklistItem {
  id: string;
  group: 'A' | 'B' | 'C' | 'D';
  groupTitle: string;
  label: string;
  done: boolean;
  completedBy?: string;
  completedAt?: string;
}

export interface OnboardingProfile {
  id: string;
  offerId?: string;
  employeeId?: string;
  candidateName: string;
  personalEmail: string;
  suggestedArlEmail?: string;
  gender?: string;
  dateOfBirth?: string;
  phone?: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  panMasked?: string; // e.g., XXXXX1234F
  aadhaarLast4?: string; // e.g., XXXX-XXXX-4812
  bankAccountLast4?: string;
  bankIfsc?: string;
  educationSummary?: string;
  previousEmployment?: string;
  idCardPhotoSubmitted?: boolean;
  verificationStatus: 'Draft' | 'Submitted' | 'Finance Verified' | 'Sent Back';
  financeNote?: string;
  verifiedBy?: string;
  checklist: OnboardingChecklistItem[];
  probationDecision?: 'Confirmed' | 'Extended' | 'Not Confirmed';
  probationExtensionDays?: 30 | 60 | 90;
  probationEmailDraft?: string;
  updatedAt?: unknown;
}

export interface AssetTypeConfig {
  id: string;
  name: string;
  active: boolean;
}

export interface AssetItem {
  id: string;
  assetCode: string;
  assetType: string;
  brandModel: string;
  serialNumber: string;
  assignedEmployeeId?: string;
  assignedEmployeeName?: string;
  issuedDate?: string;
  returnedDate?: string;
  status: 'Available' | 'Assigned' | 'Returned' | 'Damaged';
  notes?: string;
}

export interface ExitRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  exitType: 'Voluntary resignation' | 'Probation exit' | 'Termination';
  exitReasonCategory: string;
  resignationDate: string;
  acceptedDate: string;
  noticePeriodDays: number; // Record-only (does not auto-calculate LWD)
  lastWorkingDay: string; // Mandatory manual entry
  isRegrettableAttrition: boolean;
  status: 'Serving notice' | 'Exited' | 'Cancelled';
  cancelReason?: string;
  relievingLetterRef?: string;
  experienceLetterRef?: string;
  exitChecklist: Array<{ id: string; label: string; done: boolean }>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CareerMilestone {
  id: string;
  employeeId: string;
  date: string;
  title: string;
  detail: string;
  category: 'joining' | 'confirmation' | 'extension' | 'role_change' | 'workspace_transfer' | 'manager_change' | 'exit';
}

export type PulseMetricKey =
  | 'headcount'
  | 'new_joiners'
  | 'attrition_rate'
  | 'offer_to_join'
  | 'avg_ctc'
  | 'wfo_compliance'
  | 'leave_utilisation';

export type PulseGroupBy =
  | 'department'
  | 'designation'
  | 'reportingManager'
  | 'month'
  | 'gender'
  | 'workspace'
  | 'tenure'
  | 'status';

export type PulseChartType = 'bar' | 'pie' | 'line' | 'kpi';

export interface PulsePin {
  id: string;
  title: string;
  viewMode: 'chart' | 'table';
  chartType?: PulseChartType;
  metric: PulseMetricKey;
  groupBy: PulseGroupBy;
  workspaceFilter?: string;
  selectedColumns?: string[];
  createdBy: string;
  createdAt: string;
}

export interface PulseShare {
  id: string;
  title: string;
  mode: 'Live' | 'Snapshot';
  includeCtc: boolean;
  expiresAt?: string;
  revoked: boolean;
  snapshotSummary?: string;
  createdBy: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  recipientUid?: string;
  recipientEmployeeId?: string;
  recipientRole: 'ALL' | 'ADMIN' | 'HR' | 'FINANCE_ADMIN' | 'USER';
  title: string;
  message: string;
  category: 'leave' | 'attendance' | 'schedule' | 'launchpad' | 'offboarding' | 'system';
  read: boolean;
  link?: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  details: string;
  timestamp?: unknown;
}

export interface IntegrationSetting {
  settingKey: string;
  companyName?: string;
  companyLogoUrl?: string;
  approvedDomain?: string;
  timezone?: string;
  creditDayOfMonth?: number;
  policyEffectiveDate?: string;
  maxLeaveDaysBack?: number | null; // blank = unlimited
  monthlyExtraWfhLimit?: number; // default 2
  monthlyRegularisationLimit?: number; // default 3
  undoWindowMinutes?: number; // default 5
  defaultProbationMonths?: number; // default 3
  employeeIdPrefix?: string; // default 'ARL'
  nextEmployeeNumber?: number; // e.g., 31
  exitReasonCategories?: string[];
  probationTemplates?: {
    confirmed: string;
    extended: string;
    notConfirmed: string;
  };
  syncFrequency?: 'Manual' | 'Hourly' | 'Daily';
  syncDirection?: 'READ_ONLY_FROM_RAZORPAYX';
  adminUid?: string;
  pcAdminEmployeeId?: string; // Single P&C Admin (Bhavesh EMP028)
  updatedAt?: unknown;
}

export interface SyncLog {
  id: string;
  provider: 'RazorpayX Payroll';
  status: 'SUCCESS' | 'FAILED' | 'NOT_CONFIGURED' | 'PERMISSION_REQUIRED';
  recordsSynced: number;
  message: string;
  triggeredBy: string;
  timestamp?: unknown;
}

export interface RazorpayXStatusResponse {
  provider: string;
  configured: boolean;
  baseUrl: string;
  syncDirection: 'READ_ONLY_FROM_RAZORPAYX';
  requiredEnvVars: string[];
  documentedAuthFormat: string;
  setupInstructions: string[];
}
