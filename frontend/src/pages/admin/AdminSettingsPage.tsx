import { useState } from "react";
import { RefreshCw, Server } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Button, Card, useToast } from "@/components/ui/Primitives";

export default function AdminSettingsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [resetting, setResetting] = useState(false);

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      const res = await apiFetch<{ message: string }>("/admin/settings/reset-demo", { method: "POST" });
      toast({ title: "Demo Database Loaded", description: res.message, variant: "success" });
    } catch (err: any) {
      toast({ title: "Reset Restricted", description: err.message, variant: "error" });
    } finally {
      setResetting(false);
    }
  };

  const handleCleanSlate = async () => {
    setResetting(true);
    try {
      const res = await apiFetch<{ message: string }>("/admin/settings/clean-slate", { method: "POST" });
      toast({ title: "Clean Slate Restored", description: res.message, variant: "success" });
    } catch (err: any) {
      toast({ title: "Reset Restricted", description: err.message, variant: "error" });
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">System Settings & Demo Controls</h1>
        <p className="text-xs text-slate-500">Environment diagnostics and demonstration dataset controls.</p>
      </div>

      <Card className="p-6 space-y-3">
        <div className="flex items-center gap-2 text-navy-900">
          <Server className="h-5 w-5 text-emerald-600" />
          <h2 className="text-base font-bold">Architecture & Security Posture</h2>
        </div>
        <ul className="space-y-1.5 text-xs text-slate-600 list-disc pl-5">
          <li>Relational Schema: 20 normalized tables managed via SQLAlchemy 2.0 & Alembic.</li>
          <li>Audit Integrity: Append-only SHA-256 hash chain starting from GENESIS hash.</li>
          <li>Inventory Allocation: C99 FEFO shared library via ctypes with verified Python fallback.</li>
          <li>Receipts & Payments: Educational sandbox gateway & watermarked demonstration PDFs only.</li>
        </ul>
      </Card>

      <Card className="p-6 flex flex-wrap items-center justify-between gap-4 border-slate-200">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Clear to Clean Slate (Zero Demo Data)</h2>
          <p className="text-xs text-slate-600">
            Removes all transactions, campaigns, expenses, and inventory so all counters start at 0. Requires NGO_ADMIN.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={handleCleanSlate}
          disabled={resetting || user?.role !== "NGO_ADMIN"}
        >
          <RefreshCw className="h-4 w-4" />
          {resetting ? "Working..." : "Clear All Data"}
        </Button>
      </Card>

      <Card className="p-6 flex flex-wrap items-center justify-between gap-4 border-rose-200 bg-rose-50/40">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Load Sample Demonstration Dataset</h2>
          <p className="text-xs text-slate-600">
            Optional: populates sample campaigns, donations, expenses, and inventory batches for presentation walkthroughs. Requires NGO_ADMIN.
          </p>
        </div>
        <Button
          variant="danger"
          onClick={handleResetDemo}
          disabled={resetting || user?.role !== "NGO_ADMIN"}
        >
          <RefreshCw className="h-4 w-4" />
          {resetting ? "Resetting..." : "Load Sample Data"}
        </Button>
      </Card>
    </div>
  );
}
