import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertOctagon, AlertTriangle, ArrowRight, Boxes, Clock, PackageCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Button, Card, Skeleton, StatCard } from "@/components/ui/Primitives";

interface InventoryDashboardData {
  kpis: {
    total_items: number;
    total_available_quantity: number;
    expiring_soon_batches: number;
    expired_batches: number;
    low_stock_items: number;
    total_distributions: number;
  };
  low_stock_list: { id: number; name: string; available: number; threshold: number; unit: string }[];
  recent_distributions: {
    distribution_code: string;
    item_name: string;
    unit: string;
    allocated_quantity: number;
    beneficiary_code: string;
    location: string;
    distributed_at: string;
  }[];
}

export default function InventoryDashboardPage() {
  const [data, setData] = useState<InventoryDashboardData | null>(null);

  useEffect(() => {
    apiFetch<InventoryDashboardData>("/inventory/dashboard").then(setData);
  }, []);

  if (!data) return <Skeleton className="h-96" />;

  const k = data.kpis;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Inventory Command Dashboard</h1>
          <p className="text-xs text-slate-500">FEFO-managed relief stock, batch expiry alerts, QR tracking, and distributions.</p>
        </div>
        <div className="flex gap-2">
          <Link to="/inventory/fefo">
            <Button size="sm">
              Run FEFO Allocation <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
          <Link to="/inventory/add">
            <Button variant="outline" size="sm">Intake Stock Batch</Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Catalog Items" value={k.total_items} icon={Boxes} accent="navy" />
        <StatCard label="Available Usable Units" value={k.total_available_quantity} icon={PackageCheck} accent="emerald" />
        <StatCard label="Expiring Soon (<30d)" value={k.expiring_soon_batches} icon={Clock} accent="amber" />
        <StatCard label="Expired Batches Excluded" value={k.expired_batches} icon={AlertOctagon} accent="rose" />
        <StatCard label="Low Stock Items" value={k.low_stock_items} icon={AlertTriangle} accent="amber" />
        <StatCard label="FEFO Distributions" value={k.total_distributions} icon={PackageCheck} accent="emerald" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-5">
          <h2 className="text-sm font-bold text-slate-900">Low Stock Watchlist</h2>
          <div className="mt-3 space-y-2.5">
            {data.low_stock_list.length === 0 ? (
              <p className="text-xs text-slate-500">All catalog items are above reorder thresholds.</p>
            ) : (
              data.low_stock_list.map((it) => (
                <div key={it.id} className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 flex justify-between text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{it.name}</p>
                    <p className="text-slate-600">Threshold: {it.threshold} {it.unit}</p>
                  </div>
                  <span className="font-bold text-rose-700">{it.available} {it.unit}</span>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="p-5 lg:col-span-7">
          <h2 className="text-sm font-bold text-slate-900">Recent FEFO Distributions</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 uppercase">
                <tr>
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 pr-3">Item</th>
                  <th className="py-2 pr-3">Qty</th>
                  <th className="py-2 pr-3">Cohort</th>
                  <th className="py-2">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recent_distributions.map((d) => (
                  <tr key={d.distribution_code}>
                    <td className="py-2.5 pr-3 font-mono">{d.distribution_code}</td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">{d.item_name}</td>
                    <td className="py-2.5 pr-3 font-bold text-emerald-700">{d.allocated_quantity} {d.unit}</td>
                    <td className="py-2.5 pr-3 font-mono">{d.beneficiary_code}</td>
                    <td className="py-2.5 text-slate-500">{formatDateTime(d.distributed_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
