import { useEffect, useState } from "react";
import { ArrowRight, IndianRupee, ShieldCheck, Users, Wallet } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDate, formatINR } from "@/lib/format";
import { Card, Skeleton, StatCard } from "@/components/ui/Primitives";
import { MonthlyTrendsChart } from "@/components/charts/Charts";

interface TransparencyResponse {
  summary: {
    total_donations: number;
    total_expenses: number;
    remaining_balance: number;
    beneficiaries_supported: number;
    utilization_percent: number;
  };
  source_breakdown: { source_type: string; amount: number }[];
  campaign_allocation: {
    id: number;
    title: string;
    category: string;
    raised_amount: number;
    expenses_amount: number;
    remaining_amount: number;
    beneficiaries_reached: number;
  }[];
  monthly_trends: { month: string; donations: number; expenses: number }[];
  distribution_records: {
    distribution_code: string;
    campaign_title: string;
    beneficiary_cohort: string;
    district: string;
    item_name: string;
    allocated_quantity: number;
    unit: string;
    distributed_at: string;
  }[];
}

export default function TransparencyPage() {
  const [data, setData] = useState<TransparencyResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<TransparencyResponse>("/public/transparency")
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 space-y-6">
        <Skeleton className="h-28" />
        <Skeleton className="h-80" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
      <div>
        <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" /> Public Financial Transparency Portal
        </div>
        <h1 className="mt-3 text-2xl font-bold text-navy-900 sm:text-3xl">
          Rupee-to-Impact Transparency Dashboard
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Live database breakdown distinguishing sandbox demo gifts, administrator-recorded bank transfers, expenses, and FEFO dispatches.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Verified Donations" value={formatINR(data.summary.total_donations)} icon={IndianRupee} accent="emerald" />
        <StatCard label="Total Recorded Expenses" value={formatINR(data.summary.total_expenses)} subtext={`${data.summary.utilization_percent}% utilized`} icon={Wallet} accent="navy" />
        <StatCard label="Remaining Balance" value={formatINR(data.summary.remaining_balance)} icon={ShieldCheck} accent="emerald" />
        <StatCard label="Beneficiaries Supported" value={data.summary.beneficiaries_supported} icon={Users} accent="amber" />
      </div>

      {/* Rupee-to-Impact Flow Visualization */}
      <Card className="p-6">
        <h2 className="text-base font-bold text-slate-900">Rupee-to-Impact Value Chain</h2>
        <p className="text-xs text-slate-500">How contributions flow from verification to field procurement and beneficiary delivery.</p>
        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-4 items-center">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
            <p className="text-xs font-semibold text-emerald-800">1. Verified Inflow</p>
            <p className="mt-1 text-xl font-bold text-emerald-900">{formatINR(data.summary.total_donations)}</p>
            <div className="mt-2 space-y-1">
              {data.source_breakdown.map((s) => (
                <p key={s.source_type} className="text-[11px] text-emerald-800 flex justify-between">
                  <span>{s.source_type}</span>
                  <strong>{formatINR(s.amount)}</strong>
                </p>
              ))}
            </div>
          </div>
          <div className="hidden md:flex justify-center text-slate-400"><ArrowRight className="h-6 w-6" /></div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-700">2. Audited Expenses</p>
            <p className="mt-1 text-xl font-bold text-navy-900">{formatINR(data.summary.total_expenses)}</p>
            <p className="mt-2 text-[11px] text-slate-500">
              Reserve Balance: <strong>{formatINR(data.summary.remaining_balance)}</strong>
            </p>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4">
            <p className="text-xs font-semibold text-sky-800">3. Verified Impact</p>
            <p className="mt-1 text-xl font-bold text-sky-900">{data.summary.beneficiaries_supported} People</p>
            <p className="mt-2 text-[11px] text-sky-800">
              {data.distribution_records.length}+ FEFO batch distributions logged
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="p-6 lg:col-span-7">
          <h2 className="text-base font-bold text-slate-900">Monthly Donation vs Expense Trends</h2>
          <div className="mt-4">
            <MonthlyTrendsChart data={data.monthly_trends} />
          </div>
        </Card>

        <Card className="p-6 lg:col-span-5">
          <h2 className="text-base font-bold text-slate-900">Campaign-Wise Allocation</h2>
          <div className="mt-4 space-y-3">
            {data.campaign_allocation.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No campaigns recorded yet.</p>
            ) : (
              data.campaign_allocation.map((c) => (
                <div key={c.id} className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
                  <div className="flex justify-between gap-2 text-xs font-semibold text-slate-900">
                    <span className="truncate">{c.title}</span>
                    <span className="text-emerald-700 shrink-0">{formatINR(c.raised_amount)}</span>
                  </div>
                  <div className="mt-1 flex justify-between text-[11px] text-slate-500">
                    <span>Spent: {formatINR(c.expenses_amount)}</span>
                    <span>Balance: {formatINR(c.remaining_amount)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <Card className="p-6">
        <h2 className="text-base font-bold text-slate-900">Recent Public Distribution Records</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th className="py-2.5 pr-4">Code</th>
                <th className="py-2.5 pr-4">Campaign</th>
                <th className="py-2.5 pr-4">Cohort ID (Masked)</th>
                <th className="py-2.5 pr-4">District</th>
                <th className="py-2.5 pr-4">Item Allocated</th>
                <th className="py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.distribution_records.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No resource distributions recorded yet.
                  </td>
                </tr>
              ) : (
                data.distribution_records.map((d) => (
                  <tr key={d.distribution_code}>
                    <td className="py-2.5 pr-4 font-mono">{d.distribution_code}</td>
                    <td className="py-2.5 pr-4 font-medium text-slate-900">{d.campaign_title}</td>
                    <td className="py-2.5 pr-4 font-mono text-emerald-700">{d.beneficiary_cohort}</td>
                    <td className="py-2.5 pr-4">{d.district}</td>
                    <td className="py-2.5 pr-4">{d.allocated_quantity} {d.unit} · {d.item_name}</td>
                    <td className="py-2.5 text-slate-500">{formatDate(d.distributed_at)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
