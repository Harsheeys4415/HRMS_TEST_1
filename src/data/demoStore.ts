import {
  AppNotification,
  AssetItem,
  AssetTypeConfig,
  AttendanceRecord,
  AuditLog,
  CareerMilestone,
  DepartmentConfig,
  Employee,
  EmploymentType,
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
  OnboardingChecklistItem,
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
import { addDaysIST, addMonthsIST, getTodayIST } from '../utils/istDate';
import { DEFAULT_LEAVE_TYPES } from '../utils/leaveEngine';
import { DEFAULT_COMPANY_SCHEDULE, resolveScheduledWorkLocation } from '../utils/workSchedule';

export const DEFAULT_PREONBOARDING_FIELDS: PreOnboardingFieldConfig[] = [
  { key: 'gender', label: 'Gender', required: true, enabled: true },
  { key: 'dateOfBirth', label: 'Date of Birth', required: true, enabled: true },
  { key: 'phone', label: 'Personal Phone Number', required: true, enabled: true },
  { key: 'address', label: 'Current Residential Address', required: true, enabled: true },
  { key: 'emergencyContactName', label: 'Emergency Contact Name & Phone', required: true, enabled: true },
  { key: 'panMasked', label: 'PAN Card Number (masked display)', required: true, enabled: true, masked: true },
  { key: 'aadhaarLast4', label: 'Aadhaar Number (only last 4 stored/shown)', required: true, enabled: true, masked: true },
  { key: 'bankAccountLast4', label: 'Bank Account (last 4) & IFSC', required: true, enabled: true, masked: true },
  { key: 'educationSummary', label: 'Highest Qualification & Institution', required: false, enabled: true },
  { key: 'previousEmployment', label: 'Previous Employer & Last Role', required: false, enabled: true },
  { key: 'idCardPhotoSubmitted', label: 'ID Card Headshot Confirmed', required: true, enabled: true },
];

export const DEFAULT_ONBOARDING_CHECKLIST: OnboardingChecklistItem[] = [
  // Group A: Before Day 1
  { id: 'chk_a1', group: 'A', groupTitle: 'A. Before Day 1', label: 'Send Pre-Onboarding Invite (T-7)', done: false },
  { id: 'chk_a2', group: 'A', groupTitle: 'A. Before Day 1', label: 'Personal & statutory details submitted by candidate', done: false },
  { id: 'chk_a3', group: 'A', groupTitle: 'A. Before Day 1', label: 'Finance verification completed (PAN / Aadhaar / Bank)', done: false },
  { id: 'chk_a4', group: 'A', groupTitle: 'A. Before Day 1', label: 'Auto-generate ARL Employee ID', done: false },
  { id: 'chk_a5', group: 'A', groupTitle: 'A. Before Day 1', label: 'Create @agresearchlabs.com Google Workspace account', done: false },
  { id: 'chk_a6', group: 'A', groupTitle: 'A. Before Day 1', label: 'Provision Laptop / SIM card & record in Assets Register', done: false },
  { id: 'chk_a7', group: 'A', groupTitle: 'A. Before Day 1', label: 'Assign Workspace & Shift timing', done: false },
  // Group B: Day 1 Welcome
  { id: 'chk_b1', group: 'B', groupTitle: 'B. Day 1 Welcome', label: 'Welcome huddle & badge / access card handover', done: false },
  { id: 'chk_b2', group: 'B', groupTitle: 'B. Day 1 Welcome', label: 'Add to ARL Slack / Google Chat channels', done: false },
  { id: 'chk_b3', group: 'B', groupTitle: 'B. Day 1 Welcome', label: 'Confirm first Daily Patch check-in', done: false },
  { id: 'chk_b4', group: 'B', groupTitle: 'B. Day 1 Welcome', label: 'Manager 1:1 role walkthrough scheduled', done: false },
  { id: 'chk_b5', group: 'B', groupTitle: 'B. Day 1 Welcome', label: 'Greenhouse / Farm safety & biosecurity orientation', done: false },
  { id: 'chk_b6', group: 'B', groupTitle: 'B. Day 1 Welcome', label: 'Verify RazorpayX Payroll profile & bank mandate', done: false },
  // Group C: Week 1 Setup
  { id: 'chk_c1', group: 'C', groupTitle: 'C. Week 1 Setup', label: 'IT security, 2FA & drive access verified', done: false },
  { id: 'chk_c2', group: 'C', groupTitle: 'C. Week 1 Setup', label: 'Signed NDA, Offer Letter & Code of Conduct archived', done: false },
  { id: 'chk_c3', group: 'C', groupTitle: 'C. Week 1 Setup', label: 'Hybrid WFO / Farm roster expectation briefed', done: false },
  { id: 'chk_c4', group: 'C', groupTitle: 'C. Week 1 Setup', label: '30-60-90 day goals aligned with Reporting Manager', done: false },
  { id: 'chk_c5', group: 'C', groupTitle: 'C. Week 1 Setup', label: 'ID card printed and issued', done: false },
  { id: 'chk_c6', group: 'C', groupTitle: 'C. Week 1 Setup', label: 'Cross-team Roots org tour completed', done: false },
  // Group D: Month 1 Check-in
  { id: 'chk_d1', group: 'D', groupTitle: 'D. Month 1 Check-in', label: 'P&C 30-day pulse check-in completed', done: false },
  { id: 'chk_d2', group: 'D', groupTitle: 'D. Month 1 Check-in', label: 'Manager early feedback logged', done: false },
  { id: 'chk_d3', group: 'D', groupTitle: 'D. Month 1 Check-in', label: 'Statutory PF / ESIC / PT registration confirmed', done: false },
  { id: 'chk_d4', group: 'D', groupTitle: 'D. Month 1 Check-in', label: 'Emergency contact & medical info verified', done: false },
  { id: 'chk_d5', group: 'D', groupTitle: 'D. Month 1 Check-in', label: 'Probation review reminder set for Day 83', done: false },
  { id: 'chk_d6', group: 'D', groupTitle: 'D. Month 1 Check-in', label: 'All onboarding documents marked complete', done: false },
];

export const DEFAULT_EXIT_CHECKLIST = [
  { id: 'ex_1', label: 'Knowledge transfer & handover signed off by manager', done: false },
  { id: 'ex_2', label: 'Company laptop, charger & peripherals returned', done: false },
  { id: 'ex_3', label: 'Company SIM card / ID badge / keys collected', done: false },
  { id: 'ex_4', label: 'Reassign or settle open direct reports in The Roots', done: false },
  { id: 'ex_5', label: 'Revoke Google Workspace, Slack & repository access on LWD', done: false },
  { id: 'ex_6', label: 'Full & Final settlement data shared with Finance', done: false },
];

export interface DemoState {
  companySettings: IntegrationSetting;
  workspaces: Workspace[];
  shifts: ShiftConfig[];
  departments: DepartmentConfig[];
  preOnboardingFields: PreOnboardingFieldConfig[];
  assetTypes: AssetTypeConfig[];
  users: UserAccount[];
  employees: Employee[];
  attendance: AttendanceRecord[];
  workSchedules: WorkSchedule[];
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
}

interface RawMemberSeed {
  employeeId: string;
  fullName: string;
  email: string;
  designation: string;
  department: string;
  reportingManagerId?: string;
  dottedManagerId?: string;
  groupName?: string;
  isEa?: boolean;
  hasCrewPlaceholder?: boolean;
  workspaceId?: string;
  shiftId?: string;
  role: UserRole;
  isLeadershipViewer?: boolean;
  employmentType?: EmploymentType;
  gender?: string;
  annualCtcInr: number;
  joiningDateOffsetMonths: number;
  phone: string;
  avatarUrl?: string;
}

const AGRESEARCH_LABS_SEEDS: RawMemberSeed[] = [
  // Founders (Section 5: EMP001 Arun #2e7d4f, EMP002 Arvind #1d6a8c, EMP003 Pradeep #b5532f)
  {
    employeeId: 'EMP001',
    fullName: 'Arun Holla',
    email: 'arun.holla@agresearchlabs.com',
    designation: 'Founder / CTO · Tech & Farm Ops',
    department: 'Founders',
    role: 'ADMIN',
    gender: 'Male',
    annualCtcInr: 4800000,
    joiningDateOffsetMonths: 36,
    phone: '+91 98450 10001',
  },
  {
    employeeId: 'EMP002',
    fullName: 'Arvind Narayanan',
    email: 'arvind.narayanan@agresearchlabs.com',
    designation: 'Founder · Commercial & Finance',
    department: 'Founders',
    role: 'ADMIN',
    gender: 'Male',
    annualCtcInr: 4800000,
    joiningDateOffsetMonths: 36,
    phone: '+91 98450 10002',
  },
  {
    employeeId: 'EMP003',
    fullName: 'Pradeep Ram',
    email: 'pradeep.ram@agresearchlabs.com',
    designation: 'Founder · Corporate Ops & International',
    department: 'Founders',
    role: 'ADMIN',
    gender: 'Male',
    annualCtcInr: 4800000,
    joiningDateOffsetMonths: 36,
    phone: '+91 98450 10003',
  },
  {
    employeeId: 'EMP004',
    fullName: 'Fiza',
    email: 'fiza@agresearchlabs.com',
    designation: 'Executive Assistant',
    department: "Founders' Office",
    reportingManagerId: 'EMP002',
    isEa: true,
    role: 'EMPLOYEE',
    gender: 'Female',
    annualCtcInr: 1150000,
    joiningDateOffsetMonths: 14,
    phone: '+91 98450 10004',
    avatarUrl: '/src/assets/images/avatar_demo_priya_1795232742755.jpg',
  },

  // Production (9 people under Arun Holla EMP001)
  {
    employeeId: 'EMP005',
    fullName: 'Gowtham',
    email: 'gowtham@agresearchlabs.com',
    designation: 'Production Lead',
    department: 'Production',
    reportingManagerId: 'EMP001',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 2200000,
    joiningDateOffsetMonths: 24,
    phone: '+91 98450 10005',
  },
  {
    employeeId: 'EMP006',
    fullName: 'Ashwin',
    email: 'ashwin@agresearchlabs.com',
    designation: 'Farm Supervisor',
    department: 'Production',
    reportingManagerId: 'EMP005',
    hasCrewPlaceholder: true,
    workspaceId: 'ws_farm1',
    shiftId: 'shift_farm_morning',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 950000,
    joiningDateOffsetMonths: 18,
    phone: '+91 98450 10006',
  },
  {
    employeeId: 'EMP007',
    fullName: 'Pratik',
    email: 'pratik@agresearchlabs.com',
    designation: 'Automation (E2E)',
    department: 'Production',
    reportingManagerId: 'EMP001',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 2100000,
    joiningDateOffsetMonths: 22,
    phone: '+91 98450 10007',
    avatarUrl: '/src/assets/images/avatar_demo_rohan_1795232743092.jpg',
  },
  {
    employeeId: 'EMP008',
    fullName: 'Saikarthik Pandipati',
    email: 'saikarthik.p@agresearchlabs.com',
    designation: 'Embedded & Electronics Engineer',
    department: 'Production',
    reportingManagerId: 'EMP007',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 1350000,
    joiningDateOffsetMonths: 15,
    phone: '+91 98450 10008',
  },
  {
    employeeId: 'EMP009',
    fullName: 'Souradip Chakroborty',
    email: 'souradip.c@agresearchlabs.com',
    designation: 'Mechatronics Engineer',
    department: 'Production',
    reportingManagerId: 'EMP007',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 1280000,
    joiningDateOffsetMonths: 12,
    phone: '+91 98450 10009',
  },
  {
    employeeId: 'EMP010',
    fullName: 'Harinand P',
    email: 'harinand.p@agresearchlabs.com',
    designation: 'Vision & Automation Engineer',
    department: 'Production',
    reportingManagerId: 'EMP007',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 1320000,
    joiningDateOffsetMonths: 11,
    phone: '+91 98450 10010',
  },
  {
    employeeId: 'EMP011',
    fullName: 'Arunkumar Nunavth',
    email: 'arunkumar.n@agresearchlabs.com',
    designation: 'Embedded & Electronics Engineer',
    department: 'Production',
    reportingManagerId: 'EMP007',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 1180000,
    joiningDateOffsetMonths: 9,
    phone: '+91 98450 10011',
  },
  {
    employeeId: 'EMP012',
    fullName: 'Kartik',
    email: 'kartik@agresearchlabs.com',
    designation: 'Project Manager',
    department: 'Production',
    reportingManagerId: 'EMP001',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 1850000,
    joiningDateOffsetMonths: 20,
    phone: '+91 98450 10012',
  },
  {
    employeeId: 'EMP013',
    fullName: 'Sagar Naik',
    email: 'sagar.naik@agresearchlabs.com',
    designation: 'Civil Engineer',
    department: 'Production',
    reportingManagerId: 'EMP012',
    workspaceId: 'ws_farm2',
    shiftId: 'shift_farm_morning',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 1050000,
    joiningDateOffsetMonths: 10,
    phone: '+91 98450 10013',
  },

  // Sales (4 people under Arvind Narayanan EMP002)
  {
    employeeId: 'EMP014',
    fullName: 'Bharammappa',
    email: 'bharammappa@agresearchlabs.com',
    designation: 'Sales Manager',
    department: 'Sales',
    reportingManagerId: 'EMP002',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 2050000,
    joiningDateOffsetMonths: 24,
    phone: '+91 98450 10014',
  },
  {
    employeeId: 'EMP015',
    fullName: 'Imzan',
    email: 'imzan@agresearchlabs.com',
    designation: 'Sales',
    department: 'Sales',
    reportingManagerId: 'EMP014',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 920000,
    joiningDateOffsetMonths: 14,
    phone: '+91 98450 10015',
  },
  {
    employeeId: 'EMP016',
    fullName: 'Ramesh',
    email: 'ramesh@agresearchlabs.com',
    designation: 'Sales',
    department: 'Sales',
    reportingManagerId: 'EMP014',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 900000,
    joiningDateOffsetMonths: 13,
    phone: '+91 98450 10016',
  },
  {
    employeeId: 'EMP017',
    fullName: 'Ashitosh',
    email: 'ashitosh@agresearchlabs.com',
    designation: 'Sales',
    department: 'Sales',
    reportingManagerId: 'EMP014',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 860000,
    joiningDateOffsetMonths: 8,
    phone: '+91 98450 10017',
  },

  // Finance & Legal (3 people under Arvind Narayanan EMP002)
  {
    employeeId: 'EMP018',
    fullName: 'Harsha',
    email: 'harsha@agresearchlabs.com',
    designation: 'Finance & Legal',
    department: 'Finance & Legal',
    reportingManagerId: 'EMP002',
    role: 'FINANCE_ADMIN', // Verified Finance Admin role for Launchpad verification queue
    gender: 'Male',
    annualCtcInr: 1950000,
    joiningDateOffsetMonths: 21,
    phone: '+91 98450 10018',
  },
  {
    employeeId: 'EMP019',
    fullName: 'Dhara',
    email: 'dhara@agresearchlabs.com',
    designation: 'Finance',
    department: 'Finance & Legal',
    reportingManagerId: 'EMP018',
    role: 'EMPLOYEE',
    gender: 'Female',
    annualCtcInr: 1100000,
    joiningDateOffsetMonths: 12,
    phone: '+91 98450 10019',
  },
  {
    employeeId: 'EMP020',
    fullName: 'Meenal',
    email: 'meenal@agresearchlabs.com',
    designation: 'Legal Associate',
    department: 'Finance & Legal',
    reportingManagerId: 'EMP018',
    role: 'EMPLOYEE',
    gender: 'Female',
    annualCtcInr: 1080000,
    joiningDateOffsetMonths: 10,
    phone: '+91 98450 10020',
  },

  // Marketing (2 people under Arvind Narayanan EMP002)
  {
    employeeId: 'EMP021',
    fullName: 'Gokul',
    email: 'gokul@agresearchlabs.com',
    designation: 'Marketing Manager',
    department: 'Marketing',
    reportingManagerId: 'EMP002',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 1850000,
    joiningDateOffsetMonths: 19,
    phone: '+91 98450 10021',
  },
  {
    employeeId: 'EMP022',
    fullName: 'Kartik K',
    email: 'kartik.k@agresearchlabs.com',
    designation: 'Senior Lead, Digital Marketing',
    department: 'Marketing',
    reportingManagerId: 'EMP021',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 1250000,
    joiningDateOffsetMonths: 11,
    phone: '+91 98450 10022',
  },

  // Branding & Design (3 people under Arvind Narayanan EMP002)
  {
    employeeId: 'EMP023',
    fullName: 'Somya',
    email: 'somya@agresearchlabs.com',
    designation: 'Design Associate',
    department: 'Branding & Design',
    reportingManagerId: 'EMP002',
    role: 'EMPLOYEE',
    gender: 'Female',
    annualCtcInr: 1180000,
    joiningDateOffsetMonths: 16,
    phone: '+91 98450 10023',
  },
  {
    employeeId: 'EMP024',
    fullName: 'Rajeshwari M',
    email: 'rajeshwari.m@agresearchlabs.com',
    designation: 'Design Associate',
    department: 'Branding & Design',
    reportingManagerId: 'EMP023',
    role: 'EMPLOYEE',
    gender: 'Female',
    annualCtcInr: 890000,
    joiningDateOffsetMonths: 9,
    phone: '+91 98450 10024',
  },
  {
    employeeId: 'EMP025',
    fullName: 'Varma',
    email: 'varma@agresearchlabs.com',
    designation: 'Video Production Associate',
    department: 'Branding & Design',
    reportingManagerId: 'EMP002',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 960000,
    joiningDateOffsetMonths: 11,
    phone: '+91 98450 10025',
  },

  // IR & Growth (1 person under Arvind Narayanan EMP002)
  {
    employeeId: 'EMP026',
    fullName: 'Tasneem',
    email: 'tasneem@agresearchlabs.com',
    designation: 'Sr. Investor Relations & Growth Associate',
    department: 'IR & Growth',
    reportingManagerId: 'EMP002',
    role: 'EMPLOYEE',
    isLeadershipViewer: true,
    gender: 'Female',
    annualCtcInr: 1550000,
    joiningDateOffsetMonths: 15,
    phone: '+91 98450 10026',
  },

  // Founders' Office (Section 5: Jhalak main Pradeep EMP003 + dotted-line Arvind EMP002)
  {
    employeeId: 'EMP027',
    fullName: 'Jhalak',
    email: 'jhalak@agresearchlabs.com',
    designation: 'Operations & People',
    department: "Founders' Office",
    reportingManagerId: 'EMP003',
    dottedManagerId: 'EMP002',
    role: 'EMPLOYEE',
    isLeadershipViewer: true,
    gender: 'Female',
    annualCtcInr: 1650000,
    joiningDateOffsetMonths: 18,
    phone: '+91 98450 10027',
    avatarUrl: '/src/assets/images/avatar_demo_meera_1795232743395.jpg',
  },

  // People & Culture (Single P&C Admin = Bhavesh EMP028; Shweta & Azma in Admin group)
  {
    employeeId: 'EMP028',
    fullName: 'Bhavesh',
    email: 'bhavesh@agresearchlabs.com',
    designation: 'People & Culture',
    department: 'People & Culture',
    reportingManagerId: 'EMP003',
    role: 'HR',
    gender: 'Male',
    annualCtcInr: 1800000,
    joiningDateOffsetMonths: 20,
    phone: '+91 98450 10028',
  },
  {
    employeeId: 'EMP029',
    fullName: 'Shweta',
    email: 'shweta@agresearchlabs.com',
    designation: 'Admin Associate',
    department: 'People & Culture',
    reportingManagerId: 'EMP028',
    groupName: 'Admin',
    role: 'EMPLOYEE',
    gender: 'Female',
    annualCtcInr: 720000,
    joiningDateOffsetMonths: 12,
    phone: '+91 98450 10029',
  },
  {
    employeeId: 'EMP030',
    fullName: 'Azma',
    email: 'azma@agresearchlabs.com',
    designation: 'Admin',
    department: 'People & Culture',
    reportingManagerId: 'EMP028',
    groupName: 'Admin',
    role: 'EMPLOYEE',
    gender: 'Female',
    annualCtcInr: 680000,
    joiningDateOffsetMonths: 10,
    phone: '+91 98450 10030',
  },

  // Tech & Data Infra (3 people under Pradeep Ram EMP003)
  {
    employeeId: 'EMP031',
    fullName: 'Sahil',
    email: 'sahil@agresearchlabs.com',
    designation: 'Tech & Data Infra',
    department: 'Tech & Data Infra',
    reportingManagerId: 'EMP003',
    role: 'EMPLOYEE',
    gender: 'Male',
    annualCtcInr: 2300000,
    joiningDateOffsetMonths: 17,
    phone: '+91 98450 10031',
  },
  {
    employeeId: 'EMP032',
    fullName: 'Lumbini',
    email: 'lumbini@agresearchlabs.com',
    designation: 'Intern',
    department: 'Tech & Data Infra',
    reportingManagerId: 'EMP031',
    role: 'EMPLOYEE',
    employmentType: 'Intern',
    gender: 'Female',
    annualCtcInr: 360000,
    joiningDateOffsetMonths: 4,
    phone: '+91 98450 10032',
  },
  {
    employeeId: 'EMP033',
    fullName: 'Suresh',
    email: 'suresh@agresearchlabs.com',
    designation: 'Intern',
    department: 'Tech & Data Infra',
    reportingManagerId: 'EMP031',
    role: 'EMPLOYEE',
    employmentType: 'Intern',
    gender: 'Male',
    annualCtcInr: 360000,
    joiningDateOffsetMonths: 4,
    phone: '+91 98450 10033',
  },
];

export const DEFAULT_WORKSPACES: Workspace[] = [
  { id: 'ws_greenhouse', name: 'Greenhouse', type: 'Hybrid', address: 'AgResearch Labs HQ · Bengaluru', active: true },
  { id: 'ws_farm1', name: 'Farm 1', type: 'On-site', address: 'Doddaballapur Controlled Farm', active: true },
  { id: 'ws_farm2', name: 'Farm 2', type: 'On-site', address: 'Chikkaballapur R&D Farm', active: true },
];

export const DEFAULT_SHIFTS: ShiftConfig[] = [
  {
    id: 'shift_greenhouse',
    name: 'Greenhouse General',
    checkInOpens: '09:00',
    startTime: '10:00',
    checkInDeadline: '11:00',
    endTime: '18:00',
    weeklyOffDays: ['Sunday'],
    allowedWorkspaces: ['ws_greenhouse'],
    active: true,
  },
  {
    id: 'shift_farm_morning',
    name: 'Farm Morning',
    checkInOpens: '05:30',
    startTime: '06:00',
    checkInDeadline: '07:00',
    endTime: '14:00',
    weeklyOffDays: ['Sunday'],
    allowedWorkspaces: ['ws_farm1', 'ws_farm2'],
    active: true,
  },
  {
    id: 'shift_farm_evening',
    name: 'Farm Evening',
    checkInOpens: '13:30',
    startTime: '14:00',
    checkInDeadline: '15:00',
    endTime: '22:00',
    weeklyOffDays: ['Sunday'],
    allowedWorkspaces: ['ws_farm1', 'ws_farm2'],
    active: true,
  },
];

export const DEFAULT_DEPARTMENTS: DepartmentConfig[] = [
  { id: 'dept_production', name: 'Production', emoji: '🌱', founderId: 'EMP001', headEmployeeId: 'EMP005', orderIndex: 1 },
  { id: 'dept_sales', name: 'Sales', emoji: '📈', founderId: 'EMP002', headEmployeeId: 'EMP014', orderIndex: 2 },
  { id: 'dept_finance', name: 'Finance & Legal', emoji: '⚖️', founderId: 'EMP002', headEmployeeId: 'EMP018', orderIndex: 3 },
  { id: 'dept_marketing', name: 'Marketing', emoji: '📣', founderId: 'EMP002', headEmployeeId: 'EMP021', orderIndex: 4 },
  { id: 'dept_design', name: 'Branding & Design', emoji: '🎨', founderId: 'EMP002', headEmployeeId: 'EMP023', orderIndex: 5 },
  { id: 'dept_ir', name: 'IR & Growth', emoji: '🚀', founderId: 'EMP002', headEmployeeId: 'EMP026', orderIndex: 6 },
  {
    id: 'dept_founders_office',
    name: "Founders' Office",
    emoji: '🏛️',
    founderId: 'EMP003',
    dualFounderId: 'EMP002',
    headEmployeeId: 'EMP027',
    orderIndex: 7,
  },
  {
    id: 'dept_pc',
    name: 'People & Culture',
    emoji: '🤝',
    founderId: 'EMP003',
    headEmployeeId: 'EMP028',
    groups: [{ name: 'Admin', memberIds: ['EMP029', 'EMP030'] }],
    orderIndex: 8,
  },
  { id: 'dept_tech', name: 'Tech & Data Infra', emoji: '💻', founderId: 'EMP003', headEmployeeId: 'EMP031', orderIndex: 9 },
];

export const DEFAULT_ASSET_TYPES: AssetTypeConfig[] = [
  { id: 'atype_laptop', name: 'Laptop', active: true },
  { id: 'atype_sim', name: 'SIM card', active: true },
  { id: 'atype_phone', name: 'Phone', active: true },
  { id: 'atype_access', name: 'Access card', active: true },
  { id: 'atype_monitor', name: 'Monitor', active: true },
];

export function createInitialDemoState(): DemoState {
  const today = getTodayIST();
  const year = Number(today.slice(0, 4));
  const currentMonth = today.slice(0, 7);

  const workspaces = [...DEFAULT_WORKSPACES];
  const shifts = [...DEFAULT_SHIFTS];
  const departments = [...DEFAULT_DEPARTMENTS];

  const holidays: Holiday[] = [
    { id: `${year}-01-26`, date: `${year}-01-26`, name: 'Republic Day', appliesTo: 'All', optional: false },
    { id: `${year}-08-15`, date: `${year}-08-15`, name: 'Independence Day', appliesTo: 'All', optional: false },
    { id: `${year}-10-02`, date: `${year}-10-02`, name: 'Gandhi Jayanti', appliesTo: 'All', optional: false },
    { id: `${year}-11-01`, date: `${year}-11-01`, name: 'Kannada Rajyotsava', appliesTo: 'ws_greenhouse', optional: true },
    { id: `${year}-12-25`, date: `${year}-12-25`, name: 'Christmas Day', appliesTo: 'All', optional: false },
  ];

  const seedById = new Map<string, RawMemberSeed>();
  for (const s of AGRESEARCH_LABS_SEEDS) {
    seedById.set(s.employeeId, s);
  }

  const employees: Employee[] = AGRESEARCH_LABS_SEEDS.map((seed) => {
    const managerSeed = seed.reportingManagerId ? seedById.get(seed.reportingManagerId) : undefined;
    const joinDate = addDaysIST(today, -(seed.joiningDateOffsetMonths * 30));
    const wsId = seed.workspaceId || 'ws_greenhouse';
    const shId = seed.shiftId || 'shift_greenhouse';
    const ws = workspaces.find((w) => w.id === wsId)!;
    const probationEnd = addMonthsIST(joinDate, 3);
    const inProbation = probationEnd > today;
    return {
      employeeId: seed.employeeId,
      uid: `demo-${seed.employeeId.toLowerCase()}`,
      fullName: seed.fullName,
      email: seed.email,
      phone: seed.phone,
      avatarUrl: seed.avatarUrl,
      designation: seed.designation,
      department: seed.department,
      employmentType: seed.employmentType || 'Full-time',
      employmentStatus: 'Active',
      employeeCategory: 'office',
      workspaceId: wsId,
      shiftId: shId,
      joiningDate: joinDate,
      reportingManagerId: seed.reportingManagerId,
      reportingManager: managerSeed?.fullName,
      dottedManagerId: seed.dottedManagerId,
      groupName: seed.groupName,
      isEa: seed.isEa,
      hasCrewPlaceholder: seed.hasCrewPlaceholder,
      managerUid: managerSeed ? `demo-${managerSeed.employeeId.toLowerCase()}` : undefined,
      officeLocation: ws.name,
      probationMonths: 3,
      probationEndDate: probationEnd,
      probationStatus: inProbation ? 'On Probation' : 'Confirmed',
      isLeadershipViewer: seed.isLeadershipViewer,
      ctcSummary: {
        annualCtcInr: seed.annualCtcInr,
        monthlyGrossInr: Math.round(seed.annualCtcInr / 12),
        razorpayXLink: 'https://payroll.razorpay.com/',
        lastSyncedAt: `${today} 09:00 IST`,
      },
      personalInfo: {
        gender: seed.gender || 'Prefer not to say',
      },
    };
  });

  const users: UserAccount[] = AGRESEARCH_LABS_SEEDS.map((seed) => ({
    uid: `demo-${seed.employeeId.toLowerCase()}`,
    email: seed.email,
    displayName: seed.fullName,
    photoURL: seed.avatarUrl,
    role: seed.role,
    employeeId: seed.employeeId,
    isLeadershipViewer: seed.isLeadershipViewer,
    status: 'ACTIVE',
    lastLoginAt: new Date().toISOString(),
  }));

  const attendance: AttendanceRecord[] = [];
  const workLocationRecords: WorkLocationRecord[] = [];

  const currentMonthWfoDates: string[] = [];
  for (let offset = -24; offset <= 0; offset += 1) {
    const dStr = addDaysIST(today, offset);
    if (!dStr.startsWith(currentMonth)) continue;
    const sched = resolveScheduledWorkLocation(dStr, DEFAULT_COMPANY_SCHEDULE, undefined, holidays, workspaces[0], shifts[0]);
    if (sched === 'WFO') {
      currentMonthWfoDates.push(dStr);
    }
  }

  // Create realistic monthly target shortfall distribution (Section 2 slabs: 0-2 Compliant, 3-5 Slab 1, 6-8 Slab 2, 9+ Slab 3)
  const wfhOverridesByEmp = new Map<string, Set<string>>();
  const makePicked = (count: number) => {
    const set = new Set<string>();
    for (let i = currentMonthWfoDates.length - 1; i >= 0 && set.size < count; i -= 1) {
      set.add(currentMonthWfoDates[i]);
    }
    return set;
  };
  wfhOverridesByEmp.set('EMP009', makePicked(4)); // ~4 short -> Discrepancy 1
  wfhOverridesByEmp.set('EMP015', makePicked(3)); // ~3 short -> Discrepancy 1
  wfhOverridesByEmp.set('EMP011', makePicked(7)); // ~7 short -> Discrepancy 2
  wfhOverridesByEmp.set('EMP017', makePicked(9)); // ~9 short -> Discrepancy 3

  for (let offset = -24; offset <= 0; offset += 1) {
    const dateStr = addDaysIST(today, offset);

    employees.forEach((emp, idx) => {
      const ws = workspaces.find((w) => w.id === emp.workspaceId) || workspaces[0];
      const sh = shifts.find((s) => s.id === emp.shiftId) || shifts[0];
      const scheduled = resolveScheduledWorkLocation(dateStr, DEFAULT_COMPANY_SCHEDULE, undefined, holidays, ws, sh);
      const isHoliday = scheduled === 'Holiday';
      const isWeeklyOff = scheduled === 'Weekly Off';
      const isLeaveSample =
        (emp.employeeId === 'EMP006' && offset >= -1 && offset <= 0) ||
        (emp.employeeId === 'EMP008' && offset === -3);

      // Leave today (offset === 0) un-checked-in for a couple of staff so Live Board shows Pending!
      const isPendingToday = offset === 0 && (emp.employeeId === 'EMP016' || emp.employeeId === 'EMP024' || emp.employeeId === 'EMP033');

      const tookWfhOnWfo = !isLeaveSample && scheduled === 'WFO' && Boolean(wfhOverridesByEmp.get(emp.employeeId)?.has(dateStr));
      const approvedExtraSample =
        !isLeaveSample && scheduled === 'WFO' && offset === -4 && (emp.employeeId === 'EMP007' || emp.employeeId === 'EMP004');

      let actualLocation: WorkLocationRecord['actualLocation'] = scheduled;
      let status: AttendanceRecord['status'] = 'Present';
      let checkIn: string | undefined = ws.type === 'On-site' ? '06:15' : idx % 2 === 0 ? '09:32' : '09:48';
      let source: AttendanceRecord['source'] = 'Daily Patch';

      if (isHoliday) {
        status = 'Holiday';
        actualLocation = 'Holiday';
        checkIn = undefined;
        source = 'Schedule';
      } else if (isWeeklyOff) {
        status = 'Weekly Off';
        actualLocation = 'Weekly Off';
        checkIn = undefined;
        source = 'Schedule';
      } else if (isLeaveSample) {
        status = 'On Leave';
        actualLocation = 'Leave';
        checkIn = undefined;
        source = 'Leave System';
      } else if (isPendingToday) {
        actualLocation = 'Pending';
        checkIn = undefined;
      } else if (tookWfhOnWfo || approvedExtraSample) {
        actualLocation = 'WFH';
      }

      workLocationRecords.push({
        id: `${emp.employeeId}_${dateStr}`,
        employeeId: emp.employeeId,
        employeeName: emp.fullName,
        ownerUid: emp.uid,
        managerUid: emp.managerUid,
        date: dateStr,
        scheduledLocation: isLeaveSample ? 'Leave' : scheduled,
        actualLocation,
        isException: approvedExtraSample,
        exceptionReason: approvedExtraSample ? 'Approved Extra WFH request' : undefined,
        updatedBy: emp.reportingManager || 'Bhavesh',
        updatedAt: new Date().toISOString(),
      });

      if (!isPendingToday) {
        attendance.push({
          id: `${emp.employeeId}_${dateStr}`,
          employeeId: emp.employeeId,
          employeeName: emp.fullName,
          department: emp.department,
          ownerUid: emp.uid,
          managerUid: emp.managerUid,
          date: dateStr,
          checkIn,
          status,
          workLocation: actualLocation === 'Pending' ? 'Unassigned' : actualLocation,
          workspaceId: ws.id,
          shiftId: sh.id,
          shiftName: sh.name,
          source,
          attendanceSource: 'app',
          isLate: false,
        });
      }
    });
  }

  const extraWfhRequests: ExtraWfhRequest[] = [
    {
      id: 'EW-101',
      employeeId: 'EMP007',
      employeeName: 'Pratik',
      department: 'Production',
      month: currentMonth,
      date: addDaysIST(today, -4),
      reason: 'Deep telemetry debugging session with cloud vendor.',
      approverEmployeeId: 'EMP001',
      approverName: 'Arun Holla',
      status: 'Approved',
      reviewerName: 'Arun Holla',
    },
    {
      id: 'EW-102',
      employeeId: 'EMP009',
      employeeName: 'Souradip Chakroborty',
      department: 'Production',
      month: currentMonth,
      date: addDaysIST(today, 2),
      reason: 'Waiting for CAD workstation hardware delivery at home.',
      approverEmployeeId: 'EMP007',
      approverName: 'Pratik',
      status: 'Pending',
    },
  ];

  const regularisationRequests: RegularisationRequest[] = [
    {
      id: 'REG-201',
      employeeId: 'EMP016',
      employeeName: 'Ramesh',
      department: 'Sales',
      month: currentMonth,
      date: addDaysIST(today, -2),
      requestedLocation: 'WFO',
      reason: 'Forgot to tap Daily Patch before early client visit at HQ.',
      approverEmployeeId: 'EMP014',
      approverName: 'Bharammappa',
      status: 'Pending',
    },
  ];

  const leaveBalances: Record<string, LeaveBalance> = {};
  for (const emp of employees) {
    const isIntern = emp.employmentType === 'Intern';
    const sickCredited = isIntern ? 4 : 11;
    const sickUsed = emp.employeeId === 'EMP008' || emp.employeeId === 'EMP015' ? 2 : 1;
    const earnedCredited = isIntern ? 6 : 16.5;
    const earnedUsed = emp.employeeId === 'EMP006' ? 3 : 1.5;

    leaveBalances[emp.employeeId] = {
      employeeId: emp.employeeId,
      ownerUid: emp.uid,
      managerUid: emp.managerUid,
      sickCredited,
      sickUsed,
      sickAvailable: sickCredited - sickUsed,
      earnedCredited,
      earnedUsed,
      earnedAvailable: earnedCredited - earnedUsed,
      compOffAvailable: 0,
      unpaidUsed: 0,
      specialLeaveUsed: {},
      lastCreditedMonth: currentMonth,
      lastExpiryYear: year - 1,
    };
  }

  const leaveTransactions: LeaveTransaction[] = [
    {
      id: `credit_EMP007_${currentMonth}_SC`,
      employeeId: 'EMP007',
      ownerUid: 'demo-emp007',
      managerUid: 'demo-emp001',
      leaveCode: 'SC',
      txType: 'Monthly Credit',
      credits: 1,
      debits: 0,
      balanceAfter: 10,
      date: `${currentMonth}-01`,
      periodKey: `EMP007_CREDIT_${currentMonth}_SC`,
      description: `Monthly Sick / Casual Leave credit for ${currentMonth}`,
      actorUid: 'system',
      createdAt: `${currentMonth}-01T00:05:00+05:30`,
    },
    {
      id: `credit_EMP007_${currentMonth}_EL`,
      employeeId: 'EMP007',
      ownerUid: 'demo-emp007',
      managerUid: 'demo-emp001',
      leaveCode: 'EL',
      txType: 'Monthly Credit',
      credits: 1.5,
      debits: 0,
      balanceAfter: 15,
      date: `${currentMonth}-01`,
      periodKey: `EMP007_CREDIT_${currentMonth}_EL`,
      description: `Monthly Earned Leave credit for ${currentMonth}`,
      actorUid: 'system',
      createdAt: `${currentMonth}-01T00:05:00+05:30`,
    },
  ];

  const leaveApplications: LeaveApplication[] = [
    {
      id: 'APP-AG-101',
      employeeId: 'EMP009',
      employeeName: 'Souradip Chakroborty',
      department: 'Production',
      applicantUid: 'demo-emp009',
      approverEmployeeId: 'EMP007',
      approverName: 'Pratik',
      approverUid: 'demo-emp007',
      leaveCode: 'EL',
      startDate: addDaysIST(today, 3),
      endDate: addDaysIST(today, 4),
      durationType: 'Full Day',
      workingDays: 2,
      reason: 'Attending robotics & mechatronics symposium in Hyderabad.',
      status: 'Pending',
      appliedAt: today,
    },
    {
      id: 'APP-AG-102',
      employeeId: 'EMP010',
      employeeName: 'Harinand P',
      department: 'Production',
      applicantUid: 'demo-emp010',
      approverEmployeeId: 'EMP007',
      approverName: 'Pratik',
      approverUid: 'demo-emp007',
      leaveCode: 'SC',
      startDate: addDaysIST(today, 3),
      endDate: addDaysIST(today, 3),
      durationType: 'Full Day',
      workingDays: 1,
      reason: 'Dental & clinic visit.',
      status: 'Pending',
      appliedAt: today,
    },
    {
      id: 'APP-AG-104',
      employeeId: 'EMP019',
      employeeName: 'Dhara',
      department: 'Finance & Legal',
      applicantUid: 'demo-emp019',
      approverEmployeeId: 'EMP018',
      approverName: 'Harsha',
      approverUid: 'demo-emp018',
      leaveCode: 'SC_HALF',
      startDate: addDaysIST(today, 2),
      endDate: addDaysIST(today, 2),
      durationType: 'Half Day',
      halfDayPortion: 'First Half',
      workingDays: 0.5,
      reason: 'Morning passport renewal appointment.',
      status: 'Pending',
      appliedAt: today,
    },
    {
      id: 'APP-AG-100',
      employeeId: 'EMP006',
      employeeName: 'Ashwin',
      department: 'Production',
      applicantUid: 'demo-emp006',
      approverEmployeeId: 'EMP005',
      approverName: 'Gowtham',
      approverUid: 'demo-emp005',
      leaveCode: 'EL',
      startDate: addDaysIST(today, -1),
      endDate: today,
      durationType: 'Full Day',
      workingDays: 2,
      reason: 'Family function at hometown.',
      status: 'Approved',
      reviewerUid: 'demo-emp005',
      reviewerName: 'Gowtham',
      reviewNote: 'Approved — farm shift handover completed.',
      appliedAt: addDaysIST(today, -4),
    },
  ];

  // Launchpad Demo Offers & Onboarding
  const offers: OfferRecord[] = [
    {
      id: 'OFF-001',
      candidateName: 'Ananya Rao',
      personalEmail: 'ananya.rao.personal@example.com',
      phone: '+91 98801 44120',
      designation: 'Agronomy Research Associate',
      department: 'Production',
      workspaceId: 'ws_greenhouse',
      shiftId: 'shift_greenhouse',
      reportingManagerId: 'EMP005',
      expectedJoiningDate: addDaysIST(today, 5),
      offeredCtcInr: 1200000,
      sourceChannel: 'LinkedIn',
      offerStatus: 'Accepted',
      offerSentDate: addDaysIST(today, -14),
      timeToHireDays: 24,
      stage: 'FINANCE_VERIFICATION',
    },
    {
      id: 'OFF-002',
      candidateName: 'Vikram Deshmukh',
      personalEmail: 'vikram.d@example.com',
      phone: '+91 98440 22190',
      designation: 'Embedded Firmware Intern',
      department: 'Production',
      workspaceId: 'ws_greenhouse',
      shiftId: 'shift_greenhouse',
      reportingManagerId: 'EMP007',
      expectedJoiningDate: addDaysIST(today, 12),
      offeredCtcInr: 420000,
      sourceChannel: 'Campus',
      offerStatus: 'Accepted',
      offerSentDate: addDaysIST(today, -6),
      timeToHireDays: 18,
      stage: 'INVITE_SCHEDULED',
    },
  ];

  const onboardingProfiles: OnboardingProfile[] = [
    {
      id: 'ONB-001',
      offerId: 'OFF-001',
      candidateName: 'Ananya Rao',
      personalEmail: 'ananya.rao.personal@example.com',
      suggestedArlEmail: 'ananya.rao@agresearchlabs.com',
      gender: 'Female',
      dateOfBirth: '1999-04-12',
      phone: '+91 98801 44120',
      address: 'HSR Layout Sector 2, Bengaluru',
      emergencyContactName: 'Ramesh Rao (+91 98451 11220)',
      panMasked: 'XXXXX4821K',
      aadhaarLast4: 'XXXX-XXXX-9104',
      bankAccountLast4: 'XXXX-6721',
      bankIfsc: 'HDFC0001204',
      educationSummary: 'M.Sc. Horticulture, UAS Bengaluru',
      previousEmployment: 'HydroGrow Labs (2 years)',
      idCardPhotoSubmitted: true,
      verificationStatus: 'Submitted',
      checklist: DEFAULT_ONBOARDING_CHECKLIST.map((c, idx) => ({ ...c, done: idx < 3 })),
    },
    {
      id: 'ONB-002',
      offerId: 'OFF-002',
      candidateName: 'Vikram Deshmukh',
      personalEmail: 'vikram.d@example.com',
      suggestedArlEmail: 'vikram.deshmukh@agresearchlabs.com',
      verificationStatus: 'Draft',
      checklist: DEFAULT_ONBOARDING_CHECKLIST.map((c) => ({ ...c })),
    },
  ];

  const assets: AssetItem[] = [
    {
      id: 'AST-001',
      assetCode: 'ARL-LAP-014',
      assetType: 'Laptop',
      brandModel: 'Apple MacBook Pro 14 M3',
      serialNumber: 'C02YM4K2JG5H',
      assignedEmployeeId: 'EMP007',
      assignedEmployeeName: 'Pratik',
      issuedDate: addDaysIST(today, -360),
      status: 'Assigned',
    },
    {
      id: 'AST-002',
      assetCode: 'ARL-SIM-009',
      assetType: 'SIM card',
      brandModel: 'Airtel Corporate CUG',
      serialNumber: '89910009845010006',
      assignedEmployeeId: 'EMP006',
      assignedEmployeeName: 'Ashwin',
      issuedDate: addDaysIST(today, -180),
      status: 'Assigned',
    },
    {
      id: 'AST-003',
      assetCode: 'ARL-LAP-022',
      assetType: 'Laptop',
      brandModel: 'ThinkPad X1 Carbon Gen 11',
      serialNumber: 'PF4H8K19',
      status: 'Available',
    },
  ];

  const exits: ExitRecord[] = [
    {
      id: 'EXIT-001',
      employeeId: 'EMP020',
      employeeName: 'Meenal',
      department: 'Finance & Legal',
      exitType: 'Voluntary resignation',
      exitReasonCategory: 'Higher Studies',
      resignationDate: addDaysIST(today, -10),
      acceptedDate: addDaysIST(today, -9),
      noticePeriodDays: 30,
      lastWorkingDay: addDaysIST(today, 20),
      isRegrettableAttrition: true,
      status: 'Serving notice',
      relievingLetterRef: 'ARL/REL/2026/020',
      experienceLetterRef: 'ARL/EXP/2026/020',
      exitChecklist: DEFAULT_EXIT_CHECKLIST.map((c, idx) => ({ ...c, done: idx === 0 })),
    },
  ];

  const careerMilestones: CareerMilestone[] = [
    {
      id: 'CM-1',
      employeeId: 'EMP007',
      date: addDaysIST(today, -660),
      title: 'Joined AgResearch Labs',
      detail: 'Joined Production as Automation Engineer (Greenhouse)',
      category: 'joining',
    },
    {
      id: 'CM-2',
      employeeId: 'EMP007',
      date: addDaysIST(today, -570),
      title: 'Probation Confirmed',
      detail: 'Completed 3-month probation · Confirmed by Arun Holla',
      category: 'confirmation',
    },
    {
      id: 'CM-3',
      employeeId: 'EMP007',
      date: addDaysIST(today, -240),
      title: 'Promoted to Automation (E2E) Lead',
      detail: 'Leading 4 robotics & embedded engineers',
      category: 'role_change',
    },
  ];

  const pulsePins: PulsePin[] = [
    {
      id: 'PIN-1',
      title: 'Headcount by Department',
      viewMode: 'chart',
      chartType: 'bar',
      metric: 'headcount',
      groupBy: 'department',
      createdBy: 'Bhavesh',
      createdAt: today,
    },
    {
      id: 'PIN-2',
      title: 'WFO Compliance % by Workspace',
      viewMode: 'chart',
      chartType: 'pie',
      metric: 'wfo_compliance',
      groupBy: 'workspace',
      createdBy: 'Bhavesh',
      createdAt: today,
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'notif-1',
      recipientUid: 'demo-emp007',
      recipientRole: 'USER',
      title: '2 Direct Report Leave Requests',
      message: 'Souradip Chakroborty (2d EL) and Harinand P (1d S/C) await your approval.',
      category: 'leave',
      read: false,
      link: '/leave',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'notif-2',
      recipientRole: 'FINANCE_ADMIN',
      title: 'Pre-Onboarding Verification Needed',
      message: 'Ananya Rao submitted statutory PAN, Aadhaar, and Bank details for Finance review.',
      category: 'launchpad',
      read: false,
      link: '/launchpad',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'notif-3',
      recipientRole: 'HR',
      title: 'Monthly Credits & Probation Watch',
      message: `Leave credits updated for ${currentMonth}. Ananya Rao starts in 5 days.`,
      category: 'system',
      read: false,
      link: '/launchpad',
      createdAt: new Date().toISOString(),
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'audit-demo-1',
      actorUid: 'demo-emp005',
      actorEmail: 'gowtham@agresearchlabs.com',
      action: 'LEAVE_APPROVED',
      targetCollection: 'leave_applications',
      targetId: 'APP-AG-100',
      details: 'Gowtham approved 2 days Earned Leave for Ashwin (EMP006).',
      timestamp: new Date().toISOString(),
    },
    {
      id: 'audit-demo-2',
      actorUid: 'demo-emp028',
      actorEmail: 'bhavesh@agresearchlabs.com',
      action: 'EXTRA_WFH_APPROVED',
      targetCollection: 'extra_wfh_requests',
      targetId: 'EW-101',
      details: 'Approved Extra WFH allowance (1/2) for Pratik (EMP007).',
      timestamp: new Date().toISOString(),
    },
  ];

  const syncLogs: SyncLog[] = [
    {
      id: 'sync-demo-1',
      provider: 'RazorpayX Payroll',
      status: 'NOT_CONFIGURED',
      recordsSynced: 0,
      message: 'Sandbox preview: RazorpayX API is read-only when server keys are configured.',
      triggeredBy: 'Bhavesh',
      timestamp: new Date().toISOString(),
    },
  ];

  return {
    companySettings: {
      settingKey: 'company',
      companyName: 'AgResearch Labs',
      approvedDomain: 'agresearchlabs.com',
      timezone: 'Asia/Kolkata',
      creditDayOfMonth: 1,
      policyEffectiveDate: `${year}-01-01`,
      maxLeaveDaysBack: null,
      monthlyExtraWfhLimit: 2,
      monthlyRegularisationLimit: 3,
      undoWindowMinutes: 5,
      defaultProbationMonths: 3,
      employeeIdPrefix: 'ARL',
      nextEmployeeNumber: 34,
      pcAdminEmployeeId: 'EMP028',
      exitReasonCategories: [
        'Better Compensation',
        'Career Growth',
        'Higher Studies',
        'Relocation',
        'Health / Personal',
        'Performance / Fit',
      ],
      probationTemplates: {
        confirmed:
          'Hi {{name}}, Congratulations! Your 3-month probation with AgResearch Labs is officially confirmed as of {{date}}. Thank you for your contributions to {{department}}.',
        extended:
          'Hi {{name}}, Following your probation review, we are extending your probation period by {{days}} days to further align on key milestones with your manager.',
        notConfirmed:
          'Hi {{name}}, Following our probation evaluation, we will not be confirming full-time employment and have initiated formal offboarding with your last working day on {{lwd}}.',
      },
      syncFrequency: 'Manual',
      syncDirection: 'READ_ONLY_FROM_RAZORPAYX',
    },
    workspaces,
    shifts,
    departments,
    preOnboardingFields: DEFAULT_PREONBOARDING_FIELDS,
    assetTypes: DEFAULT_ASSET_TYPES,
    users,
    employees,
    attendance,
    workSchedules: [DEFAULT_COMPANY_SCHEDULE],
    workLocationRecords,
    extraWfhRequests,
    regularisationRequests,
    monthReviews: [],
    managerProxies: [],
    pcProxies: [],
    leaveTypes: DEFAULT_LEAVE_TYPES,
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
    pulseShares: [],
    notifications,
    auditLogs,
    syncLogs,
  };
}
