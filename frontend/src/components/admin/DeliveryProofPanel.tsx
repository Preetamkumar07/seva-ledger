import { useState } from "react";
import { CheckCircle2, Eye, ShieldCheck, UserCheck, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Button, Card, Modal, StatusBadge, useToast } from "@/components/ui/Primitives";
import { ProtectedProofImage } from "@/components/ui/ProtectedProofImage";

export interface AdminDeliveryProofRow {
  id: number;
  proof_code: string;
  item_donation_id: number;
  donation_code: string;
  distribution_code: string | null;
  item_name: string;
  category: string;
  assigned_quantity: number;
  delivered_quantity: number | null;
  unit: string;
  beneficiary_reference_id: string;
  beneficiary_label: string;
  beneficiary_district?: string;
  delivery_location: string;
  proof_type: string;
  beneficiary_consent_confirmed: boolean;
  delivery_description: string;
  status: string;
  admin_remarks: string;
  assigned_at: string | null;
  delivered_at: string | null;
  submitted_at: string | null;
  verified_at: string | null;
  has_image: boolean;
  donor_name?: string;
  volunteer?: {
    id: number;
    full_name: string;
    email: string;
    phone: string;
    preferred_location: string;
  } | null;
  admin_image_url?: string | null;
}

export function DeliveryProofPanel({
  proofs,
  onUpdated,
  title = "Donation Delivery Proofs & Verification",
  subtitle = "Inspect volunteer delivery photographs, beneficiary cohort references, and approve or reject proof.",
}: {
  proofs: AdminDeliveryProofRow[];
  onUpdated: () => void;
  title?: string;
  subtitle?: string;
}) {
  const { toast } = useToast();
  const [selected, setSelected] = useState<AdminDeliveryProofRow | null>(null);
  const [remarks, setRemarks] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const openReview = (p: AdminDeliveryProofRow) => {
    setSelected(p);
    setRemarks(p.admin_remarks || "");
  };

  const handleVerify = async (action: "APPROVE" | "REJECT") => {
    if (!selected) return;
    if (action === "REJECT" && !remarks.trim()) {
      toast({
        title: "Remarks Required",
        description: "Please enter verification remarks explaining why this proof is rejected.",
        variant: "error",
      });
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/admin/delivery-proofs/${selected.id}/verify`, {
        method: "POST",
        body: JSON.stringify({ action, remarks }),
      });
      toast({
        title: action === "APPROVE" ? "Delivery Proof Verified" : "Delivery Proof Rejected",
        description:
          action === "APPROVE"
            ? `Donor has been notified for ${selected.donation_code}.`
            : `Volunteer notified to re-upload corrected proof.`,
        variant: action === "APPROVE" ? "success" : "info",
      });
      setSelected(null);
      onUpdated();
    } catch (err: any) {
      toast({ title: "Verification Error", description: err.message, variant: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              {title}
            </h2>
            <p className="text-[11px] text-slate-500">{subtitle}</p>
          </div>
        </div>

        {proofs.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-500">
            No delivery proof records yet. Stock an item donation into inventory and assign a volunteer to start delivery tracking.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5">Donation / Proof ID</th>
                  <th className="px-3 py-2.5">Item & Quantity</th>
                  <th className="px-3 py-2.5">Volunteer Details</th>
                  <th className="px-3 py-2.5">Beneficiary Ref</th>
                  <th className="px-3 py-2.5">Delivery Timestamp</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {proofs.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-3 font-mono">
                      <p className="font-semibold text-slate-900">{p.donation_code}</p>
                      <p className="text-[10px] text-slate-500">{p.proof_code}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-slate-900">{p.item_name}</p>
                      <p className="text-[11px] text-emerald-700 font-medium">
                        {p.delivered_quantity ?? p.assigned_quantity} {p.unit}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      {p.volunteer ? (
                        <>
                          <p className="font-semibold text-slate-900">{p.volunteer.full_name}</p>
                          <p className="text-[11px] text-slate-500">{p.volunteer.email}</p>
                        </>
                      ) : (
                        <span className="text-slate-400">Unassigned</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span className="font-mono font-medium text-slate-800">{p.beneficiary_reference_id || "—"}</span>
                      {p.beneficiary_district && (
                        <p className="text-[11px] text-slate-500">{p.beneficiary_district}</p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-slate-500">
                      {p.delivered_at ? formatDateTime(p.delivered_at) : p.assigned_at ? formatDateTime(p.assigned_at) : "Pending"}
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-3 py-3 text-right">
                      {p.has_image ? (
                        <Button
                          size="sm"
                          variant={p.status === "PROOF_SUBMITTED" ? "primary" : "outline"}
                          onClick={() => openReview(p)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          {p.status === "PROOF_SUBMITTED" ? "Verify Proof" : "View Proof"}
                        </Button>
                      ) : (
                        <span className="text-[11px] text-slate-400">Awaiting Photo</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={`Delivery Verification · ${selected?.donation_code || ""}`}
      >
        {selected && (
          <div className="space-y-4 text-xs">
            {selected.admin_image_url && (
              <ProtectedProofImage
                apiPath={selected.admin_image_url}
                alt={`Uploaded delivery proof for ${selected.donation_code}`}
              />
            )}

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
              <div>
                <span className="text-slate-500">Delivered Item:</span>{" "}
                <strong className="text-slate-900">{selected.item_name}</strong>
              </div>
              <div>
                <span className="text-slate-500">Delivered Quantity:</span>{" "}
                <strong className="text-emerald-700">
                  {selected.delivered_quantity ?? selected.assigned_quantity} {selected.unit}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Volunteer:</span>{" "}
                <strong className="text-slate-900">
                  {selected.volunteer ? `${selected.volunteer.full_name} (${selected.volunteer.phone || selected.volunteer.email})` : "—"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Beneficiary Reference:</span>{" "}
                <strong className="font-mono text-slate-900">{selected.beneficiary_label}</strong>
              </div>
              <div>
                <span className="text-slate-500">Delivery Date & Time:</span>{" "}
                <strong className="text-slate-900">
                  {selected.delivered_at ? formatDateTime(selected.delivered_at) : "—"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Proof Method & Consent:</span>{" "}
                <strong className="text-slate-900">
                  {selected.proof_type.replaceAll("_", " ")} ({selected.beneficiary_consent_confirmed ? "Consent Confirmed" : "Unconfirmed"})
                </strong>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500">Delivery Description:</span>{" "}
                <p className="mt-0.5 text-slate-800">{selected.delivery_description || "—"}</p>
              </div>
              <div className="sm:col-span-2 flex items-center gap-2">
                <span className="text-slate-500">Current Status:</span>
                <StatusBadge status={selected.status} />
              </div>
            </div>

            {selected.status === "PROOF_SUBMITTED" ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Admin Verification Remarks (required if rejecting)
                  </label>
                  <textarea
                    rows={2}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Confirm quantity/location accuracy or note reason for rejection..."
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="danger" size="sm" disabled={submitting} onClick={() => handleVerify("REJECT")}>
                    <XCircle className="h-4 w-4" /> Reject Proof
                  </Button>
                  <Button size="sm" disabled={submitting} onClick={() => handleVerify("APPROVE")}>
                    <CheckCircle2 className="h-4 w-4" /> Approve Delivery Proof
                  </Button>
                </div>
              </div>
            ) : (
              selected.admin_remarks && (
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="font-semibold text-slate-700 flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-emerald-600" /> Verification Remarks
                  </p>
                  <p className="mt-1 text-slate-600">{selected.admin_remarks}</p>
                </div>
              )
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
