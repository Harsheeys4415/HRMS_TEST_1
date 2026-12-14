import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Laptop,
  Plus,
  Rocket,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { DEFAULT_ONBOARDING_CHECKLIST } from '../data/demoStore';
import { useApp } from '../context/AppContext';
import {
  AssetItem,
  Employee,
  ExitRecord,
  OfferRecord,
  OnboardingChecklistItem,
  OnboardingProfile,
} from '../types/hrms';
import { exportWorkbookToXlsx, maskLast4, maskPan } from '../utils/exportUtils';
import { addMonthsIST, diffCalendarDaysIST, formatReadableDate } from '../utils/istDate';

type LaunchpadTab = 'pipeline' | 'finance' | 'assets' | 'probation';

const STAGES_META: Array<{ key: OfferRecord['stage']; label: string }> = [
  { key: 'OFFER_ROLLED_OUT', label: '1. Offer Rolled Out' },
  { key: 'PROFILE_CREATED', label: '2. Profile Created' },
  { key: 'INVITE_SCHEDULED', label: '3. Invite Scheduled' },
  { key: 'PRE_ONBOARDING_SUBMITTED', label: '4. Pre-Onboarding' },
  { key: 'FINANCE_VERIFICATION', label: '5. Finance Verification' },
  { key: 'ID_AND_EMAIL_READY', label: '6. ID & Email Ready' },
  { key: 'DAY_1_ACTIVE', label: '7. Day 1 Active' },
  { key: 'PROBATION', label: '8. Probation (3m)' },
  { key: 'CONFIRMED', label: '9. Confirmed / Outcome' },
];

