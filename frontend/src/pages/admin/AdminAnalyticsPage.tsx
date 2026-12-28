import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Card, Skeleton } from "@/components/ui/Primitives";
import {
  CampaignPerformanceBar,
  ExpenseCategoryPie,
  MonthlyTrendsChart,
} from "@/components/charts/Charts";

export default function AdminAnalyticsPage() {
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    apiFetch("/admin/dashboard").then(setData);
  }, []);

  if (!data) return <Skeleton className="h-96" />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Financial & Operational Analytics</h1>
        <p className="text-xs text-slate-500">Live Recharts visualizations aggregated directly from database tables.</p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Monthly Inflows vs Disbursements</h2>
          <MonthlyTrendsChart data={data.monthly_donations} />
        </Card>
        <Card className="p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Expense Allocation Breakdown</h2>
          <ExpenseCategoryPie data={data.expense_distribution} />
        </Card>
      </div>
      <Card className="p-5">
        <h2 className="text-sm font-bold text-slate-900 mb-3">Campaign Goal Attainment</h2>
        <CampaignPerformanceBar data={data.campaign_performance} />
      </Card>
    </div>
  );
}
