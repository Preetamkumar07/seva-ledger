import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, MapPin, Target, Users } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDate, formatINR } from "@/lib/format";
import { Button, Card, EmptyState, Skeleton, StatusBadge } from "@/components/ui/Primitives";

interface CampaignSummary {
  id: number;
  slug: string;
  title: string;
  category: string;
  description: string;
  image_url: string;
  location: string;
  target_amount: number;
  raised_amount: number;
  progress_percent: number;
  beneficiaries_target: number;
  beneficiaries_reached: number;
  status: string;
}

export function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");

  useEffect(() => {
    setLoading(true);
    const q = statusFilter === "ALL" ? "" : `?status_filter=${statusFilter}`;
    apiFetch<{ items: CampaignSummary[] }>(`/public/campaigns${q}`)
      .then((res) => setCampaigns(res.items))
      .finally(() => setLoading(false));
  }, [statusFilter]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900 sm:text-3xl">NGO Campaigns</h1>
          <p className="mt-1 text-sm text-slate-600">
            Select a verified initiative to inspect field utilization or contribute via sandbox checkout.
          </p>
        </div>
        <div className="flex gap-2">
          {["ALL", "ACTIVE", "COMPLETED"].map((st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? "primary" : "outline"}
              onClick={() => setStatusFilter(st)}
            >
              {st}
            </Button>
          ))}
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {loading ? (
          [1, 2, 3].map((i) => <Skeleton key={i} className="h-96" />)
        ) : campaigns.length === 0 ? (
          <div className="col-span-full">
            <EmptyState
              icon={Target}
              title="No campaigns match this filter"
              description="Try switching the status filter above."
            />
          </div>
        ) : (
          campaigns.map((c) => (
            <Card key={c.id} className="overflow-hidden flex flex-col">
              <img
                src={c.image_url}
                alt={c.title}
                loading="lazy"
                className="h-44 w-full object-cover bg-slate-200"
              />
              <div className="p-5 flex-1 flex flex-col">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-emerald-700">{c.category}</span>
                  <StatusBadge status={c.status} />
                </div>
                <h2 className="mt-2 text-lg font-bold text-slate-900">{c.title}</h2>
                <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                  <MapPin className="h-3.5 w-3.5" /> {c.location}
                </p>
                <p className="mt-2.5 text-xs text-slate-600 line-clamp-3 flex-1">{c.description}</p>

                <div className="mt-4">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-slate-900 font-semibold">{formatINR(c.raised_amount)}</span>
                    <span className="text-slate-500">Target {formatINR(c.target_amount)}</span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full bg-emerald-600" style={{ width: `${c.progress_percent}%` }} />
                  </div>
                  <div className="mt-2 flex justify-between text-[11px] text-slate-500">
                    <span>{c.progress_percent}% raised</span>
                    <span>
                      {c.beneficiaries_reached} / {c.beneficiaries_target} beneficiaries
                    </span>
                  </div>
                </div>

                <div className="mt-5 flex gap-2">
                  <Link to={`/donate?campaign=${c.id}`} className="flex-1">
                    <Button className="w-full" size="sm">
                      Donate Now
                    </Button>
                  </Link>
                  <Link to={`/campaigns/${c.id}`}>
                    <Button variant="outline" size="sm">
                      View Details
                    </Button>
                  </Link>
                </div>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}

interface CampaignDetail extends CampaignSummary {
  total_expenses: number;
  recent_expenses: {
    expense_code: string;
    category: string;
    amount: number;
    vendor_name: string;
    description: string;
    transaction_date: string;
    is_simulated: boolean;
  }[];
}

export function CampaignDetailPage() {
  const { id } = useParams();
  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<CampaignDetail>(`/public/campaigns/${id}`)
      .then(setCampaign)
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 space-y-4">
        <Skeleton className="h-64" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          icon={Target}
          title="Campaign not found"
          description="The requested campaign ID could not be located."
          action={<Link to="/campaigns"><Button>Back to Campaigns</Button></Link>}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      <Link to="/campaigns" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> Back to Campaigns
      </Link>

      <Card className="overflow-hidden">
        <img src={campaign.image_url} alt={campaign.title} className="h-64 w-full object-cover" />
        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              {campaign.category}
            </span>
            <StatusBadge status={campaign.status} />
          </div>
          <h1 className="mt-2 text-2xl font-bold text-navy-900 sm:text-3xl">{campaign.title}</h1>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-500">
            <MapPin className="h-4 w-4" /> {campaign.location}
          </p>
          <p className="mt-4 text-sm text-slate-700 leading-relaxed">{campaign.description}</p>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Verified Funds Raised</p>
              <p className="mt-1 text-xl font-bold text-emerald-700">{formatINR(campaign.raised_amount)}</p>
              <p className="text-xs text-slate-500">of {formatINR(campaign.target_amount)} goal</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Recorded Expenses</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{formatINR(campaign.total_expenses)}</p>
              <p className="text-xs text-slate-500">Ledger-backed spend</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs text-slate-500 flex items-center gap-1">
                <Users className="h-3.5 w-3.5" /> Beneficiaries
              </p>
              <p className="mt-1 text-xl font-bold text-slate-900">
                {campaign.beneficiaries_reached} / {campaign.beneficiaries_target}
              </p>
              <p className="text-xs text-slate-500">Individuals / cohorts reached</p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link to={`/donate?campaign=${campaign.id}`}>
              <Button size="lg">Contribute to This Campaign</Button>
            </Link>
            <Link to="/transparency">
              <Button variant="outline" size="lg">View Full Transparency Ledger</Button>
            </Link>
          </div>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="text-base font-bold text-slate-900">Recent Campaign Expenses</h2>
        <p className="text-xs text-slate-500">Disbursements recorded against this campaign on the audit ledger.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5 pr-4">Expense ID</th>
                <th className="py-2.5 pr-4">Category</th>
                <th className="py-2.5 pr-4">Vendor</th>
                <th className="py-2.5 pr-4">Amount</th>
                <th className="py-2.5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {campaign.recent_expenses.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-xs text-slate-500">
                    No expenses recorded for this campaign yet.
                  </td>
                </tr>
              ) : (
                campaign.recent_expenses.map((ex) => (
                  <tr key={ex.expense_code}>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-700">{ex.expense_code}</td>
                    <td className="py-3 pr-4 text-xs font-medium text-slate-900">{ex.category}</td>
                    <td className="py-3 pr-4 text-xs text-slate-600">{ex.vendor_name}</td>
                    <td className="py-3 pr-4 text-xs font-semibold text-slate-900">{formatINR(ex.amount)}</td>
                    <td className="py-3 text-xs text-slate-500">{formatDate(ex.transaction_date)}</td>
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
