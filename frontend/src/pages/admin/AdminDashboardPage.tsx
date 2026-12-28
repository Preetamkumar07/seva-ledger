import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Bot,
  Boxes,
  CheckCircle2,
  ClipboardList,
  IndianRupee,
  Send,
  Target,
  Users,
  Wallet,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDate, formatINR } from "@/lib/format";
import { Button, Card, Skeleton, StatCard, StatusBadge } from "@/components/ui/Primitives";
import {
  CampaignPerformanceBar,
  ExpenseCategoryPie,
  MonthlyTrendsChart,
} from "@/components/charts/Charts";
import { AdminDeliveryProofRow, DeliveryProofPanel } from "@/components/admin/DeliveryProofPanel";

interface DashboardData {
  kpis: {
    total_donations: number;
    total_expenses: number;
    available_balance: number;
    active_campaigns: number;
    registered_donors: number;
    total_volunteers: number;
    total_beneficiaries: number;
    available_inventory_units: number;
    pending_requests: number;
    pending_item_donations?: number;
    expiring_batches_count: number;
  };
  monthly_donations: { month: string; donations: number; expenses: number }[];
  expense_distribution: { category: string; amount: number }[];
  campaign_performance: { name: string; target: number; raised: number }[];
  recent_transactions: {
    donation_code: string;
    donor_name: string;
    campaign_title: string;
    amount: number;
    status: string;
    source_type: string;
    created_at: string;
  }[];
  recent_item_donations?: {
    id: number;
    donation_code: string;
    donor_name: string;
    category: string;
    item_name: string;
    quantity: number;
    unit: string;
    accepted_quantity: number | null;
    condition: string;
    donation_method: string;
    status: string;
    created_at: string;
  }[];
  inventory_alerts: {
    batch_code: string;
    item_name: string;
    quantity_available: number;
    unit: string;
    expiry_date: string | null;
    is_expired: boolean;
  }[];
  delivery_proofs?: AdminDeliveryProofRow[];
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  // AI Assistant state
  const [question, setQuestion] = useState("How much did we receive this month?");
  const [aiReply, setAiReply] = useState<{ answer: string; mode: string } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const loadDashboard = () => {
    apiFetch<DashboardData>("/admin/dashboard")
      .then(setData)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const askAi = async (qText: string) => {
    if (!qText.trim()) return;
    setAiLoading(true);
    try {
      const res = await apiFetch<{ answer: string; mode: string }>("/admin/ai/ask", {
        method: "POST",
        body: JSON.stringify({ question: qText }),
      });
      setAiReply(res);
    } finally {
      setAiLoading(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-80" />
      </div>
    );
  }

  const k = data.kpis;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Executive Command Center</h1>
          <p className="text-xs text-slate-500">
            Live database metrics across donations, expenses, FEFO stock, beneficiaries, and volunteers.
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/admin/ledger">
            <Button variant="outline" size="sm">
              Verify SHA-256 Ledger
            </Button>
          </Link>
          <Link to="/admin/reports">
            <Button size="sm">Download PDF Reports</Button>
          </Link>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Verified Donations" value={formatINR(k.total_donations)} subtext={`${k.registered_donors} registered donors`} icon={IndianRupee} accent="emerald" />
        <StatCard label="Total Recorded Expenses" value={formatINR(k.total_expenses)} subtext={`Balance: ${formatINR(k.available_balance)}`} icon={Wallet} accent="navy" />
        <StatCard label="Active Campaigns" value={k.active_campaigns} subtext={`${k.total_beneficiaries} beneficiary cohorts`} icon={Target} accent="emerald" />
        <StatCard label="Pending Actions" value={k.pending_requests} subtext={`${k.expiring_batches_count} batches expiring <30d`} icon={ClipboardList} accent="amber" />
      </div>

      {/* Secondary KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Available Balance" value={formatINR(k.available_balance)} icon={CheckCircle2} accent="emerald" />
        <StatCard label="Total Volunteers" value={k.total_volunteers} icon={Users} accent="navy" />
        <StatCard label="Available Stock Units" value={k.available_inventory_units.toLocaleString("en-IN")} icon={Boxes} accent="emerald" />
        <StatCard label="Expiring Stock Batches" value={k.expiring_batches_count} icon={AlertTriangle} accent="rose" />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-7">
          <h2 className="text-sm font-bold text-slate-900">Monthly Donations vs Expenses</h2>
          <div className="mt-3">
            <MonthlyTrendsChart data={data.monthly_donations} />
          </div>
        </Card>
        <Card className="p-5 lg:col-span-5">
          <h2 className="text-sm font-bold text-slate-900">Expense Distribution by Category</h2>
          <div className="mt-3">
            <ExpenseCategoryPie data={data.expense_distribution} />
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-7">
          <h2 className="text-sm font-bold text-slate-900">Campaign Performance (Raised vs Target)</h2>
          <div className="mt-3">
            <CampaignPerformanceBar data={data.campaign_performance} />
          </div>
        </Card>

        {/* AI NGO Assistant */}
        <Card className="p-5 lg:col-span-5 flex flex-col">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="rounded-lg bg-emerald-50 p-1.5 text-emerald-600">
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">AI NGO Analytics Assistant</h2>
                <p className="text-[11px] text-slate-500">Data-grounded SQL queries (zero hallucinated stats)</p>
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {[
              "How much did we receive this month?",
              "Which items expire soon?",
              "Which campaign needs additional funding?",
              "How many volunteers are available?",
              "Summarize monthly activities",
            ].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setQuestion(preset);
                  askAi(preset);
                }}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700 hover:border-emerald-400 hover:text-emerald-700"
              >
                {preset}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              askAi(question);
            }}
            className="mt-3 flex gap-2"
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about donations, inventory expiry, volunteers..."
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <Button type="submit" size="sm" disabled={aiLoading}>
              <Send className="h-3.5 w-3.5" />
            </Button>
          </form>

          <div className="mt-3 flex-1 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 whitespace-pre-line min-h-[120px]">
            {aiLoading ? (
              "Querying live database metrics..."
            ) : aiReply ? (
              <>
                <span className="inline-block mb-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                  Mode: {aiReply.mode}
                </span>
                <div>{aiReply.answer}</div>
              </>
            ) : (
              "Select a prompt or ask an operational question to query verified PostgreSQL/ORM telemetry."
            )}
          </div>
        </Card>
      </div>

      {/* Bottom Tables */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-7">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900">Recent Verified Transactions</h2>
            <Link to="/admin/donations" className="text-xs font-medium text-emerald-700 hover:underline">
              Manage all →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 uppercase">
                <tr>
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 pr-3">Donor</th>
                  <th className="py-2 pr-3">Campaign</th>
                  <th className="py-2 pr-3">Amount</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recent_transactions.map((tx) => (
                  <tr key={tx.donation_code}>
                    <td className="py-2.5 pr-3 font-mono">{tx.donation_code}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{tx.donor_name}</td>
                    <td className="py-2.5 pr-3 text-slate-600 truncate max-w-[170px]">{tx.campaign_title}</td>
                    <td className="py-2.5 pr-3 font-semibold">{formatINR(tx.amount)}</td>
                    <td className="py-2.5"><StatusBadge status={tx.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900">Inventory Expiry Alerts</h2>
            <Link to="/inventory/alerts" className="text-xs font-medium text-emerald-700 hover:underline">
              Open Inventory →
            </Link>
          </div>
          <div className="space-y-2.5">
            {data.inventory_alerts.map((al) => (
              <div
                key={al.batch_code}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">{al.item_name}</p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {al.batch_code} · {al.quantity_available} {al.unit}
                  </p>
                </div>
                <div className="text-right">
                  <StatusBadge status={al.is_expired ? "EXPIRED" : "EXPIRING_SOON"} />
                  <p className="mt-1 text-[11px] text-slate-500">{formatDate(al.expiry_date)}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Submitted Item Donations Overview */}
      <Card className="p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Submitted Physical Item Donations</h2>
            <p className="text-[11px] text-slate-500">
              Approve, mark collected, confirm accepted quantities, and add directly to inventory.
            </p>
          </div>
          <Link to="/admin/donations?tab=items" className="text-xs font-medium text-emerald-700 hover:underline">
            Review & Stock Items →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">Donor</th>
                <th className="py-2 pr-3">Item & Category</th>
                <th className="py-2 pr-3">Quantity</th>
                <th className="py-2 pr-3">Method</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!data.recent_item_donations || data.recent_item_donations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-5 text-center text-slate-500">
                    No physical item donations submitted yet.
                  </td>
                </tr>
              ) : (
                data.recent_item_donations.map((it) => (
                  <tr key={it.donation_code}>
                    <td className="py-2.5 pr-3 font-mono">{it.donation_code}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{it.donor_name}</td>
                    <td className="py-2.5 pr-3">
                      <span className="font-semibold text-slate-900">{it.item_name}</span>{" "}
                      <span className="text-slate-500">({it.category})</span>
                    </td>
                    <td className="py-2.5 pr-3 font-semibold text-emerald-700">
                      {it.accepted_quantity ?? it.quantity} {it.unit}
                    </td>
                    <td className="py-2.5 pr-3">{it.donation_method === "PICKUP" ? "Pickup" : "Drop off"}</td>
                    <td className="py-2.5"><StatusBadge status={it.status} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Delivery Proofs & Admin Verification */}
      <DeliveryProofPanel
        proofs={data.delivery_proofs || []}
        onUpdated={loadDashboard}
      />
    </div>
  );
}
