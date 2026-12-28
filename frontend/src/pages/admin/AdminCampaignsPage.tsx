import { useEffect, useState } from "react";
import { Archive, Edit3, Plus, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { Button, Card, Modal, StatusBadge, useToast } from "@/components/ui/Primitives";

interface AdminCampaign {
  id: number;
  title: string;
  category: string;
  description: string;
  image_url: string;
  location: string;
  target_amount: number;
  raised_amount: number;
  beneficiaries_target: number;
  beneficiaries_reached: number;
  status: string;
}

export default function AdminCampaignsPage() {
  const { toast } = useToast();
  const [campaigns, setCampaigns] = useState<AdminCampaign[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminCampaign | null>(null);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Education");
  const [location, setLocation] = useState("");
  const [targetAmount, setTargetAmount] = useState("250000");
  const [beneficiariesTarget, setBeneficiariesTarget] = useState("500");
  const [beneficiariesReached, setBeneficiariesReached] = useState("0");
  const [imageUrl, setImageUrl] = useState("https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=900&q=70");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("ACTIVE");

  const load = () => {
    apiFetch<{ items: AdminCampaign[] }>("/admin/campaigns").then((r) => setCampaigns(r.items));
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setTitle("");
    setCategory("Water & Sanitation");
    setLocation("");
    setTargetAmount("250000");
    setBeneficiariesTarget("500");
    setBeneficiariesReached("0");
    setDescription("");
    setStatus("ACTIVE");
    setModalOpen(true);
  };

  const openEdit = (c: AdminCampaign) => {
    setEditing(c);
    setTitle(c.title);
    setCategory(c.category);
    setLocation(c.location);
    setTargetAmount(String(c.target_amount));
    setBeneficiariesTarget(String(c.beneficiaries_target));
    setBeneficiariesReached(String(c.beneficiaries_reached));
    setImageUrl(c.image_url);
    setDescription(c.description);
    setStatus(c.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/admin/campaigns/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            title,
            category,
            location,
            target_amount: Number(targetAmount),
            beneficiaries_target: Number(beneficiariesTarget),
            beneficiaries_reached: Number(beneficiariesReached),
            image_url: imageUrl,
            description,
            status,
          }),
        });
        toast({ title: "Campaign updated", variant: "success" });
      } else {
        await apiFetch("/admin/campaigns", {
          method: "POST",
          body: JSON.stringify({
            title,
            category,
            location,
            target_amount: Number(targetAmount),
            beneficiaries_target: Number(beneficiariesTarget),
            beneficiaries_reached: Number(beneficiariesReached),
            image_url: imageUrl,
            description,
            status,
          }),
        });
        toast({ title: "Campaign created", variant: "success" });
      }
      setModalOpen(false);
      load();
    } catch (err: any) {
      toast({ title: "Save failed", description: err.message, variant: "error" });
    }
  };

  const handleArchiveOrDelete = async (id: number) => {
    try {
      const res = await apiFetch<{ message: string }>(`/admin/campaigns/${id}`, { method: "DELETE" });
      toast({ title: "Campaign Updated", description: res.message, variant: "info" });
      load();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Campaign Management</h1>
          <p className="text-xs text-slate-500">Create, edit, or safely archive campaigns with linked ledger history.</p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" /> New Campaign
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {campaigns.map((c) => {
          const pct = c.target_amount > 0 ? Math.min(100, Math.round((c.raised_amount / c.target_amount) * 100)) : 0;
          return (
            <Card key={c.id} className="p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-700">{c.category}</span>
                  <StatusBadge status={c.status} />
                </div>
                <h2 className="mt-1.5 text-base font-bold text-slate-900">{c.title}</h2>
                <p className="text-xs text-slate-500">{c.location}</p>
                <p className="mt-2 text-xs text-slate-600 line-clamp-2">{c.description}</p>
              </div>
              <div>
                <div className="flex justify-between text-xs font-semibold">
                  <span>{formatINR(c.raised_amount)} raised</span>
                  <span className="text-slate-500">Goal {formatINR(c.target_amount)} ({pct}%)</span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-4 flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => openEdit(c)}>
                    <Edit3 className="h-3.5 w-3.5" /> Edit
                  </Button>
                  {c.status !== "ARCHIVED" && (
                    <Button variant="ghost" size="sm" onClick={() => handleArchiveOrDelete(c.id)}>
                      <Archive className="h-3.5 w-3.5" /> Archive / Delete
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? "Edit Campaign" : "Create Campaign"}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Campaign Title</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Category</label>
              <input required value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Location</label>
              <input required value={location} onChange={(e) => setLocation(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Target Amount (INR)</label>
              <input type="number" min={1000} required value={targetAmount} onChange={(e) => setTargetAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Target Beneficiaries</label>
              <input type="number" min={1} required value={beneficiariesTarget} onChange={(e) => setBeneficiariesTarget(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            {editing && (
              <div>
                <label className="block text-xs font-semibold text-slate-700">Beneficiaries Reached</label>
                <input type="number" min={0} required value={beneficiariesReached} onChange={(e) => setBeneficiariesReached(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <option value="ACTIVE">ACTIVE</option>
              <option value="DRAFT">DRAFT</option>
              <option value="PAUSED">PAUSED</option>
              <option value="COMPLETED">COMPLETED</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Cover Image URL</label>
            <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Description</label>
            <textarea rows={3} required minLength={10} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit"><ShieldCheck className="h-4 w-4" /> Save Campaign</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
