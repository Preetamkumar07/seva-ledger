import { useEffect, useState } from "react";
import { Plus, Users } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button, Card, Modal, StatusBadge, useToast } from "@/components/ui/Primitives";

interface BeneficiaryRow {
  id: number;
  beneficiary_code: string;
  full_name: string;
  support_category: string;
  location: string;
  district: string;
  household_size: number;
  status: string;
  distributions_count: number;
}

export default function AdminBeneficiariesPage() {
  const { toast } = useToast();
  const [rows, setRows] = useState<BeneficiaryRow[]>([]);
  const [open, setOpen] = useState(false);

  const [fullName, setFullName] = useState("");
  const [supportCategory, setSupportCategory] = useState("Food & Nutrition");
  const [location, setLocation] = useState("");
  const [district, setDistrict] = useState("");
  const [householdSize, setHouseholdSize] = useState("4");

  const load = () => {
    apiFetch<{ items: BeneficiaryRow[] }>("/admin/beneficiaries").then((r) => setRows(r.items));
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ beneficiary_code: string }>("/admin/beneficiaries", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName,
          support_category: supportCategory,
          location,
          district,
          household_size: Number(householdSize),
        }),
      });
      toast({ title: "Beneficiary Created", description: `Assigned ID: ${res.beneficiary_code}`, variant: "success" });
      setOpen(false);
      setFullName("");
      setLocation("");
      setDistrict("");
      load();
    } catch (err: any) {
      toast({ title: "Creation Failed", description: err.message, variant: "error" });
    }
  };

  const updateStatus = async (id: number, status: string) => {
    try {
      await apiFetch(`/admin/beneficiaries/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      toast({ title: `Status updated to ${status}`, variant: "success" });
      load();
    } catch (err: any) {
      toast({ title: "Update Failed", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Beneficiary Registry</h1>
          <p className="text-xs text-slate-500">
            Authorized staff view full cohort details; public portals expose masked IDs only.
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Add Beneficiary Cohort
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Unique ID</th>
                <th className="px-4 py-3">Name / Cohort</th>
                <th className="px-4 py-3">Support Category</th>
                <th className="px-4 py-3">Location / District</th>
                <th className="px-4 py-3">Members</th>
                <th className="px-4 py-3">Dispatches</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono font-semibold text-emerald-700">{b.beneficiary_code}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{b.full_name}</td>
                  <td className="px-4 py-3">{b.support_category}</td>
                  <td className="px-4 py-3">{b.location}, {b.district}</td>
                  <td className="px-4 py-3">{b.household_size}</td>
                  <td className="px-4 py-3">{b.distributions_count}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={b.status} />
                      <select
                        value={b.status}
                        onChange={(e) => updateStatus(b.id, e.target.value)}
                        className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px]"
                        aria-label={`Status for ${b.beneficiary_code}`}
                      >
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="ASSISTED">ASSISTED</option>
                        <option value="GRADUATED">GRADUATED</option>
                      </select>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Register Beneficiary Record">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Beneficiary / Cohort Name</label>
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Support Category</label>
              <input required value={supportCategory} onChange={(e) => setSupportCategory(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Household / Group Size</label>
              <input type="number" min={1} required value={householdSize} onChange={(e) => setHouseholdSize(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Location / Block</label>
              <input required value={location} onChange={(e) => setLocation(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">District</label>
              <input required value={district} onChange={(e) => setDistrict(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit"><Users className="h-4 w-4" /> Create Record</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