export const LaunchpadPage: React.FC = () => {
  const {
    currentEmployee,
    isPcAdmin,
    isFounderAdmin,
    isFinanceAdmin,
    canExportExcel,
    offers,
    onboardingProfiles,
    employees,
    workspaces,
    shifts,
    departments,
    assets,
    assetTypes,
    companySettings,
    getAuthoritativeIST,
    saveOffer,
    saveOnboardingProfile,
    markDidNotJoin,
    saveEmployee,
    addCareerMilestone,
    saveAsset,
    saveExit,
    logExportAudit,
    addToast,
  } = useApp();

  const isElevated = isPcAdmin || isFounderAdmin;
  const todayIST = getAuthoritativeIST().dateStr;

  const [activeTab, setActiveTab] = useState<LaunchpadTab>(() => (isFinanceAdmin ? 'finance' : 'pipeline'));

  // Offer Modal
  const [offerModalOpen, setOfferModalOpen] = useState(false);
  const [isExistingJoiner, setIsExistingJoiner] = useState(false);
  const [candName, setCandName] = useState('');
  const [candPersonalEmail, setCandPersonalEmail] = useState('');
  const [candPhone, setCandPhone] = useState('');
  const [candDesignation, setCandDesignation] = useState('');
  const [candDept, setCandDept] = useState(departments[0]?.name || 'Horticulture R&D');
  const [candWsId, setCandWsId] = useState(workspaces[0]?.id || 'ws_greenhouse');
  const [candShiftId, setCandShiftId] = useState(shifts[0]?.id || 'shift_greenhouse');
  const [candMgrId, setCandMgrId] = useState(employees[0]?.employeeId || 'EMP001');
  const [candJoinDate, setCandJoinDate] = useState(todayIST);
  const [candCtc, setCandCtc] = useState('900000');
  const [candSource, setCandSource] = useState('LinkedIn');
  const [candTimeToHire, setCandTimeToHire] = useState('21');

  // Checklist Drawer
  const [checklistTarget, setChecklistTarget] = useState<OfferRecord | null>(null);

  // Start Day 1 Early Modal
  const [earlyTarget, setEarlyTarget] = useState<OfferRecord | null>(null);
  const [earlyReason, setEarlyReason] = useState('');

  // Finance Send-Back Modal
  const [sendBackTarget, setSendBackTarget] = useState<OnboardingProfile | null>(null);
  const [financeNote, setFinanceNote] = useState('');

  // Probation Decision Modal
  const [probTargetEmp, setProbTargetEmp] = useState<Employee | null>(null);
  const [probDecision, setProbDecision] = useState<'Confirmed' | 'Extended' | 'Not Confirmed'>('Confirmed');
  const [probExtendDays, setProbExtendDays] = useState<30 | 60 | 90>(30);
  const [probEmailDraft, setProbEmailDraft] = useState('');
  const [probLwd, setProbLwd] = useState(todayIST);

  // Assets Modal
  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [assetCode, setAssetCode] = useState('');
  const [assetType, setAssetType] = useState(assetTypes[0]?.name || 'Laptop');
  const [assetBrand, setAssetBrand] = useState('');
  const [assetSerial, setAssetSerial] = useState('');
  const [assetEmpId, setAssetEmpId] = useState('');

  const suggestArlEmail = (fullName: string): string => {
    const parts = fullName
      .trim()
      .toLowerCase()
      .replace(/[^a-z\s]/g, '')
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return `joiner@agresearchlabs.com`;
    const firstCandidate = `${parts[0]}@agresearchlabs.com`;
    const taken = employees.some((e) => e.email.toLowerCase() === firstCandidate);
    if (!taken || parts.length === 1) return firstCandidate;
    return `${parts[0]}.${parts[parts.length - 1]}@agresearchlabs.com`;
  };

  const generateNextEmployeeId = (): string => {
    const prefix = companySettings.employeeIdPrefix || 'ARL';
    const nextNum = Math.max(companySettings.nextEmployeeNumber || 34, employees.length + 1);
    return `${prefix}-${String(nextNum).padStart(3, '0')}`;
  };

  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    const offerId = `OFF-${Date.now().toString().slice(-5)}`;
    const newEmpId = generateNextEmployeeId();
    const arlEmail = suggestArlEmail(candName);

    const offer: OfferRecord = {
      id: offerId,
      candidateName: candName.trim(),
      personalEmail: candPersonalEmail.trim().toLowerCase(),
      phone: candPhone.trim() || undefined,
      designation: candDesignation.trim(),
      department: candDept,
      workspaceId: candWsId,
      shiftId: candShiftId,
      reportingManagerId: candMgrId,
      expectedJoiningDate: candJoinDate,
      offeredCtcInr: Number(candCtc) || 0,
      sourceChannel: candSource,
      offerStatus: 'Accepted',
      offerSentDate: todayIST,
      timeToHireDays: Number(candTimeToHire) || 18,
      isExistingEmployee: isExistingJoiner,
      employeeId: newEmpId,
      stage: isExistingJoiner ? 'DAY_1_ACTIVE' : 'PROFILE_CREATED',
    };

    const profile: OnboardingProfile = {
      id: `ONB-${Date.now().toString().slice(-5)}`,
      offerId,
      employeeId: newEmpId,
      candidateName: offer.candidateName,
      personalEmail: offer.personalEmail,
      suggestedArlEmail: arlEmail,
      phone: offer.phone,
      verificationStatus: isExistingJoiner ? 'Finance Verified' : 'Draft',
      checklist: DEFAULT_ONBOARDING_CHECKLIST.map((item) => ({ ...item, done: isExistingJoiner })),
    };

    await saveOffer(offer);
    await saveOnboardingProfile(profile);

    if (isExistingJoiner) {
      const mgr = employees.find((m) => m.employeeId === candMgrId);
      const probMonths = companySettings.defaultProbationMonths || 3;
      const newEmp: Employee = {
        employeeId: newEmpId,
        fullName: offer.candidateName,
        email: arlEmail,
        phone: offer.phone,
        designation: offer.designation,
        department: offer.department,
        employmentType: 'Full-time',
        employmentStatus: 'Active',
        employeeCategory: 'office',
        workspaceId: offer.workspaceId,
        shiftId: offer.shiftId,
        joiningDate: offer.expectedJoiningDate,
        reportingManagerId: mgr?.employeeId,
        reportingManager: mgr?.fullName,
        managerUid: mgr?.uid,
        probationMonths: probMonths,
        probationEndDate: addMonthsIST(offer.expectedJoiningDate, probMonths),
        probationStatus: 'Confirmed',
        ctcSummary: {
          annualCtcInr: offer.offeredCtcInr,
          monthlyGrossInr: Math.round(offer.offeredCtcInr / 12),
        },
      };
      await saveEmployee(newEmp, true);
    }

    setOfferModalOpen(false);
    setCandName('');
    setCandPersonalEmail('');
    setCandDesignation('');
  };

  const activateDay1 = async (offer: OfferRecord, earlyNote?: string) => {
    const profile = onboardingProfiles.find((p) => p.offerId === offer.id);
    const empId = offer.employeeId || generateNextEmployeeId();
    const arlEmail = profile?.suggestedArlEmail || suggestArlEmail(offer.candidateName);
    const mgr = employees.find((m) => m.employeeId === offer.reportingManagerId);
    const probMonths = companySettings.defaultProbationMonths || 3;
    const joinDt = earlyNote ? todayIST : offer.expectedJoiningDate;

    await saveOffer({
      ...offer,
      employeeId: empId,
      stage: 'PROBATION',
      startedDay1EarlyReason: earlyNote || offer.startedDay1EarlyReason,
    });

    const newEmp: Employee = {
      employeeId: empId,
      fullName: offer.candidateName,
      email: arlEmail,
      phone: offer.phone,
      designation: offer.designation,
      department: offer.department,
      employmentType: 'Full-time',
      employmentStatus: 'Active',
      employeeCategory: 'office',
      workspaceId: offer.workspaceId,
      shiftId: offer.shiftId,
      joiningDate: joinDt,
      reportingManagerId: mgr?.employeeId,
      reportingManager: mgr?.fullName,
      managerUid: mgr?.uid,
      probationMonths: probMonths,
      probationEndDate: addMonthsIST(joinDt, probMonths),
      probationStatus: 'On Probation',
      ctcSummary: {
        annualCtcInr: offer.offeredCtcInr,
        monthlyGrossInr: Math.round(offer.offeredCtcInr / 12),
      },
      personalInfo: {
        gender: profile?.gender,
        dateOfBirth: profile?.dateOfBirth,
        address: profile?.address,
        emergencyContactName: profile?.emergencyContactName,
        emergencyContactPhone: profile?.emergencyContactPhone,
      },
    };
    await saveEmployee(newEmp, true);
    await addCareerMilestone({
      id: `CM-${Date.now().toString().slice(-6)}`,
      employeeId: empId,
      date: joinDt,
      title: 'Day 1 Activated via Launchpad',
      detail: `${offer.designation} in ${offer.department}${earlyNote ? ` (Early Day 1: ${earlyNote})` : ''}`,
      category: 'joining',
    });
  };

  const toggleChecklistItem = async (profile: OnboardingProfile, itemId: string) => {
    const baseList: OnboardingChecklistItem[] =
      profile.checklist && profile.checklist.length > 0
        ? profile.checklist
        : DEFAULT_ONBOARDING_CHECKLIST.map((i) => ({ ...i }));
    const nextList = baseList.map((i) =>
      i.id === itemId
        ? {
            ...i,
            done: !i.done,
            completedBy: !i.done ? currentEmployee?.fullName || 'P&C' : undefined,
            completedAt: !i.done ? todayIST : undefined,
          }
        : i
    );
    await saveOnboardingProfile({ ...profile, checklist: nextList });
  };

  const openProbationDecisionModal = (emp: Employee, decision: 'Confirmed' | 'Extended' | 'Not Confirmed') => {
    const templates = companySettings.probationTemplates || {
      confirmed: `Hi ${emp.fullName}, congratulations! Your probation is confirmed at AgResearch Labs.`,
      extended: `Hi ${emp.fullName}, your probation has been extended for additional review.`,
      notConfirmed: `Hi ${emp.fullName}, following your probation review, your employment will conclude on your Last Working Day.`,
    };
    const draft =
      decision === 'Confirmed'
        ? templates.confirmed
        : decision === 'Extended'
        ? templates.extended
        : templates.notConfirmed;

    setProbTargetEmp(emp);
    setProbDecision(decision);
    setProbEmailDraft(draft.replace(/\{name\}/g, emp.fullName));
    setProbLwd(todayIST);
  };

  const handleSaveProbationDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!probTargetEmp) return;
    const nextProbEnd =
      probDecision === 'Extended' && probTargetEmp.probationEndDate
        ? addMonthsIST(probTargetEmp.probationEndDate, Math.round(probExtendDays / 30))
        : probTargetEmp.probationEndDate;

    await saveEmployee(
      {
        ...probTargetEmp,
        probationStatus: probDecision,
        probationEndDate: nextProbEnd,
      },
      false
    );

    await addCareerMilestone({
      id: `CM-PROB-${Date.now().toString().slice(-6)}`,
      employeeId: probTargetEmp.employeeId,
      date: todayIST,
      title: `Probation ${probDecision}`,
      detail:
        probDecision === 'Extended'
          ? `Extended by ${probExtendDays} days.`
          : probDecision === 'Confirmed'
          ? 'Confirmed as regular full-time team member.'
          : `Probation exit initiated (LWD: ${probLwd}).`,
      category: probDecision === 'Confirmed' ? 'confirmation' : probDecision === 'Extended' ? 'extension' : 'exit',
    });

    if (probDecision === 'Not Confirmed') {
      const exitRec: ExitRecord = {
        id: `EXT-${Date.now().toString().slice(-6)}`,
        employeeId: probTargetEmp.employeeId,
        employeeName: probTargetEmp.fullName,
        department: probTargetEmp.department,
        exitType: 'Probation exit',
        exitReasonCategory: 'Probation non-confirmation',
        resignationDate: todayIST,
        acceptedDate: todayIST,
        noticePeriodDays: 0,
        lastWorkingDay: probLwd,
        isRegrettableAttrition: false,
        status: 'Serving notice',
        exitChecklist: [
          { id: 'ec1', label: 'Collect laptop & issued assets', done: false },
          { id: 'ec2', label: 'Revoke @agresearchlabs.com & tool access', done: false },
        ],
      };
      await saveExit(exitRec);
    }

    setProbTargetEmp(null);
  };

  const probationQueue = useMemo(
    () =>
      employees.filter(
        (e) =>
          e.employmentStatus !== 'Inactive' &&
          (e.probationStatus === 'On Probation' || e.probationStatus === 'Extended')
      ),
    [employees]
  );

  const financeQueue = useMemo(() => {
    return onboardingProfiles.filter(
      (p) => p.verificationStatus === 'Submitted' || p.verificationStatus === 'Sent Back' || p.verificationStatus === 'Finance Verified'
    );
  }, [onboardingProfiles]);

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((item) => item.employeeId === assetEmpId);
    const asset: AssetItem = {
      id: `AST-${Date.now().toString().slice(-6)}`,
      assetCode: assetCode.trim().toUpperCase(),
      assetType,
      brandModel: assetBrand.trim(),
      serialNumber: assetSerial.trim(),
      assignedEmployeeId: emp?.employeeId,
      assignedEmployeeName: emp?.fullName,
      issuedDate: emp ? todayIST : undefined,
      status: emp ? 'Assigned' : 'Available',
    };
    await saveAsset(asset);
    setAssetModalOpen(false);
    setAssetCode('');
    setAssetBrand('');
    setAssetSerial('');
  };

  const handleExportLaunchpad = () => {
    if (!canExportExcel) return;
    exportWorkbookToXlsx({
      filename: `ARL_Launchpad_Pipeline_${todayIST}.xlsx`,
      title: 'AgResearch Labs Launchpad Onboarding & Assets',
      sheets: [
        {
          sheetName: 'Offers Pipeline',
          headers: ['Offer ID', 'Candidate', 'Role', 'Department', 'Expected Joining', 'Source', 'Status', 'Stage', 'Employee ID'],
          rows: offers.map((o) => [
            o.id,
            o.candidateName,
            o.designation,
            o.department,
            o.expectedJoiningDate,
            o.sourceChannel,
            o.offerStatus,
            o.stage,
            o.employeeId || '—',
          ]),
        },
        {
          sheetName: 'Assets Register',
          headers: ['Asset Code', 'Type', 'Brand/Model', 'Serial', 'Assigned To', 'Issued Date', 'Status'],
          rows: assets.map((a) => [
            a.assetCode,
            a.assetType,
            a.brandModel,
            a.serialNumber,
            a.assignedEmployeeName || 'Unassigned',
            a.issuedDate || '—',
            a.status,
          ]),
        },
      ],
      onExportAudit: logExportAudit,
    });
  };

  const checklistProfile = checklistTarget
    ? onboardingProfiles.find((p) => p.offerId === checklistTarget.id) || null
    : null;

  return (
    <Layout title="Launchpad" breadcrumbs={[{ label: 'Pre-Onboarding, Verification, Checklist & Probation' }]}>
      <div className="space-y-5">
        {/* Top Bar & Tabs */}
        <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-xl p-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'pipeline' as const, label: `Pipeline (${offers.length})`, icon: Rocket, show: isElevated },
              { id: 'finance' as const, label: `Finance Verification (${financeQueue.length})`, icon: ShieldCheck, show: isElevated || isFinanceAdmin },
              { id: 'assets' as const, label: `Assets Register (${assets.length})`, icon: Laptop, show: isElevated },
              { id: 'probation' as const, label: `Probation & Decisions (${probationQueue.length})`, icon: UserCheck, show: isElevated },
            ]
              .filter((t) => t.show)
              .map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap ${
                      activeTab === tab.id
                        ? 'bg-[#6B8F3A] text-white'
                        : 'text-[#5B6352] hover:bg-[#F7F5EC] dark:hover:bg-[#26301B]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
          </div>

          <div className="flex items-center gap-2">
            {canExportExcel && (
              <button
                type="button"
                onClick={handleExportLaunchpad}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#E9EFDC] hover:bg-[#DCE3D2] rounded-lg"
              >
                <Download className="w-3.5 h-3.5 text-[#6B8F3A]" />
                Export .xlsx
              </button>
            )}
            {isElevated && activeTab === 'pipeline' && (
              <button
                type="button"
                onClick={() => setOfferModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                New Offer / Joiner
              </button>
            )}
            {isElevated && activeTab === 'assets' && (
              <button
                type="button"
                onClick={() => setAssetModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Asset
              </button>
            )}
          </div>
        </div>

        {/* TAB 1: 9-STAGE PIPELINE */}
        {activeTab === 'pipeline' && isElevated && (
          <div className="space-y-4">
            {/* Stage Counters Strip */}
            <div className="grid grid-cols-3 md:grid-cols-5 lg:grid-cols-9 gap-2">
              {STAGES_META.map((st) => {
                const count = offers.filter((o) => o.stage === st.key).length;
                return (
                  <div
                    key={st.key}
                    className="p-2.5 rounded-xl bg-white dark:bg-[#20251C] border border-[#DCE3D2] text-center"
                  >
                    <p className="font-display text-lg font-extrabold tabular-nums">{count}</p>
                    <p className="text-[10px] text-[#5B6352] leading-tight mt-0.5">{st.label}</p>
                  </div>
                );
              })}
            </div>

            {/* Candidate Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {offers.map((offer) => {
                const profile = onboardingProfiles.find((p) => p.offerId === offer.id);
                const list = profile?.checklist || DEFAULT_ONBOARDING_CHECKLIST;
                const doneCount = list.filter((i) => i.done).length;
                const wsName = workspaces.find((w) => w.id === offer.workspaceId)?.name || 'Greenhouse';
                const canStartDay1 =
                  offer.stage !== 'DAY_1_ACTIVE' &&
                  offer.stage !== 'PROBATION' &&
                  offer.stage !== 'CONFIRMED' &&
                  offer.stage !== 'DID_NOT_JOIN';

                return (
                  <div
                    key={offer.id}
                    className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-sm font-bold">{offer.candidateName}</h3>
                          <span className="px-2 py-0.5 rounded bg-[#E9EFDC] text-[#1E4D33] text-[10px] font-semibold">
                            {offer.stage.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="text-xs text-[#5B6352] mt-0.5">
                          {offer.designation} · {offer.department} · {wsName}
                        </p>
                      </div>
                      <span className="font-mono-tabular text-xs font-semibold text-[#6B8F3A]">
                        {offer.employeeId || 'ID Pending'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] bg-[#F7F5EC] dark:bg-[#26301B] p-3 rounded-xl">
                      <div>
                        <span className="text-[#5B6352] block">Expected DOJ</span>
                        <span className="font-mono-tabular font-semibold">{formatReadableDate(offer.expectedJoiningDate)}</span>
                      </div>
                      <div>
                        <span className="text-[#5B6352] block">Suggested ARL Email</span>
                        <span className="font-medium truncate block">
                          {profile?.suggestedArlEmail || suggestArlEmail(offer.candidateName)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#5B6352] block">Finance KYC</span>
                        <span className="font-semibold">{profile?.verificationStatus || 'Draft'}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      {isPcAdmin && (
                        <button
                          type="button"
                          onClick={() => setChecklistTarget(offer)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5 text-[#6B8F3A]" />
                          Checklist ({doneCount}/{list.length})
                        </button>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        {canStartDay1 && (
                          <>
                            <button
                              type="button"
                              onClick={() => void activateDay1(offer)}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg"
                            >
                              Activate Day 1
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEarlyTarget(offer);
                                setEarlyReason('');
                              }}
                              className="px-2.5 py-1.5 text-xs font-medium border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
                            >
                              Start Day 1 Early
                            </button>
                            <button
                              type="button"
                              onClick={() => void markDidNotJoin(offer.id)}
                              className="px-2.5 py-1.5 text-xs font-medium text-[#A3251E] border border-[#F5C6C4] rounded-lg hover:bg-[#FDF2F2]"
                            >
                              Did Not Join
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: FINANCE VERIFICATION QUEUE (FINANCE_ADMIN + P&C) */}
        {activeTab === 'finance' && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE3D2] flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-bold">Finance Verification Queue (Masked KYC Only)</h3>
                <p className="text-xs text-[#5B6352] mt-0.5">
                  Only masked PAN, Aadhaar last-4, and Bank Account last-4 + IFSC are exposed for verification.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F5EC] border-b border-[#DCE3D2] text-[#5B6352]">
                    <th className="py-3 px-4">Candidate</th>
                    <th className="py-3 px-4">PAN (Masked)</th>
                    <th className="py-3 px-4">Aadhaar (Last 4)</th>
                    <th className="py-3 px-4">Bank Account / IFSC</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Verify / Send Back</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3D2]/60">
                  {financeQueue.map((prof) => (
                    <tr key={prof.id}>
                      <td className="py-3 px-4">
                        <p className="font-semibold">{prof.candidateName}</p>
                        <p className="text-[11px] text-[#5B6352]">{prof.personalEmail}</p>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular">{maskPan(prof.panMasked)}</td>
                      <td className="py-3 px-4 font-mono-tabular">{maskLast4(prof.aadhaarLast4)}</td>
                      <td className="py-3 px-4 font-mono-tabular">
                        {maskLast4(prof.bankAccountLast4)} · {prof.bankIfsc || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            prof.verificationStatus === 'Finance Verified'
                              ? 'bg-[#D8F3DC] text-[#1E4D33]'
                              : prof.verificationStatus === 'Sent Back'
                              ? 'bg-[#FFD6D6] text-[#7E2A17]'
                              : 'bg-[#FFF3B0] text-[#7A4A10]'
                          }`}
                        >
                          {prof.verificationStatus}
                        </span>
                        {prof.financeNote && <p className="text-[10px] text-[#A3251E] mt-0.5">{prof.financeNote}</p>}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        {prof.verificationStatus !== 'Finance Verified' && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                await saveOnboardingProfile({
                                  ...prof,
                                  verificationStatus: 'Finance Verified',
                                  verifiedBy: currentEmployee?.fullName || 'Finance Admin',
                                });
                                const matchedOffer = offers.find((o) => o.id === prof.offerId);
                                if (matchedOffer) {
                                  await saveOffer({ ...matchedOffer, stage: 'ID_AND_EMAIL_READY' });
                                }
                                addToast({ type: 'success', title: 'Verified by Finance' });
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#6B8F3A] text-white rounded-lg"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Verify
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSendBackTarget(prof);
                                setFinanceNote('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-[#F5C6C4] text-[#A3251E] rounded-lg"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Send Back
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: ASSETS REGISTER */}
        {activeTab === 'assets' && isElevated && (
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F5EC] border-b border-[#DCE3D2] text-[#5B6352]">
                    <th className="py-3 px-4">Asset Code</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Brand / Model</th>
                    <th className="py-3 px-4">Serial #</th>
                    <th className="py-3 px-4">Assigned To</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3D2]/60">
                  {assets.map((a) => (
                    <tr key={a.id}>
                      <td className="py-3 px-4 font-mono-tabular font-bold">{a.assetCode}</td>
                      <td className="py-3 px-4">{a.assetType}</td>
                      <td className="py-3 px-4 font-medium">{a.brandModel}</td>
                      <td className="py-3 px-4 font-mono-tabular text-[#5B6352]">{a.serialNumber}</td>
                      <td className="py-3 px-4">{a.assignedEmployeeName || 'Available Stock'}</td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded bg-[#E9EFDC] text-[#1E4D33] font-semibold text-[11px]">
                          {a.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {a.status === 'Assigned' && (
                          <button
                            type="button"
                            onClick={() =>
                              void saveAsset({
                                ...a,
                                status: 'Returned',
                                returnedDate: todayIST,
                                assignedEmployeeId: undefined,
                                assignedEmployeeName: undefined,
                              })
                            }
                            className="px-2.5 py-1 text-[11px] font-medium border border-[#DCE3D2] rounded-md hover:bg-[#F7F5EC]"
                          >
                            Mark Returned
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: PROBATION COUNTDOWN & A/B/C DECISIONS */}
        {activeTab === 'probation' && isElevated && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {probationQueue.length === 0 ? (
              <div className="col-span-2 bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl p-8 text-center text-xs text-[#5B6352]">
                No employees currently on probation.
              </div>
            ) : (
              probationQueue.map((emp) => {
                const daysLeft = emp.probationEndDate ? diffCalendarDaysIST(todayIST, emp.probationEndDate) : 30;
                return (
                  <div
                    key={emp.employeeId}
                    className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="font-display text-sm font-bold">{emp.fullName}</h3>
                        <p className="text-xs text-[#5B6352]">
                          {emp.designation} · {emp.department}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          daysLeft <= 14 ? 'bg-[#FFF3B0] text-[#7A4A10]' : 'bg-[#E9EFDC] text-[#1E4D33]'
                        }`}
                      >
                        {daysLeft >= 0 ? `${daysLeft}d remaining` : `${Math.abs(daysLeft)}d overdue`}
                      </span>
                    </div>

                    <div className="text-xs text-[#5B6352] flex items-center gap-3">
                      <span>Joined: {formatReadableDate(emp.joiningDate)}</span>
                      <span>·</span>
                      <span>Review Due: {formatReadableDate(emp.probationEndDate || '')}</span>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-2 border-t border-[#DCE3D2]">
                      <button
                        type="button"
                        onClick={() => openProbationDecisionModal(emp, 'Confirmed')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#6B8F3A] rounded-lg"
                      >
                        Template A · Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => openProbationDecisionModal(emp, 'Extended')}
                        className="px-3 py-1.5 text-xs font-medium border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
                      >
                        Template B · Extend
                      </button>
                      <button
                        type="button"
                        onClick={() => openProbationDecisionModal(emp, 'Not Confirmed')}
                        className="px-3 py-1.5 text-xs font-medium text-[#A3251E] border border-[#F5C6C4] rounded-lg hover:bg-[#FDF2F2]"
                      >
                        Template C · Not Confirm
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* New Offer / Joiner Modal */}
      {offerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3D2]">
              <h3 className="font-display text-sm font-bold flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-[#6B8F3A]" />
                Create Launchpad Offer / Joiner
              </h3>
              <button type="button" onClick={() => setOfferModalOpen(false)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>

            <form onSubmit={handleCreateOffer} className="mt-4 space-y-3 text-xs">
              <div className="p-2.5 rounded-xl bg-[#F7F5EC] border border-[#DCE3D2] flex items-center gap-4">
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input type="radio" checked={!isExistingJoiner} onChange={() => setIsExistingJoiner(false)} />
                  New Joiner (9-Stage Pipeline)
                </label>
                <label className="flex items-center gap-2 font-semibold cursor-pointer">
                  <input type="radio" checked={isExistingJoiner} onChange={() => setIsExistingJoiner(true)} />
                  Existing Employee Backfill
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Full Name *</label>
                  <input required type="text" value={candName} onChange={(e) => setCandName(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Personal Email *</label>
                  <input required type="email" value={candPersonalEmail} onChange={(e) => setCandPersonalEmail(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Designation *</label>
                  <input required type="text" value={candDesignation} onChange={(e) => setCandDesignation(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Department *</label>
                  <select value={candDept} onChange={(e) => setCandDept(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white">
                    {departments.map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Workspace *</label>
                  <select value={candWsId} onChange={(e) => setCandWsId(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white">
                    {workspaces.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Shift *</label>
                  <select value={candShiftId} onChange={(e) => setCandShiftId(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white">
                    {shifts.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Reporting Manager *</label>
                  <select value={candMgrId} onChange={(e) => setCandMgrId(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white">
                    {employees.map((e) => (
                      <option key={e.employeeId} value={e.employeeId}>
                        {e.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Expected Joining Date *</label>
                  <input required type="date" value={candJoinDate} onChange={(e) => setCandJoinDate(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Offered Annual CTC (INR) *</label>
                  <input required type="number" value={candCtc} onChange={(e) => setCandCtc(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Hiring Source & Days to Hire</label>
                  <div className="flex gap-2">
                    <select value={candSource} onChange={(e) => setCandSource(e.target.value)} className="flex-1 px-2 py-2 border border-[#DCE3D2] rounded-lg bg-white">
                      <option value="LinkedIn">LinkedIn</option>
                      <option value="Referral">Referral</option>
                      <option value="Campus">Campus</option>
                      <option value="Agency">Agency</option>
                      <option value="Direct">Direct</option>
                    </select>
                    <input type="number" value={candTimeToHire} onChange={(e) => setCandTimeToHire(e.target.value)} className="w-16 px-2 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                  </div>
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-[#E9EFDC] text-[11px]">
                Auto ID: <span className="font-mono-tabular font-bold">{generateNextEmployeeId()}</span> · Suggested Email:{' '}
                <span className="font-semibold">{suggestArlEmail(candName)}</span>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setOfferModalOpen(false)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                  Create Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 25-Item Group A-D Checklist Drawer */}
      {checklistTarget && checklistProfile && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#1E241B]/45">
          <div className="bg-white dark:bg-[#20251C] w-full max-w-lg h-full shadow-2xl border-l border-[#DCE3D2] p-6 overflow-y-auto space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE3D2]">
              <div>
                <h3 className="font-display text-sm font-bold">25-Item P&C Onboarding Checklist</h3>
                <p className="text-xs text-[#5B6352]">{checklistTarget.candidateName} ({checklistTarget.employeeId})</p>
              </div>
              <button type="button" onClick={() => setChecklistTarget(null)}>
                <X className="w-4 h-4 text-[#5B6352]" />
              </button>
            </div>

            {(['A', 'B', 'C', 'D'] as const).map((grp) => {
              const items = (checklistProfile.checklist?.length ? checklistProfile.checklist : DEFAULT_ONBOARDING_CHECKLIST).filter(
                (i) => i.group === grp
              );
              if (items.length === 0) return null;
              return (
                <div key={grp} className="space-y-1.5">
                  <p className="text-xs font-bold text-[#6B8F3A]">
                    Group {grp}: {items[0].groupTitle}
                  </p>
                  <div className="space-y-1">
                    {items.map((item) => (
                      <label
                        key={item.id}
                        className="flex items-center gap-2.5 p-2 rounded-lg bg-[#F7F5EC] dark:bg-[#26301B] text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={() => void toggleChecklistItem(checklistProfile, item.id)}
                        />
                        <span className={item.done ? 'line-through text-[#5B6352]' : ''}>{item.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Start Day 1 Early Modal */}
      {earlyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl shadow-xl max-w-md w-full p-5">
            <h3 className="font-display text-sm font-bold">Start Day 1 Early · {earlyTarget.candidateName}</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await activateDay1(earlyTarget, earlyReason.trim());
                setEarlyTarget(null);
              }}
              className="mt-3 space-y-3 text-xs"
            >
              <label className="block font-medium">Mandatory Reason for Early Start *</label>
              <input
                required
                type="text"
                value={earlyReason}
                onChange={(e) => setEarlyReason(e.target.value)}
                placeholder="e.g., Joined early for farm trial kickoff"
                className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEarlyTarget(null)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                  Activate Today
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Finance Send-Back Modal */}
      {sendBackTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl shadow-xl max-w-md w-full p-5">
            <h3 className="font-display text-sm font-bold">Send Back Verification · {sendBackTarget.candidateName}</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await saveOnboardingProfile({
                  ...sendBackTarget,
                  verificationStatus: 'Sent Back',
                  financeNote: financeNote.trim(),
                });
                setSendBackTarget(null);
              }}
              className="mt-3 space-y-3 text-xs"
            >
              <label className="block font-medium">Correction Note for Candidate / P&C *</label>
              <input
                required
                type="text"
                value={financeNote}
                onChange={(e) => setFinanceNote(e.target.value)}
                placeholder="e.g., Bank IFSC mismatch, please re-submit..."
                className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSendBackTarget(null)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#A3251E] rounded-lg">
                  Send Back
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Probation Decision Modal */}
      {probTargetEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl shadow-xl max-w-md w-full p-5">
            <h3 className="font-display text-sm font-bold">
              Probation Decision ({probDecision}) · {probTargetEmp.fullName}
            </h3>
            <form onSubmit={handleSaveProbationDecision} className="mt-4 space-y-3 text-xs">
              {probDecision === 'Extended' && (
                <div>
                  <label className="block font-medium mb-1">Extension Duration</label>
                  <select
                    value={probExtendDays}
                    onChange={(e) => setProbExtendDays(Number(e.target.value) as 30 | 60 | 90)}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white"
                  >
                    <option value={30}>30 days</option>
                    <option value={60}>60 days</option>
                    <option value={90}>90 days</option>
                  </select>
                </div>
              )}
              {probDecision === 'Not Confirmed' && (
                <div className="p-3 rounded-lg bg-[#FDF2F2] border border-[#F5C6C4] space-y-2">
                  <p className="text-[#A3251E] font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Auto-triggers Offboarding Exit Record
                  </p>
                  <label className="block font-medium">Mandatory Last Working Day *</label>
                  <input
                    required
                    type="date"
                    value={probLwd}
                    onChange={(e) => setProbLwd(e.target.value)}
                    className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white font-mono-tabular"
                  />
                </div>
              )}
              <div>
                <label className="block font-medium mb-1">Email Draft Ready for P&C</label>
                <textarea
                  rows={4}
                  value={probEmailDraft}
                  onChange={(e) => setProbEmailDraft(e.target.value)}
                  className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setProbTargetEmp(null)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                  Confirm Outcome
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Asset Modal */}
      {assetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E241B]/45 p-4">
          <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] rounded-2xl shadow-xl max-w-md w-full p-5">
            <h3 className="font-display text-sm font-bold">Issue / Register Asset</h3>
            <form onSubmit={handleSaveAsset} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Asset Code *</label>
                  <input required type="text" value={assetCode} onChange={(e) => setAssetCode(e.target.value)} placeholder="ARL-LAP-021" className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Asset Type *</label>
                  <select value={assetType} onChange={(e) => setAssetType(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white">
                    {assetTypes.filter((t) => t.active).map((t) => (
                      <option key={t.id} value={t.name}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Brand / Model *</label>
                <input required type="text" value={assetBrand} onChange={(e) => setAssetBrand(e.target.value)} placeholder="MacBook Pro M3 14" className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg" />
              </div>
              <div>
                <label className="block font-medium mb-1">Serial Number *</label>
                <input required type="text" value={assetSerial} onChange={(e) => setAssetSerial(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg font-mono-tabular" />
              </div>
              <div>
                <label className="block font-medium mb-1">Issue To Employee</label>
                <select value={assetEmpId} onChange={(e) => setAssetEmpId(e.target.value)} className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white">
                  <option value="">Keep in Available Stock</option>
                  {employees.map((e) => (
                    <option key={e.employeeId} value={e.employeeId}>
                      {e.fullName} ({e.employeeId})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAssetModalOpen(false)} className="px-4 py-2 border border-[#DCE3D2] rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 font-semibold text-white bg-[#6B8F3A] rounded-lg">
                  Save Asset
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
};
