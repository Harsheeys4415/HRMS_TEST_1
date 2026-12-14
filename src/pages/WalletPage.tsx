import React, { useState } from 'react';
import { ExternalLink, Eye, EyeOff, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';
import { Layout } from '../components/Layout';
import { useApp } from '../context/AppContext';

export const WalletPage: React.FC = () => {
  const { currentEmployee, razorpayStatus, refreshRazorpayStatus } = useApp();
  const [showSalary, setShowSalary] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const ctc = currentEmployee?.ctcSummary;
  const razorpayLink = ctc?.razorpayXLink || 'https://payroll.razorpay.com/';

  const formatInr = (val: number) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshRazorpayStatus();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <Layout title="My Wallet" breadcrumbs={[{ label: 'Compensation & RazorpayX Payroll' }]}>
      <div className="max-w-3xl space-y-5">
        <div className="bg-white dark:bg-[#20251C] border border-[#DCE3D2] dark:border-[#30382B] rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[#E9EFDC] dark:bg-[#26301B] text-[#6B8F3A] flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-extrabold">Compensation Summary</h2>
                <p className="text-xs text-[#5B6352] dark:text-[#A8B29D]">
                  Read-only salary summary · Payslips & tax declarations live in RazorpayX Payroll
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSalary((s) => !s)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
              >
                {showSalary ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {showSalary ? 'Hide Figures' : 'Show Figures'}
              </button>
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void handleRefresh()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#DCE3D2] rounded-lg hover:bg-[#F7F5EC]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#F7F5EC] dark:bg-[#26301B] border border-[#DCE3D2]">
              <p className="text-xs text-[#5B6352]">Annual CTC</p>
              <p className="font-display text-2xl font-extrabold tabular-nums mt-1">
                {showSalary && ctc?.annualCtcInr ? formatInr(ctc.annualCtcInr) : '••••••••'}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#E9EFDC]/65 dark:bg-[#26301B] border border-[#DCE3D2]">
              <p className="text-xs text-[#5B6352]">Monthly Gross</p>
              <p className="font-display text-2xl font-extrabold tabular-nums mt-1">
                {showSalary && ctc?.monthlyGrossInr ? formatInr(ctc.monthlyGrossInr) : '••••••••'}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[#DCE3D2] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-[#5B6352]">
              <ShieldCheck className="w-4 h-4 text-[#6B8F3A] shrink-0" />
              <span>
                RazorpayX Status:{' '}
                <strong className="text-[#1E241B] dark:text-[#ECEDE4]">
                  {razorpayStatus?.configured ? 'Connected (Read-only)' : 'Direct Portal Access'}
                </strong>
              </span>
            </div>

            <a
              href={razorpayLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#6B8F3A] hover:bg-[#5A7B2F] rounded-xl transition-colors whitespace-nowrap"
            >
              Open RazorpayX
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </Layout>
  );
};
