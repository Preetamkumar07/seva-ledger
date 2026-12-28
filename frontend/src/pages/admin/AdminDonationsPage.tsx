import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, CheckCircle2, Download, FileSpreadsheet, PackageCheck, Search, Truck, X } from "lucide-react";
import { apiFetch, API_BASE, downloadProtectedFile } from "@/lib/api";
import { formatDateTime, formatINR } from "@/lib/format";
import { Button, Card, Modal, StatusBadge, useToast } from "@/components/ui/Primitives";
import { AdminDeliveryProofRow, DeliveryProofPanel } from "@/components/admin/DeliveryProofPanel";

interface AdminDonation {
  id: number;
  donation_code: string;
  donor_name: string;
  donor_email: string;
  campaign_id: number;
  campaign_title: string;
  amount: number;
  status: string;
  source_type: string;
  payment_method: string;
  receipt_number: string | null;
  created_at: string;
}

interface AdminItemDonation {
  id: number;
  donation_code: string;
  donor_name: string;
  donor_email: string;
  donor_phone: string;
  campaign_title: string;
  category: string;
  item_name: string;
  quantity: number;
  unit: string;
  accepted_quantity: number | null;
  condition: string;
  notes: string;
  donation_method: string;
  pickup_address: string;
  pickup_contact: string;
  status: string;
  batch_code: string | null;
  batch_available_quantity?: number | null;
  delivery_status?: string | null;
  proof_code?: string | null;
  assigned_volunteer_name?: string | null;
  beneficiary_reference_id?: string | null;
  created_at: string;
}

