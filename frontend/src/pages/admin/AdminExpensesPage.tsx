import { useEffect, useState } from "react";
import { Plus, Receipt } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDate, formatINR } from "@/lib/format";
import { Button, Card, Modal, useToast } from "@/components/ui/Primitives";

interface ExpenseRow {
  id: number;
  expense_code: string;
  campaign_title: string;
  category: string;
  amount: number;
  vendor_name: string;
  description: string;
  document_ref: string;
  transaction_date: string;
  is_simulated: boolean;
}

export default function AdminExpensesPage() {
  const { toast } = useToast();
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [campaigns, setCampaigns] = useState<{ id: number; title: string }[]>([]);
  const [open, setOpen] = useState(false);

  const [campaignId, setCampaignId] = useState("");
  const [category, setCategory] = useState("Medical Supplies");
  const [amount, setAmount] = useState("");
  const [vendorName, setVendorName] = useState("");
  const [documentRef, setDocumentRef] = useState("");
  const [description, setDescription] = useState("");

  const load = () => {
    apiFetch<{ items: ExpenseRow[] }>("/admin/expenses").then((r) => setExpenses(r.items));
    apiFetch<{ items: { id: number; title: string }[] }>("/admin/campaigns").then((r) => {
      setCampaigns(r.items);
      if (!campaignId && r.items.length > 0) setCampaignId(String(r.items[0].id));
    });
  };

  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ expense_code: string; ledger_code: string }>("/admin/expenses", {
        method: "POST",
        body: JSON.stringify({
          campaign_id: Number(campaignId),
          category,
          amount: Number(amount),
          vendor_name: vendorName,
          document_ref: documentRef,
          description,
        }),
      });
      toast({
        title: "Expense Recorded & Hashed",
        description: `${res.expense_code} appended to ledger (${res.ledger_code}).`,
        variant: "success",
      });
      setOpen(false);
      setAmount("");
      setVendorName("");
      setDocumentRef("");
      setDescription("");
      load();
    } catch (err: any) {
      toast({ title: "Failed to record expense", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Expense Management</h1>
          <p className="text-xs text-slate-500">Every recorded expense automatically writes an immutable SHA-256 audit entry.</p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Record Expense
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Expense ID</th>
                <th className="px-4 py-3">Campaign</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Vendor & Doc</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expenses.map((ex) => (
                <tr key={ex.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono font-medium">{ex.expense_code}</td>
                  <td className="px-4 py-3 max-w-[200px] truncate font-medium text-slate-900">{ex.campaign_title}</td>
                  <td className="px-4 py-3">{ex.category}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{ex.vendor_name}</p>
                    <p className="text-[11px] text-slate-500">{ex.document_ref || "No attachment ref"}</p>
                  </td>
                  <td className="px-4 py-3 font-bold text-slate-900">{formatINR(ex.amount)}</td>
                  <td className="px-4 py-3 text-slate-500">{formatDate(ex.transaction_date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Record Campaign Expense">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Campaign</label>
            <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
              {campaigns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <option>Medical Supplies</option>
                <option>Food & Rations</option>
                <option>Equipment & Filtration</option>
                <option>Educational Hardware</option>
                <option>Field Transport</option>
                <option>Distribution Ops</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Amount (INR)</label>
              <input type="number" min={1} required value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Vendor Name</label>
              <input required value={vendorName} onChange={(e) => setVendorName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Invoice / Voucher Ref</label>
              <input value={documentRef} onChange={(e) => setDocumentRef(e.target.value)} placeholder="INV-2026-099.pdf" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Description</label>
            <textarea rows={2} required minLength={5} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit"><Receipt className="h-4 w-4" /> Record & Append Ledger</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
