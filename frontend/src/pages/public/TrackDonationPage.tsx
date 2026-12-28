import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, Download, Search, ShieldCheck } from "lucide-react";
import { apiFetch, API_BASE } from "@/lib/api";
import { formatDateTime, formatINR } from "@/lib/format";
import { Button, Card, EmptyState, StatusBadge } from "@/components/ui/Primitives";

interface TimelineStep {
  step: number;
  title: string;
  completed: boolean;
  timestamp: string | null;
  detail: string;
}

interface TrackResult {
  donation_code: string;
  donor_display_name: string;
  amount: number;
  currency: string;
  status: string;
  source_type: string;
  campaign_title: string;
  receipt_number: string | null;
  timeline: TimelineStep[];
  verified_distributions: {
    distribution_code: string;
    beneficiary_cohort_id: string;
    support_category: string;
    district: string;
    item_name: string;
    allocated_quantity: number;
    unit: string;
    distributed_at: string;
  }[];
}

export default function TrackDonationPage() {
  const [params] = useSearchParams();
  const [code, setCode] = useState(params.get("id") || "");
  const [recentCodes, setRecentCodes] = useState<string[]>([]);
  const [result, setResult] = useState<TrackResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const lookup = async (targetCode: string) => {
    if (!targetCode.trim()) return;
    setLoading(true);
    setError("");
    try {
      const data = await apiFetch<TrackResult>(`/public/donations/${encodeURIComponent(targetCode.trim())}/track`);
      setResult(data);
    } catch (err: any) {
      setResult(null);
      setError(err.message || "Donation ID not found.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (code) {
      lookup(code);
    }
    apiFetch<{ recent_donation_codes?: string[] }>("/public/impact")
      .then((res) => {
        const list = res.recent_donation_codes || [];
        setRecentCodes(list);
        if (!params.get("id") && list.length > 0) {
          setCode(list[0]);
          lookup(list[0]);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900 sm:text-3xl">Public Donation Tracker</h1>
        <p className="mt-1 text-sm text-slate-600">
          Enter any Donation ID to inspect verified lifecycle stages while protecting individual beneficiary privacy.
        </p>
      </div>

      <Card className="p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            lookup(code);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Enter Donation ID (e.g. SL-DON-2026-...)"
              className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2.5 text-sm font-mono focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <Button type="submit" disabled={loading}>
            {loading ? "Verifying..." : "Track Donation"}
          </Button>
        </form>
        {recentCodes.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Recent live donations:</span>
            {recentCodes.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setCode(sample);
                  lookup(sample);
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono hover:border-emerald-400 hover:text-emerald-700"
              >
                {sample}
              </button>
            ))}
          </div>
        )}
      </Card>

      {error && (
        <EmptyState icon={Search} title="Tracking ID Not Found" description={error} />
      )}

      {result && (
        <>
          <Card className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <p className="font-mono text-xs font-semibold text-emerald-700">{result.donation_code}</p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">{result.campaign_title}</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Donor: <strong>{result.donor_display_name}</strong> · Source:{" "}
                  <span className="font-mono">{result.source_type}</span>
                </p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold text-navy-900">
                  {result.source_type === "PHYSICAL_ITEM"
                    ? `${result.amount} ${result.currency}`
                    : formatINR(result.amount)}
                </p>
                <div className="mt-1 flex items-center justify-end gap-2">
                  <StatusBadge status={result.status} />
                </div>
              </div>
            </div>

            <div className="mt-6 space-y-5">
              {result.timeline.map((step) => (
                <div key={step.step} className="flex items-start gap-4">
                  <div
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                      step.completed
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-slate-300 bg-white text-slate-400"
                    }`}
                  >
                    {step.completed ? <CheckCircle2 className="h-4 w-4" /> : <Clock className="h-3.5 w-3.5" />}
                  </div>
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        {step.step}. {step.title}
                      </h3>
                      <span className="text-[11px] text-slate-500">
                        {step.timestamp ? formatDateTime(step.timestamp) : "Pending"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{step.detail}</p>
                  </div>
                </div>
              ))}
            </div>

            {result.status === "VERIFIED" && (
              <div className="mt-6 border-t border-slate-100 pt-4 flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Beneficiary personal names are masked with cohort IDs for privacy protection.
                </span>
                <a
                  href={`${API_BASE}/public/donations/${result.donation_code}/receipt.pdf`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Button variant="outline" size="sm">
                    <Download className="h-3.5 w-3.5" />
                    Download Demo Receipt PDF
                  </Button>
                </a>
              </div>
            )}
          </Card>

          <Card className="p-6">
            <h3 className="text-base font-bold text-slate-900">
              Verified Field Distributions (Privacy-Masked Cohorts)
            </h3>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 uppercase">
                  <tr>
                    <th className="py-2 pr-4">Distribution ID</th>
                    <th className="py-2 pr-4">Cohort ID</th>
                    <th className="py-2 pr-4">District</th>
                    <th className="py-2 pr-4">Resource</th>
                    <th className="py-2">Dispatched</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.verified_distributions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-5 text-center text-slate-500">
                        No FEFO resource dispatches linked to this campaign yet.
                      </td>
                    </tr>
                  ) : (
                    result.verified_distributions.map((d) => (
                      <tr key={d.distribution_code}>
                        <td className="py-2.5 pr-4 font-mono">{d.distribution_code}</td>
                        <td className="py-2.5 pr-4 font-semibold text-emerald-700">{d.beneficiary_cohort_id}</td>
                        <td className="py-2.5 pr-4">{d.district}</td>
                        <td className="py-2.5 pr-4">
                          {d.allocated_quantity} {d.unit} · {d.item_name}
                        </td>
                        <td className="py-2.5 text-slate-500">{formatDateTime(d.distributed_at)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