export default function AdminDonationsPage() {
  const [params] = useSearchParams();
  const { toast } = useToast();
  const initialTab = params.get("tab") === "items" ? "ITEM" : params.get("tab") === "proofs" ? "PROOFS" : "MONEY";
  const [activeTab, setActiveTab] = useState<"MONEY" | "ITEM" | "PROOFS">(initialTab);

  // Money donations state
  const [donations, setDonations] = useState<AdminDonation[]>([]);
  const [campaigns, setCampaigns] = useState<{ id: number; title: string }[]>([]);
  const [search, setSearch] = useState("");
  const [campaignFilter, setCampaignFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);

  // Item donations & delivery state
  const [itemDonations, setItemDonations] = useState<AdminItemDonation[]>([]);
  const [itemStatusFilter, setItemStatusFilter] = useState("");
  const [stockModalItem, setStockModalItem] = useState<AdminItemDonation | null>(null);
  const [acceptedQty, setAcceptedQty] = useState("");
  const [storageLocation, setStorageLocation] = useState("Central Relief Store");
  const [expiryDate, setExpiryDate] = useState("");

  // Assign volunteer delivery state
  const [assignModalItem, setAssignModalItem] = useState<AdminItemDonation | null>(null);
  const [volunteers, setVolunteers] = useState<{ id: number; full_name: string; preferred_location: string }[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<{ id: number; beneficiary_code: string; support_category: string; district: string; location: string }[]>([]);
  const [assignVolunteerId, setAssignVolunteerId] = useState("");
  const [assignBeneficiaryId, setAssignBeneficiaryId] = useState("");
  const [assignQty, setAssignQty] = useState("");
  const [assignLocation, setAssignLocation] = useState("");
  const [assignNotes, setAssignNotes] = useState("");

  // Delivery proofs state
  const [deliveryProofs, setDeliveryProofs] = useState<AdminDeliveryProofRow[]>([]);
  const [proofStatusFilter, setProofStatusFilter] = useState("");

  const loadMoney = () => {
    setLoading(true);
    const qs = new URLSearchParams();
    if (search.trim()) qs.set("search", search.trim());
    if (campaignFilter) qs.set("campaign_id", campaignFilter);
    if (statusFilter) qs.set("status_filter", statusFilter);
    if (dateFrom) qs.set("date_from", dateFrom);
    if (dateTo) qs.set("date_to", dateTo);
    apiFetch<{ items: AdminDonation[] }>(`/admin/donations?${qs.toString()}`)
      .then((res) => setDonations(res.items))
      .finally(() => setLoading(false));
  };

  const loadItems = () => {
    const qs = itemStatusFilter ? `?status_filter=${itemStatusFilter}` : "";
    apiFetch<{ items: AdminItemDonation[] }>(`/admin/item-donations${qs}`).then((res) =>
      setItemDonations(res.items)
    );
  };

  const loadProofs = () => {
    const qs = proofStatusFilter ? `?status_filter=${proofStatusFilter}` : "";
    apiFetch<{ items: AdminDeliveryProofRow[] }>(`/admin/delivery-proofs${qs}`).then((res) =>
      setDeliveryProofs(res.items)
    );
  };

  useEffect(() => {
    apiFetch<{ items: { id: number; title: string }[] }>("/admin/campaigns").then((r) => setCampaigns(r.items));
    apiFetch<{ items: { id: number; full_name: string; preferred_location: string }[] }>("/volunteers").then((r) => {
      setVolunteers(r.items);
      if (r.items.length > 0) setAssignVolunteerId(String(r.items[0].id));
    });
    apiFetch<{ items: { id: number; beneficiary_code: string; support_category: string; district: string; location: string }[] }>("/admin/beneficiaries").then((r) => {
      setBeneficiaries(r.items);
      if (r.items.length > 0) {
        setAssignBeneficiaryId(String(r.items[0].id));
        setAssignLocation(`${r.items[0].location}, ${r.items[0].district}`);
      }
    });
    loadItems();
    loadProofs();
  }, []);

  useEffect(() => {
    loadMoney();
  }, [statusFilter, campaignFilter]);

  useEffect(() => {
    loadItems();
  }, [itemStatusFilter]);

  useEffect(() => {
    loadProofs();
  }, [proofStatusFilter]);

  const handleVerify = async (id: number) => {
    try {
      const res = await apiFetch<{ message: string; ledger_code: string }>(`/admin/donations/${id}/verify`, {
        method: "POST",
      });
      toast({ title: "Donation Verified", description: `${res.message} (${res.ledger_code})`, variant: "success" });
      loadMoney();
    } catch (err: any) {
      toast({ title: "Verification Failed", description: err.message, variant: "error" });
    }
  };

  const handleReviewItem = async (item: AdminItemDonation, action: "APPROVE" | "REJECT" | "COLLECT") => {
    try {
      const res = await apiFetch<{ status: string; donation_code: string }>(
        `/admin/item-donations/${item.id}/review`,
        {
          method: "POST",
          body: JSON.stringify({
            action,
            accepted_quantity: action === "COLLECT" ? item.accepted_quantity ?? item.quantity : undefined,
          }),
        }
      );
      toast({
        title: `Item Donation ${res.status.replaceAll("_", " ")}`,
        description: res.donation_code,
        variant: action === "REJECT" ? "info" : "success",
      });
      loadItems();
    } catch (err: any) {
      toast({ title: "Action Failed", description: err.message, variant: "error" });
    }
  };

  const openAddToInventory = (it: AdminItemDonation) => {
    setStockModalItem(it);
    setAcceptedQty(String(it.accepted_quantity ?? it.quantity));
    setStorageLocation("Central Relief Store");
    setExpiryDate("");
  };

  const handleAddToInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModalItem) return;
    try {
      const res = await apiFetch<{ batch_code: string; accepted_quantity: number; inventory_item_name: string }>(
        `/admin/item-donations/${stockModalItem.id}/add-to-inventory`,
        {
          method: "POST",
          body: JSON.stringify({
            accepted_quantity: Number(acceptedQty),
            storage_location: storageLocation,
            expiry_date: expiryDate ? new Date(expiryDate).toISOString() : null,
          }),
        }
      );
      toast({
        title: "Added to Inventory",
        description: `${res.accepted_quantity} units of ${res.inventory_item_name} stocked as batch ${res.batch_code}.`,
        variant: "success",
      });
      setStockModalItem(null);
      loadItems();
      loadProofs();
    } catch (err: any) {
      toast({ title: "Inventory Update Failed", description: err.message, variant: "error" });
    }
  };

  const openAssignModal = (it: AdminItemDonation) => {
    setAssignModalItem(it);
    setAssignQty(String(it.batch_available_quantity ?? it.accepted_quantity ?? it.quantity));
    const firstBen = beneficiaries.find((b) => String(b.id) === assignBeneficiaryId) || beneficiaries[0];
    if (firstBen) {
      setAssignBeneficiaryId(String(firstBen.id));
      setAssignLocation(`${firstBen.location}, ${firstBen.district}`);
    }
    setAssignNotes(`Deliver donated ${it.item_name} (${it.donation_code})`);
  };

  const handleAssignDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalItem) return;
    try {
      const res = await apiFetch<{ volunteer_name: string; beneficiary_reference_id: string }>(
        `/admin/item-donations/${assignModalItem.id}/assign-delivery`,
        {
          method: "POST",
          body: JSON.stringify({
            volunteer_id: Number(assignVolunteerId),
            beneficiary_id: Number(assignBeneficiaryId),
            quantity: Number(assignQty),
            delivery_location: assignLocation,
            notes: assignNotes,
          }),
        }
      );
      toast({
        title: "Volunteer Assigned for Delivery",
        description: `${res.volunteer_name} assigned to deliver to ${res.beneficiary_reference_id}.`,
        variant: "success",
      });
      setAssignModalItem(null);
      loadItems();
      loadProofs();
    } catch (err: any) {
      toast({ title: "Assignment Failed", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Donation Management</h1>
          <p className="text-xs text-slate-500">
            Manage verified money contributions and review physical item donations into inventory.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setActiveTab("MONEY")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === "MONEY" ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Money Donations ({donations.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("ITEM")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === "ITEM" ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Item Donations ({itemDonations.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("PROOFS")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === "PROOFS" ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              Delivery Proofs ({deliveryProofs.filter((p) => p.status === "PROOF_SUBMITTED").length} pending)
            </button>
          </div>
          {activeTab === "MONEY" && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => downloadProtectedFile("/admin/donations/export", "seva-ledger-donations.csv")}
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              Export CSV
            </Button>
          )}
        </div>
      </div>

      {activeTab === "MONEY" ? (
        <>
          <Card className="p-4 flex flex-wrap gap-3 items-center">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadMoney();
              }}
              className="relative flex-1 min-w-[220px]"
            >
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by Donation ID, donor name, email, or campaign..."
                className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-xs"
              />
            </form>
            <select
              value={campaignFilter}
              onChange={(e) => setCampaignFilter(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs max-w-[200px]"
            >
              <option value="">All Campaigns</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="VERIFIED">VERIFIED</option>
              <option value="PENDING">PENDING</option>
              <option value="INITIATED">INITIATED</option>
              <option value="FAILED">FAILED</option>
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="Date From"
              className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="Date To"
              className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
            />
            <Button size="sm" onClick={loadMoney}>Apply</Button>
          </Card>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Donation ID</th>
                    <th className="px-4 py-3">Donor</th>
                    <th className="px-4 py-3">Campaign</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Source / Mode</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Recorded (UTC)</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-500">Loading donations...</td>
                    </tr>
                  ) : (
                    donations.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-medium text-slate-900">{d.donation_code}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{d.donor_name}</p>
                          <p className="text-[11px] text-slate-500">{d.donor_email}</p>
                        </td>
                        <td className="px-4 py-3 max-w-[200px] truncate">{d.campaign_title}</td>
                        <td className="px-4 py-3 font-bold text-slate-900">{formatINR(d.amount)}</td>
                        <td className="px-4 py-3">
                          <span className="font-mono text-[11px]">{d.source_type}</span>
                          <p className="text-[10px] text-slate-500">{d.payment_method}</p>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={d.status} /></td>
                        <td className="px-4 py-3 text-slate-500">{formatDateTime(d.created_at)}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-2">
                            {d.status === "PENDING" && (
                              <Button size="sm" onClick={() => handleVerify(d.id)}>
                                <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                              </Button>
                            )}
                            {d.status === "VERIFIED" && (
                              <a
                                href={`${API_BASE}/public/donations/${d.donation_code}/receipt.pdf`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <Button variant="outline" size="sm">
                                  <Download className="h-3.5 w-3.5" /> Receipt
                                </Button>
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : activeTab === "ITEM" ? (
        <>
          <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-600">
              Review physical donations, mark collected, confirm accepted quantities, and stock them directly into inventory.
            </span>
            <select
              value={itemStatusFilter}
              onChange={(e) => setItemStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="">All Item Statuses</option>
              <option value="PENDING_REVIEW">PENDING REVIEW</option>
              <option value="APPROVED">APPROVED</option>
              <option value="COLLECTED">COLLECTED</option>
              <option value="ADDED_TO_INVENTORY">ADDED TO INVENTORY</option>
              <option value="REJECTED">REJECTED</option>
            </select>
          </Card>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Donation ID</th>
                    <th className="px-4 py-3">Donor</th>
                    <th className="px-4 py-3">Item & Category</th>
                    <th className="px-4 py-3">Qty (Pledged / Accepted)</th>
                    <th className="px-4 py-3">Method & Pickup</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {itemDonations.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        No physical item donations submitted yet.
                      </td>
                    </tr>
                  ) : (
                    itemDonations.map((it) => (
                      <tr key={it.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                          {it.donation_code}
                          {it.batch_code && (
                            <p className="text-[10px] text-emerald-700 font-normal">Batch: {it.batch_code}</p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{it.donor_name}</p>
                          <p className="text-[11px] text-slate-500">{it.donor_email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{it.item_name}</p>
                          <p className="text-[11px] text-slate-500">
                            {it.category} · {it.condition}
                          </p>
                          {it.notes && <p className="text-[10px] text-slate-500 italic">{it.notes}</p>}
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-900">
                          {it.quantity} {it.unit}
                          {it.accepted_quantity !== null && (
                            <p className="text-[11px] font-medium text-emerald-700">
                              Accepted: {it.accepted_quantity} {it.unit}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium">{it.donation_method === "PICKUP" ? "Request Pickup" : "Drop off at NGO"}</p>
                          {it.donation_method === "PICKUP" && (
                            <p className="text-[11px] text-slate-500 max-w-[190px]">
                              {it.pickup_address} ({it.pickup_contact})
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={it.status} />
                          {it.delivery_status && (
                            <div className="mt-1 space-y-0.5">
                              <StatusBadge status={it.delivery_status} />
                              {it.assigned_volunteer_name && (
                                <p className="text-[10px] text-slate-500">
                                  Vol: {it.assigned_volunteer_name} {it.beneficiary_reference_id ? `→ ${it.beneficiary_reference_id}` : ""}
                                </p>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {it.status === "PENDING_REVIEW" && (
                              <>
                                <Button size="sm" variant="outline" onClick={() => handleReviewItem(it, "APPROVE")}>
                                  <Check className="h-3.5 w-3.5 text-emerald-600" /> Approve
                                </Button>
                                <Button size="sm" variant="danger" onClick={() => handleReviewItem(it, "REJECT")}>
                                  <X className="h-3.5 w-3.5" /> Reject
                                </Button>
                              </>
                            )}
                            {(it.status === "PENDING_REVIEW" || it.status === "APPROVED") && (
                              <Button size="sm" variant="outline" onClick={() => handleReviewItem(it, "COLLECT")}>
                                Mark Collected
                              </Button>
                            )}
                            {it.status !== "REJECTED" && it.status !== "ADDED_TO_INVENTORY" && (
                              <Button size="sm" onClick={() => openAddToInventory(it)}>
                                <PackageCheck className="h-3.5 w-3.5" /> Add to Inventory
                              </Button>
                            )}
                            {it.status === "ADDED_TO_INVENTORY" &&
                              (!it.delivery_status || it.delivery_status === "PENDING_DELIVERY") &&
                              (it.batch_available_quantity ?? 0) > 0 && (
                                <Button size="sm" onClick={() => openAssignModal(it)}>
                                  <Truck className="h-3.5 w-3.5" /> Assign Volunteer
                                </Button>
                              )}
                            {it.delivery_status && it.delivery_status !== "PENDING_DELIVERY" && (
                              <Button size="sm" variant="outline" onClick={() => setActiveTab("PROOFS")}>
                                Track Proof
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : (
        <div className="space-y-4">
          <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-600">
              Inspect volunteer-submitted photographs, beneficiary references, and approve or reject delivery verification.
            </span>
            <select
              value={proofStatusFilter}
              onChange={(e) => setProofStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="">All Delivery Statuses</option>
              <option value="PENDING_DELIVERY">PENDING DELIVERY</option>
              <option value="ASSIGNED_TO_VOLUNTEER">ASSIGNED TO VOLUNTEER</option>
              <option value="OUT_FOR_DELIVERY">OUT FOR DELIVERY</option>
              <option value="DELIVERED">DELIVERED</option>
              <option value="PROOF_SUBMITTED">PROOF SUBMITTED</option>
              <option value="VERIFIED">VERIFIED</option>
              <option value="REJECTED">REJECTED</option>
            </select>
          </Card>

          <DeliveryProofPanel
            proofs={deliveryProofs}
            onUpdated={() => {
              loadProofs();
              loadItems();
            }}
          />
        </div>
      )}

      <Modal
        open={!!assignModalItem}
        onClose={() => setAssignModalItem(null)}
        title={`Assign Delivery Volunteer · ${assignModalItem?.donation_code || ""}`}
      >
        {assignModalItem && (
          <form onSubmit={handleAssignDelivery} className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <p><b>Item:</b> {assignModalItem.item_name} ({assignModalItem.batch_code})</p>
              <p><b>Available Stock:</b> {assignModalItem.batch_available_quantity ?? assignModalItem.accepted_quantity} {assignModalItem.unit}</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Beneficiary Cohort</label>
              <select
                required
                value={assignBeneficiaryId}
                onChange={(e) => {
                  setAssignBeneficiaryId(e.target.value);
                  const ben = beneficiaries.find((b) => String(b.id) === e.target.value);
                  if (ben) setAssignLocation(`${ben.location}, ${ben.district}`);
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                {beneficiaries.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.beneficiary_code} · {b.support_category} ({b.district})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Assign Volunteer</label>
              <select
                required
                value={assignVolunteerId}
                onChange={(e) => setAssignVolunteerId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                {volunteers.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.full_name} ({v.preferred_location})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Quantity ({assignModalItem.unit})
                </label>
                <input
                  type="number"
                  step="any"
                  min={0.5}
                  max={assignModalItem.batch_available_quantity ?? assignModalItem.accepted_quantity ?? assignModalItem.quantity}
                  required
                  value={assignQty}
                  onChange={(e) => setAssignQty(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Delivery Location</label>
                <input
                  required
                  value={assignLocation}
                  onChange={(e) => setAssignLocation(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Dispatch Notes</label>
              <textarea
                rows={2}
                value={assignNotes}
                onChange={(e) => setAssignNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAssignModalItem(null)}>
                Cancel
              </Button>
              <Button type="submit">
                <Truck className="h-4 w-4" /> Assign Volunteer & Dispatch
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={!!stockModalItem}
        onClose={() => setStockModalItem(null)}
        title={`Add to Inventory: ${stockModalItem?.item_name}`}
      >
        {stockModalItem && (
          <form onSubmit={handleAddToInventory} className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <p><b>Donation ID:</b> {stockModalItem.donation_code}</p>
              <p><b>Pledged:</b> {stockModalItem.quantity} {stockModalItem.unit} ({stockModalItem.condition})</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Confirm Accepted Quantity ({stockModalItem.unit})
              </label>
              <input
                type="number"
                step="any"
                min={0.5}
                required
                value={acceptedQty}
                onChange={(e) => setAcceptedQty(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Storage Location</label>
              <input
                required
                value={storageLocation}
                onChange={(e) => setStorageLocation(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Expiry Date (Optional — leave blank if non-perishable)
              </label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setStockModalItem(null)}>
                Cancel
              </Button>
              <Button type="submit">Confirm & Stock Inventory</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
