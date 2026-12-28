import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatINR } from "@/lib/format";

const CHART_COLORS = ["#059669", "#0f172a", "#0284c7", "#d97706", "#7c3aed", "#e11d48"];

export function MonthlyTrendsChart({
  data,
}: {
  data: { month: string; donations: number; expenses: number }[];
}) {
  if (!data || data.length === 0) {
    return (
      <div className="h-72 w-full flex items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
        No monthly financial trends recorded yet.
      </div>
    );
  }
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 16, left: 4, bottom: 0 }}>
          <defs>
            <linearGradient id="donGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#059669" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#059669" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#0f172a" stopOpacity={0.18} />
              <stop offset="95%" stopColor="#0f172a" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#64748b" }} />
          <YAxis tick={{ fontSize: 11, fill: "#64748b" }} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
          <Tooltip formatter={(val: number) => formatINR(val)} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Area
            type="monotone"
            dataKey="donations"
            name="Verified Donations"
            stroke="#059669"
            strokeWidth={2}
            fill="url(#donGrad)"
          />
          <Area
            type="monotone"
            dataKey="expenses"
            name="Recorded Expenses"
            stroke="#0f172a"
            strokeWidth={2}
            fill="url(#expGrad)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ExpenseCategoryPie({
  data,
}: {
  data: { category: string; amount: number }[];
}) {
  if (!data || data.length === 0) {
    return (
      <div className="h-72 w-full flex items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
        No categorized expenses recorded yet.
      </div>
    );
  }
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="amount"
            nameKey="category"
            cx="50%"
            cy="50%"
            innerRadius={56}
            outerRadius={90}
            paddingAngle={3}
          >
            {data.map((_, idx) => (
              <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip formatter={(val: number) => formatINR(val)} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CampaignPerformanceBar({
  data,
}: {
  data: { name: string; raised: number; target: number }[];
}) {
  if (!data || data.length === 0) {
    return (
      <div className="h-72 w-full flex items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
        No campaigns available for comparison.
      </div>
    );
  }
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 16, left: 4, bottom: 28 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="name" height={50} tick={{ fontSize: 10, fill: "#64748b" }} interval={0} angle={-10} textAnchor="end" />
          <YAxis tick={{ fontSize: 11, fill: "#64748b" }} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
          <Tooltip formatter={(val: number) => formatINR(val)} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="raised" name="Raised" fill="#059669" radius={[6, 6, 0, 0]} />
          <Bar dataKey="target" name="Target" fill="#cbd5e1" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
