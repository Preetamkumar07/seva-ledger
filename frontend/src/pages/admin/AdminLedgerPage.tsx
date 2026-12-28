import { useEffect, useState } from "react";
import { AlertOctagon, CheckCircle2, Info, ShieldCheck, Zap } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDateTime, formatINRPrecise } from "@/lib/format";
import { Button, Card, StatusBadge, useToast } from "@/components/ui/Primitives";

interface VerificationResult {
  status: string;
  is_valid: boolean;
  total_transactions: number;
  verified_transactions: number;
  anomaly_count: number;
  anomalies: { sequence_no: number; ledger_code: string; issue: string; detail: string }[];
  disclaimer: string;
}

interface LedgerEntry {
  id: number;
  ledger_code: string;
  sequence_no: number;
  transaction_id: string;
  transaction_type: string;
  amount: number;
  description: string;
  previous_hash: string;
  current_hash: string;
  created_at: string;
}

export default function AdminLedgerPage() {
  const { toast } = useToast();
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [verification, setVerification] = useState<VerificationResult | null>(null);
  const [tamperDemo, setTamperDemo] = useState<{
    action_summary: string;
    verification: VerificationResult;
  } | null>(null);
  const [tamperMode, setTamperMode] = useState("MODIFY_AMOUNT");
  const [targetSeq, setTargetSeq] = useState("1");
  const [verifying, setVerifying] = useState(false);

  const load = () => {
    apiFetch<{ verification: VerificationResult; entries: LedgerEntry[] }>("/ledger").then((res) => {
      setVerification(res.verification);
      setEntries(res.entries);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const handleVerifyReal = async () => {
    setVerifying(true);
    try {
      const res = await apiFetch<VerificationResult>("/ledger/verify", { method: "POST" });
      setVerification(res);
      setTamperDemo(null);
      toast({
        title: res.status,
        description: `${res.verified_transactions}/${res.total_transactions} entries cryptographically verified.`,
        variant: res.is_valid ? "success" : "error",
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleTamperDemo = async () => {
    const res = await apiFetch<{
      action_summary: string;
      verification: VerificationResult;
    }>("/ledger/tamper-demo", {
      method: "POST",
      body: JSON.stringify({
        target_sequence_no: Number(targetSeq) || 1,
        tamper_mode: tamperMode,
      }),
    });
    setTamperDemo(res);
    toast({
      title: res.verification.status,
      description: "Tampering simulated safely on disposable copy only. Real DB ledger remains intact.",
      variant: "error",
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">SHA-256 Cryptographic Audit Ledger</h1>
          <p className="text-xs text-slate-500">
            Append-only transaction chain using <code>SHA256(previous_hash + canonical_json)</code> from GENESIS.
          </p>
        </div>
        <Button size="lg" onClick={handleVerifyReal} disabled={verifying}>
          <ShieldCheck className="h-5 w-5" />
          VERIFY LEDGER INTEGRITY
        </Button>
      </div>

      {/* Verification Banner */}
      {verification && (
        <Card
          className={`p-5 border-2 ${
            verification.is_valid
              ? "border-emerald-500 bg-emerald-50/70"
              : "border-rose-500 bg-rose-50/70"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {verification.is_valid ? (
                <CheckCircle2 className="h-8 w-8 text-emerald-600" />
              ) : (
                <AlertOctagon className="h-8 w-8 text-rose-600" />
              )}
              <div>
                <h2 className="text-lg font-bold tracking-tight text-slate-900">{verification.status}</h2>
                <p className="text-xs text-slate-700">
                  {verification.verified_transactions} of {verification.total_transactions} chained entries verified ·{" "}
                  {verification.anomaly_count} anomalies
                </p>
              </div>
            </div>
            <span className="text-[11px] font-medium text-slate-600 max-w-md flex items-start gap-1.5">
              <Info className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
              {verification.disclaimer}
            </span>
          </div>
        </Card>
      )}

      {/* Controlled Tampering Demonstration (Disposable Copy Only) */}
      <Card className="p-5 border-amber-200 bg-amber-50/40">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-navy-900 flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-600" />
              Controlled Tampering Demonstration (Disposable Copy Only)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Simulates an attacker altering or deleting a historical record in an isolated memory copy—never corrupting the real database ledger.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={1}
              max={Math.max(1, entries.length)}
              value={targetSeq}
              onChange={(e) => setTargetSeq(e.target.value)}
              className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              title="Sequence #"
            />
            <select
              value={tamperMode}
              onChange={(e) => setTamperMode(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="MODIFY_AMOUNT">Modify Amount (+₹50,000)</option>
              <option value="DELETE_ENTRY">Delete Historical Entry</option>
              <option value="BREAK_HASH">Corrupt Previous Hash Link</option>
            </select>
            <Button variant="danger" size="sm" onClick={handleTamperDemo}>
              Simulate Tampering
            </Button>
          </div>
        </div>

        {tamperDemo && (
          <div className="mt-4 rounded-xl border border-rose-300 bg-white p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-rose-700">{tamperDemo.verification.status}</span>
              <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                Real DB Ledger Untouched
              </span>
            </div>
            <p className="text-xs text-slate-700">{tamperDemo.action_summary}</p>
            <div className="space-y-1 pt-1">
              {tamperDemo.verification.anomalies.map((a, i) => (
                <div key={i} className="rounded bg-rose-50 px-3 py-1.5 text-xs text-rose-900 font-mono">
                  [{a.issue}] Seq #{a.sequence_no} ({a.ledger_code}): {a.detail}
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Ledger Entries Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Seq / Ledger ID</th>
                <th className="px-4 py-3">Tx ID & Type</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Previous Hash</th>
                <th className="px-4 py-3">Current Hash (SHA-256)</th>
                <th className="px-4 py-3">Timestamp (UTC)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <span className="font-bold text-slate-900">#{e.sequence_no}</span>
                    <p className="font-mono text-[11px] text-emerald-700">{e.ledger_code}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-mono font-semibold text-slate-900">{e.transaction_id}</p>
                    <StatusBadge status={e.transaction_type} />
                    <p className="mt-1 text-[11px] text-slate-500 max-w-xs truncate">{e.description}</p>
                  </td>
                  <td className="px-4 py-3 font-semibold">{formatINRPrecise(e.amount)}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                    {e.previous_hash === "0".repeat(64) ? "GENESIS (0000...)" : `${e.previous_hash.slice(0, 14)}...`}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-navy-900 font-medium">
                    {e.current_hash.slice(0, 18)}...
                  </td>
                  <td className="px-4 py-3 text-slate-500">{formatDateTime(e.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
