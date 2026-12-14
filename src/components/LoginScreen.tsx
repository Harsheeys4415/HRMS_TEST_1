import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Leaf,
  Lock,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { OnboardingProfile } from '../types/hrms';
import { maskLast4, maskPan } from '../utils/exportUtils';

export const LoginScreen: React.FC = () => {
  const {
    signInWithGoogle,
    domainRejectedReason,
    companySettings,
    offers,
    onboardingProfiles,
    preOnboardingFields,
    saveOnboardingProfile,
    preOnboardingGuestId,
    setPreOnboardingGuestId,
    addToast,
  } = useApp();

  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [guestValues, setGuestValues] = useState<Record<string, string>>({});
  const [guestSubmitting, setGuestSubmitting] = useState(false);

  const pendingOffers = useMemo(
    () => offers.filter((o) => o.stage !== 'DID_NOT_JOIN' && o.offerStatus !== 'Declined'),
    [offers]
  );

  const activeGuestOffer = useMemo(
    () => pendingOffers.find((o) => o.id === preOnboardingGuestId) || null,
    [pendingOffers, preOnboardingGuestId]
  );

  const existingGuestProfile = useMemo(
    () => onboardingProfiles.find((p) => p.offerId === preOnboardingGuestId) || null,
    [onboardingProfiles, preOnboardingGuestId]
  );

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to complete Google Sign-In.');
    } finally {
      setSigningIn(false);
    }
  };

  const openGuestPortal = (offerId?: string) => {
    const chosenId = offerId || pendingOffers[0]?.id || 'GUEST_NEW';
    const existing = onboardingProfiles.find((p) => p.offerId === chosenId);
    const offer = pendingOffers.find((o) => o.id === chosenId);
    setPreOnboardingGuestId(chosenId);
    setGuestValues({
      fullName: existing?.candidateName || offer?.candidateName || '',
      personalEmail: existing?.personalEmail || offer?.personalEmail || '',
      phone: existing?.phone || offer?.phone || '',
      gender: existing?.gender || '',
      dateOfBirth: existing?.dateOfBirth || '',
      address: existing?.address || '',
      emergencyContactName: existing?.emergencyContactName || '',
      emergencyContactPhone: existing?.emergencyContactPhone || '',
      pan: existing?.panMasked || '',
      aadhaar: existing?.aadhaarLast4 || '',
      bankAccount: existing?.bankAccountLast4 || '',
      bankIfsc: existing?.bankIfsc || '',
      educationSummary: existing?.educationSummary || '',
      previousEmployment: existing?.previousEmployment || '',
      idCardPhoto: existing?.idCardPhotoSubmitted ? 'Submitted' : '',
    });
  };

  const handleGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestValues.fullName?.trim() || !guestValues.personalEmail?.trim()) {
      addToast({ type: 'error', title: 'Required Fields Missing', message: 'Full name and personal email are required.' });
      return;
    }
    setGuestSubmitting(true);
    try {
      const offer = activeGuestOffer;
      const profileId = existingGuestProfile?.id || `ONB-${Date.now().toString().slice(-6)}`;
      const nextProfile: OnboardingProfile = {
        id: profileId,
        offerId: offer?.id || preOnboardingGuestId || undefined,
        employeeId: offer?.employeeId,
        candidateName: guestValues.fullName.trim(),
        personalEmail: guestValues.personalEmail.trim().toLowerCase(),
        gender: guestValues.gender || undefined,
        dateOfBirth: guestValues.dateOfBirth || undefined,
        phone: guestValues.phone || undefined,
        address: guestValues.address || undefined,
        emergencyContactName: guestValues.emergencyContactName || undefined,
        emergencyContactPhone: guestValues.emergencyContactPhone || undefined,
        panMasked: guestValues.pan ? maskPan(guestValues.pan) : undefined,
        aadhaarLast4: guestValues.aadhaar ? maskLast4(guestValues.aadhaar) : undefined,
        bankAccountLast4: guestValues.bankAccount ? maskLast4(guestValues.bankAccount) : undefined,
        bankIfsc: guestValues.bankIfsc?.trim().toUpperCase() || undefined,
        educationSummary: guestValues.educationSummary || undefined,
        previousEmployment: guestValues.previousEmployment || undefined,
        idCardPhotoSubmitted: Boolean(guestValues.idCardPhoto?.trim()),
        verificationStatus: 'Submitted',
        checklist: existingGuestProfile?.checklist || [],
      };
      await saveOnboardingProfile(nextProfile);
      addToast({
        type: 'success',
        title: 'Pre-Onboarding Submitted',
        message: 'Masked KYC details sent to P&C and Finance Verification Queue.',
      });
      setPreOnboardingGuestId(null);
    } finally {
      setGuestSubmitting(false);
    }
  };

  if (preOnboardingGuestId) {
    return (
      <div className="min-h-screen bg-[#F7F5EC] text-[#1E241B] py-8 px-4 sm:px-6">
        <div className="max-w-2xl mx-auto bg-white border border-[#DCE3D2] rounded-2xl shadow-sm overflow-hidden">
          <div className="px-6 py-5 border-b border-[#DCE3D2] bg-[#E9EFDC]/50 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#6B8F3A] text-white flex items-center justify-center shrink-0">
                <Leaf className="w-4 h-4" />
              </div>
              <div>
                <h1 className="font-display text-base font-bold text-[#1E241B]">
                  AgResearch Labs · Pre-Onboarding Form
                </h1>
                <p className="text-xs text-[#5B6352]">
                  {activeGuestOffer
                    ? `Offer: ${activeGuestOffer.designation} (${activeGuestOffer.department})`
                    : 'New Joiner Verification Intake (PAN/Aadhaar/Bank numbers are masked on save)'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPreOnboardingGuestId(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E241B] bg-white border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </button>
          </div>

          <form onSubmit={handleGuestSubmit} className="p-6 space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-[#E9EFDC]/60 border border-[#DCE3D2] text-[#1E241B] flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-[#6B8F3A] shrink-0" />
              <span>
                Only masked last-4 digits of Aadhaar/Bank and masked PAN are stored for Finance Verification.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {preOnboardingFields
                .filter((f) => f.enabled)
                .map((field) => {
                  const val = guestValues[field.key] || '';
                  const isLong = field.key === 'address' || field.key === 'educationSummary' || field.key === 'previousEmployment';
                  return (
                    <div key={field.key} className={isLong ? 'sm:col-span-2' : ''}>
                      <label className="block font-medium text-[#1E241B] mb-1">
                        {field.label} {field.required && <span className="text-[#A3251E]">*</span>}
                      </label>
                      {field.key === 'dateOfBirth' ? (
                        <input
                          type="date"
                          required={field.required}
                          value={val}
                          onChange={(e) => setGuestValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                          className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white font-mono-tabular"
                        />
                      ) : field.key === 'gender' ? (
                        <select
                          required={field.required}
                          value={val}
                          onChange={(e) => setGuestValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                          className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white"
                        >
                          <option value="">Select</option>
                          <option value="Female">Female</option>
                          <option value="Male">Male</option>
                          <option value="Non-binary">Non-binary</option>
                          <option value="Prefer not to say">Prefer not to say</option>
                        </select>
                      ) : isLong ? (
                        <textarea
                          rows={2}
                          required={field.required}
                          value={val}
                          onChange={(e) => setGuestValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                          className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white"
                        />
                      ) : (
                        <input
                          type={field.key === 'personalEmail' ? 'email' : 'text'}
                          required={field.required}
                          value={val}
                          placeholder={
                            field.key === 'pan'
                              ? 'ABCDE1234F'
                              : field.key === 'aadhaar'
                              ? 'Last 4 digits or 12-digit (auto-masked)'
                              : field.key === 'bankAccount'
                              ? 'Account number (auto-masked to last 4)'
                              : field.key === 'idCardPhoto'
                              ? 'File name or Drive link'
                              : ''
                          }
                          onChange={(e) => setGuestValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                          className="w-full px-3 py-2 border border-[#DCE3D2] rounded-lg bg-white"
                        />
                      )}
                    </div>
                  );
                })}
            </div>

            <div className="pt-4 border-t border-[#DCE3D2] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPreOnboardingGuestId(null)}
                className="px-4 py-2 text-xs font-medium text-[#1E241B] bg-white border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={guestSubmitting}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-lg disabled:opacity-60"
              >
                {guestSubmitting ? 'Submitting...' : 'Submit Pre-Onboarding Details'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F5EC] text-[#1E241B] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-[#DCE3D2] rounded-2xl shadow-sm p-7 sm:p-8">
        <div className="flex items-center gap-3">
          {companySettings.companyLogoUrl ? (
            <img
              src={companySettings.companyLogoUrl}
              alt={companySettings.companyName || 'AgResearch Labs'}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-xl object-cover border border-[#DCE3D2]"
            />
          ) : (
            <div className="w-11 h-11 rounded-xl bg-[#6B8F3A] text-white flex items-center justify-center shadow-xs shrink-0">
              <Leaf className="w-5 h-5" />
            </div>
          )}
          <div>
            <h1 className="font-display text-lg font-extrabold text-[#1E241B] tracking-tight">
              {companySettings.companyName || 'AgResearch Labs'}
            </h1>
            <p className="text-xs text-[#5B6352]">ARL HRMS · People, Attendance & Workspace</p>
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-[#DCE3D2]">
          <h2 className="font-display text-base font-bold text-[#1E241B]">Sign in with your ARL Google account</h2>
          <p className="text-xs text-[#5B6352] mt-1.5 leading-relaxed">
            Access The Daily Patch, Who’s Where, Time Off, The Roots org tree, and your workspace tools.
          </p>

          {(domainRejectedReason || authError) && (
            <div className="mt-4 p-3.5 rounded-xl bg-[#FDF2F2] border border-[#F5C6C4] flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#A3251E] mt-0.5 shrink-0" />
              <p className="text-xs text-[#A3251E] leading-relaxed">{domainRejectedReason || authError}</p>
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={handleGoogleSignIn}
            className="mt-5 w-full min-h-[44px] flex items-center justify-center gap-3 px-4 py-2.5 bg-white hover:bg-[#F7F5EC] border border-[#DCE3D2] rounded-xl text-sm font-medium text-[#1E241B] transition-colors disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            {signingIn ? 'Signing in...' : 'Continue with Google'}
          </button>

          <div className="mt-6 space-y-2.5 text-xs text-[#5B6352]">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#6B8F3A] shrink-0" />
              <span>
                Domain restricted to @{companySettings.approvedDomain || 'agresearchlabs.com'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#6B8F3A] shrink-0" />
              <span>Auto-links your Google login to your AgResearch Labs profile.</span>
            </div>
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-[#5B6352] shrink-0" />
              <span>Server-synchronized Asia/Kolkata (IST) attendance clock.</span>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-[#DCE3D2] flex items-center justify-between gap-3">
            <span className="text-[11px] text-[#5B6352]">Joining AgResearch Labs soon?</span>
            <button
              type="button"
              onClick={() => openGuestPortal()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6B8F3A] hover:text-[#5A7B2F]"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Pre-Onboarding Portal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
