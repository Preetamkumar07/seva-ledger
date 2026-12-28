import { useEffect, useState } from "react";
import { Calendar, Camera, CheckCircle2, Clock, Compass, Eye, ListChecks, MapPin, PackageCheck, ShieldCheck, Sparkles, Truck, Upload } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Button, Card, EmptyState, Modal, Skeleton, StatCard, StatusBadge, useToast } from "@/components/ui/Primitives";
import { ProtectedProofImage } from "@/components/ui/ProtectedProofImage";
import { EventMap } from "@/components/charts/EventMap";

export interface VolunteerDeliveryTask {
  id: number;
  proof_code: string;
  donation_code: string;
  distribution_code: string | null;
  item_name: string;
  category: string;
  assigned_quantity: number;
  delivered_quantity: number | null;
  unit: string;
  beneficiary_reference_id: string;
  beneficiary_label: string;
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
  volunteer_image_url: string | null;
}

interface VolunteerDashboard {
  profile: {
    id: number;
    full_name: string;
    email: string;
    phone: string;
    availability: string;
    preferred_location: string;
    total_hours: number;
    status: string;
    bio: string;
    skills: { name: string; proficiency: number }[];
  };
  stats: {
    assigned_tasks: number;
    completed_tasks: number;
    delivery_tasks_pending?: number;
    upcoming_events: number;
    volunteer_hours: number;
    attendance_count: number;
  };
  delivery_tasks?: VolunteerDeliveryTask[];
  assigned_tasks: any[];
  recommended_opportunities: any[];
  events: any[];
  attendance_history: any[];
}

function useVolunteerDashboard() {
  const [data, setData] = useState<VolunteerDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reload = () => {
    setLoading(true);
    setError("");
    apiFetch<VolunteerDashboard>("/volunteers/dashboard")
      .then(setData)
      .catch((err: any) => setError(err.message || "Unable to load volunteer dashboard."))
      .finally(() => setLoading(false));
  };
  useEffect(() => { reload(); }, []);
  return { data, loading, error, reload };
}

function VolunteerLoadGuard({ loading, error, data }: { loading: boolean; error: string; data: VolunteerDashboard | null }) {
  if (loading) return <Skeleton className="h-96" />;
  if (error || !data) {
    return (
      <EmptyState
        icon={Compass}
        title="Volunteer Profile Unavailable"
        description={error || "Sign in with a volunteer account or register at /volunteer-register."}
      />
    );
  }
  return null;
}

function DeliveryTasksSection({
  tasks,
  onReload,
}: {
  tasks: VolunteerDeliveryTask[];
  onReload: () => void;
}) {
  const { toast } = useToast();
  const [uploadTarget, setUploadTarget] = useState<VolunteerDeliveryTask | null>(null);
  const [viewTarget, setViewTarget] = useState<VolunteerDeliveryTask | null>(null);
  const [deliveredQty, setDeliveredQty] = useState("");
  const [description, setDescription] = useState("");
  const [proofType, setProofType] = useState("ITEM_HANDOVER_PHOTO");
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const openUploadModal = (task: VolunteerDeliveryTask) => {
    setUploadTarget(task);
    setDeliveredQty(String(task.delivered_quantity ?? task.assigned_quantity));
    setDescription(task.delivery_description || "");
    setProofType(task.proof_type || "ITEM_HANDOVER_PHOTO");
    setConsentConfirmed(false);
    setSelectedFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  };

  const handleFilePick = (file: File | null) => {
    if (!file) return;
    const validTypes = ["image/jpeg", "image/png", "image/webp"];
    const lowerName = file.name.toLowerCase();
    const validExt =
      lowerName.endsWith(".jpg") ||
      lowerName.endsWith(".jpeg") ||
      lowerName.endsWith(".png") ||
      lowerName.endsWith(".webp");
    if (!validTypes.includes(file.type) && !validExt) {
      toast({
        title: "Invalid File Format",
        description: "Please upload a JPG, JPEG, PNG, or WebP photograph.",
        variant: "error",
      });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({
        title: "File Too Large",
        description: "Maximum allowed photograph size is 5 MB.",
        variant: "error",
      });
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const advanceDeliveryStatus = async (taskId: number, status: "OUT_FOR_DELIVERY" | "DELIVERED") => {
    try {
      await apiFetch(`/volunteers/delivery-proofs/${taskId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      toast({ title: `Delivery marked ${status.replaceAll("_", " ")}`, variant: "success" });
      onReload();
    } catch (err: any) {
      toast({ title: "Status Update Failed", description: err.message, variant: "error" });
    }
  };

  const submitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTarget || !selectedFile) {
      toast({ title: "Photograph Required", description: "Select or capture a delivery proof photo.", variant: "error" });
      return;
    }
    if (!consentConfirmed) {
      toast({
        title: "Consent Confirmation Required",
        description: "Confirm beneficiary privacy & consent guidelines before uploading.",
        variant: "error",
      });
      return;
    }
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("delivered_quantity", deliveredQty);
      formData.append("delivery_description", description);
      formData.append("proof_type", proofType);
      formData.append("beneficiary_consent_confirmed", String(consentConfirmed));
      formData.append("photo", selectedFile);

      await apiFetch(`/volunteers/delivery-proofs/${uploadTarget.id}/submit`, {
        method: "POST",
        body: formData,
      });
      toast({
        title: "Delivery Proof Submitted",
        description: `Proof uploaded for ${uploadTarget.donation_code}. Admin has been notified for verification.`,
        variant: "success",
      });
      setUploadTarget(null);
      onReload();
    } catch (err: any) {
      toast({ title: "Upload Failed", description: err.message, variant: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <PackageCheck className="h-4 w-4 text-emerald-600" />
              Assigned Donation Delivery Tasks ({tasks.length})
            </h2>
            <p className="text-xs text-slate-500">
              Deliver physical item donations to beneficiaries and upload privacy-safe proof photographs for verification.
            </p>
          </div>
        </div>

        {tasks.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No donation delivery tasks are currently assigned to you. When an administrator assigns a physical donation distribution, it will appear here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5">Donation ID</th>
                  <th className="px-3 py-2.5">Item & Quantity</th>
                  <th className="px-3 py-2.5">Beneficiary Ref</th>
                  <th className="px-3 py-2.5">Delivery Location</th>
                  <th className="px-3 py-2.5">Assigned Date</th>
                  <th className="px-3 py-2.5">Delivery Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tasks.map((dt) => {
                  const canUpload = ["ASSIGNED_TO_VOLUNTEER", "OUT_FOR_DELIVERY", "DELIVERED", "REJECTED"].includes(
                    dt.status
                  );
                  return (
                    <tr key={dt.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-3 font-mono font-semibold text-slate-900">
                        {dt.donation_code}
                        <p className="text-[10px] font-normal text-slate-500">{dt.proof_code}</p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">{dt.item_name}</p>
                        <p className="text-[11px] text-emerald-700 font-medium">
                          {dt.delivered_quantity ?? dt.assigned_quantity} {dt.unit}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <span className="font-mono font-medium text-slate-800">{dt.beneficiary_reference_id}</span>
                        <p className="text-[11px] text-slate-500">{dt.beneficiary_label}</p>
                      </td>
                      <td className="px-3 py-3 text-slate-700">{dt.delivery_location}</td>
                      <td className="px-3 py-3 text-slate-500">
                        {dt.assigned_at ? formatDateTime(dt.assigned_at) : "—"}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={dt.status} />
                        {dt.status === "REJECTED" && dt.admin_remarks && (
                          <p className="mt-1 text-[11px] text-rose-700 max-w-[200px]">
                            Remarks: {dt.admin_remarks}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {(dt.status === "ASSIGNED_TO_VOLUNTEER" || dt.status === "REJECTED") && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => advanceDeliveryStatus(dt.id, "OUT_FOR_DELIVERY")}
                            >
                              <Truck className="h-3.5 w-3.5" /> Out for Delivery
                            </Button>
                          )}
                          {(dt.status === "ASSIGNED_TO_VOLUNTEER" || dt.status === "OUT_FOR_DELIVERY") && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => advanceDeliveryStatus(dt.id, "DELIVERED")}
                            >
                              Mark Delivered
                            </Button>
                          )}
                          {canUpload && (
                            <Button size="sm" onClick={() => openUploadModal(dt)}>
                              <Upload className="h-3.5 w-3.5" />
                              {dt.status === "REJECTED" ? "Re-upload Proof" : "Upload Delivery Proof"}
                            </Button>
                          )}
                          {dt.has_image && (
                            <Button size="sm" variant="ghost" onClick={() => setViewTarget(dt)}>
                              <Eye className="h-3.5 w-3.5" /> Preview
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={!!uploadTarget}
        onClose={() => setUploadTarget(null)}
        title={`Upload Delivery Proof · ${uploadTarget?.donation_code || ""}`}
      >
        {uploadTarget && (
          <form onSubmit={submitProof} className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
              <p>
                <b>Item:</b> {uploadTarget.item_name} (Assigned: {uploadTarget.assigned_quantity} {uploadTarget.unit})
              </p>
              <p>
                <b>Beneficiary Reference:</b> {uploadTarget.beneficiary_label} · <b>Location:</b>{" "}
                {uploadTarget.delivery_location}
              </p>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-amber-700" />
                Beneficiary Privacy & Consent Safeguards
              </p>
              <p>
                Ask for explicit consent before taking identifiable photographs. Never photograph vulnerable
                beneficiaries or children without guardian/program authorization—choose an Item Handover or Signed
                Acknowledgement photo when privacy is preferred.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">Proof Method</label>
              <select
                value={proofType}
                onChange={(e) => setProofType(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="ITEM_HANDOVER_PHOTO">Item Handover Photo (Non-Identifiable — Recommended)</option>
                <option value="SIGNED_ACKNOWLEDGEMENT">Signed Acknowledgement Receipt Photo</option>
                <option value="BENEFICIARY_CONSENT_PHOTO">Beneficiary Consent Photo (Explicit Adult Consent)</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Delivered Quantity ({uploadTarget.unit})
                </label>
                <input
                  type="number"
                  step="any"
                  min={0.5}
                  max={uploadTarget.assigned_quantity}
                  required
                  value={deliveredQty}
                  onChange={(e) => setDeliveredQty(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Photograph (JPG, PNG, WebP · max 5 MB)</label>
                <div className="mt-1 flex flex-wrap gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                    <Camera className="h-3.5 w-3.5" />
                    Take Photo
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
                    />
                  </label>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    Choose File
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                      className="hidden"
                      onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              </div>
            </div>

            {previewUrl && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-700">Image Preview (before submission)</p>
                <img
                  src={previewUrl}
                  alt="Delivery proof preview"
                  className="max-h-56 w-full rounded-xl border border-slate-200 object-contain bg-slate-50"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700">Delivery Description</label>
              <textarea
                rows={2}
                required
                minLength={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe handover time, condition, and recipient acknowledgement..."
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={consentConfirmed}
                onChange={(e) => setConsentConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>
                {proofType === "BENEFICIARY_CONSENT_PHOTO"
                  ? "I confirm the beneficiary gave explicit consent to be photographed and no vulnerable minors are pictured."
                  : "I confirm this photograph protects beneficiary privacy (no unconsented faces or vulnerable minors)."}
              </span>
            </label>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setUploadTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                <Upload className="h-4 w-4" />
                {submitting ? "Uploading..." : "Submit Delivery Proof"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={!!viewTarget}
        onClose={() => setViewTarget(null)}
        title={`Submitted Proof · ${viewTarget?.donation_code || ""}`}
      >
        {viewTarget && viewTarget.volunteer_image_url && (
          <div className="space-y-3 text-xs">
            <ProtectedProofImage
              apiPath={viewTarget.volunteer_image_url}
              alt={`Proof for ${viewTarget.donation_code}`}
            />
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
              <p><b>Status:</b> {viewTarget.status.replaceAll("_", " ")}</p>
              <p><b>Quantity:</b> {viewTarget.delivered_quantity} {viewTarget.unit}</p>
              <p><b>Description:</b> {viewTarget.delivery_description}</p>
              {viewTarget.admin_remarks && <p><b>Admin Remarks:</b> {viewTarget.admin_remarks}</p>}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

export function VolunteerDashboardPage() {
  const { data, loading, error, reload } = useVolunteerDashboard();
  const guard = VolunteerLoadGuard({ loading, error, data });
  if (guard || !data) return guard;
  const s = data.stats;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Welcome, {data.profile.full_name}</h1>
        <p className="text-xs text-slate-500">
          {data.profile.preferred_location} · Availability: {data.profile.availability}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Assigned Active Tasks" value={s.assigned_tasks} icon={ListChecks} accent="emerald" />
        <StatCard label="Pending Deliveries" value={s.delivery_tasks_pending ?? 0} icon={PackageCheck} accent="amber" />
        <StatCard label="Completed Tasks" value={s.completed_tasks} icon={CheckCircle2} accent="navy" />
        <StatCard label="Volunteer Hours" value={`${s.volunteer_hours}h`} icon={Clock} accent="emerald" />
      </div>

      <DeliveryTasksSection tasks={data.delivery_tasks || []} onReload={reload} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="text-sm font-bold text-slate-900">Top Skill-Matched Opportunities</h2>
          <div className="mt-3 space-y-2.5">
            {data.recommended_opportunities.slice(0, 3).map((op) => (
              <div key={op.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-900">{op.title}</span>
                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    {op.match_score}% Match
                  </span>
                </div>
                <p className="mt-1 text-slate-600">{op.match_explanation}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-bold text-slate-900">Upcoming Field Events</h2>
          <div className="mt-3 space-y-2.5">
            {data.events.map((ev) => (
              <div key={ev.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs flex justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900">{ev.title}</p>
                  <p className="text-slate-500">{ev.location_name} · Radius {ev.allowed_radius_meters}m</p>
                </div>
                <div className="text-right">
                  <StatusBadge status={ev.status} />
                  <p className="mt-1 text-[11px] text-slate-500">{formatDateTime(ev.start_time)}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function VolunteerProfilePage() {
  const { data, loading, error } = useVolunteerDashboard();
  const guard = VolunteerLoadGuard({ loading, error, data });
  if (guard || !data) return guard;
  const p = data.profile;

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold text-navy-900">Volunteer Profile</h1>
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{p.full_name}</h2>
            <p className="text-xs text-slate-500">{p.email} · {p.phone}</p>
          </div>
          <StatusBadge status={p.status} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div><span className="text-slate-500">Location:</span> <b>{p.preferred_location}</b></div>
          <div><span className="text-slate-500">Availability:</span> <b>{p.availability}</b></div>
          <div><span className="text-slate-500">Total Logged Hours:</span> <b>{p.total_hours} hrs</b></div>
        </div>
        <div>
          <p className="text-xs font-semibold text-slate-700 mb-2">Verified Skills</p>
          <div className="flex flex-wrap gap-2">
            {p.skills.map((s) => (
              <span key={s.name} className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-700">
                {s.name} (Level {s.proficiency}/5)
              </span>
            ))}
          </div>
        </div>
        <p className="text-xs text-slate-600">{p.bio}</p>
      </Card>
    </div>
  );
}

export function VolunteerOpportunitiesPage() {
  const { data, loading, error, reload } = useVolunteerDashboard();
  const { toast } = useToast();
  const guard = VolunteerLoadGuard({ loading, error, data });
  if (guard || !data) return guard;

  const claimTask = async (taskId: number) => {
    try {
      const res = await apiFetch<{ match_score: number }>(`/volunteers/tasks/${taskId}/claim`, { method: "POST" });
      toast({ title: "Task Claimed", description: `Added to your assigned tasks (${res.match_score}% match).`, variant: "success" });
      reload();
    } catch (err: any) {
      toast({ title: "Could not claim task", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Matched Field Opportunities</h1>
        <p className="text-xs text-slate-500">Ranked dynamically using your skills, availability, location, and task urgency.</p>
      </div>
      <div className="space-y-3">
        {data.recommended_opportunities.map((op) => (
          <Card key={op.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900">{op.title}</h2>
                <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white">
                  {op.match_score}% Match
                </span>
                <StatusBadge status={op.priority} />
              </div>
              <p className="text-xs text-slate-600">{op.description}</p>
              <p className="text-xs text-emerald-800 bg-emerald-50 rounded px-2.5 py-1 inline-block">
                Why matched: {op.match_explanation}
              </p>
            </div>
            <Button onClick={() => claimTask(op.id)}>Claim Task ({op.estimated_hours}h)</Button>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function VolunteerTasksPage() {
  const { data, loading, error, reload } = useVolunteerDashboard();
  const { toast } = useToast();
  const guard = VolunteerLoadGuard({ loading, error, data });
  if (guard || !data) return guard;

  const updateStatus = async (taskId: number, status: string) => {
    try {
      await apiFetch(`/volunteers/tasks/${taskId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      toast({ title: `Task marked ${status}`, variant: "success" });
      reload();
    } catch (err: any) {
      toast({ title: "Update Error", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <DeliveryTasksSection tasks={data.delivery_tasks || []} onReload={reload} />
      <h1 className="text-2xl font-bold text-navy-900">My Assigned Tasks</h1>
      <div className="space-y-3">
        {data.assigned_tasks.map((t) => (
          <Card key={t.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">{t.title}</h2>
                <StatusBadge status={t.status} />
                <StatusBadge status={t.priority} />
              </div>
              <p className="text-xs text-slate-600">{t.description}</p>
              <p className="text-[11px] text-slate-500">
                Location: {t.preferred_location} · Est. {t.estimated_hours} hrs
              </p>
            </div>
            <div className="flex gap-2">
              {t.status === "ASSIGNED" && (
                <Button size="sm" variant="outline" onClick={() => updateStatus(t.id, "IN_PROGRESS")}>
                  Start Task
                </Button>
              )}
              {t.status !== "COMPLETED" && (
                <Button size="sm" onClick={() => updateStatus(t.id, "COMPLETED")}>
                  Mark Completed
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function VolunteerAttendancePage() {
  const { data, loading, error, reload } = useVolunteerDashboard();
  const { toast } = useToast();
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [geoError, setGeoError] = useState("");
  const [lastCheckIn, setLastCheckIn] = useState<any>(null);

  useEffect(() => {
    if (data && data.events.length > 0 && selectedEventId === null) {
      setSelectedEventId(data.events[0].id);
    }
  }, [data, selectedEventId]);

  const guard = VolunteerLoadGuard({ loading, error, data });
  if (guard || !data) return guard;

  const activeEvent = data.events.find((e) => e.id === selectedEventId) || data.events[0];

  const detectBrowserLocation = () => {
    setGeoError("");
    if (!navigator.geolocation) {
      setGeoError("HTML5 Geolocation is not supported by this browser. Use Demo Location Mode.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(6)));
        setLng(Number(pos.coords.longitude.toFixed(6)));
        setIsDemoMode(false);
        toast({ title: "GPS Coordinates Captured", variant: "success" });
      },
      (err) => {
        setGeoError(`Location permission error (${err.message}). You can use Demo Location Mode for live presentations.`);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const applyDemoInsideLocation = () => {
    if (!activeEvent) return;
    setGeoError("");
    setLat(Number((activeEvent.latitude + 0.0008).toFixed(6)));
    setLng(Number((activeEvent.longitude + 0.0008).toFixed(6)));
    setIsDemoMode(true);
    toast({ title: "Demo Coordinates Loaded (Within Radius)", variant: "info" });
  };

  const applyDemoOutsideLocation = () => {
    if (!activeEvent) return;
    setGeoError("");
    setLat(Number((activeEvent.latitude + 0.045).toFixed(6)));
    setLng(Number((activeEvent.longitude + 0.045).toFixed(6)));
    setIsDemoMode(true);
    toast({ title: "Demo Coordinates Loaded (Outside Radius Test)", variant: "info" });
  };

  const submitCheckIn = async () => {
    if (!activeEvent || lat === null || lng === null) return;
    try {
      const res = await apiFetch<any>("/volunteers/attendance/check-in", {
        method: "POST",
        body: JSON.stringify({
          event_id: activeEvent.id,
          latitude: lat,
          longitude: lng,
          is_demo_location: isDemoMode,
        }),
      });
      setLastCheckIn(res);
      toast({
        title: res.within_radius ? "Attendance Verified (PRESENT)" : "Out of Permitted Radius",
        description: `Haversine distance: ${res.distance_meters}m (allowed ${res.allowed_radius_meters}m)`,
        variant: res.within_radius ? "success" : "error",
      });
      reload();
    } catch (err: any) {
      toast({ title: "Check-in Failed", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Geolocation Attendance Check-In</h1>
        <p className="text-xs text-slate-500">
          Verifies volunteer proximity via HTML5 Geolocation & Haversine distance against event geofences.
          Geolocation assists field logging and is not foolproof identity proof.
        </p>
      </div>

      {activeEvent && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="p-5 lg:col-span-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Select Field Event</label>
              <select
                value={activeEvent.id}
                onChange={(e) => setSelectedEventId(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                {data.events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} ({ev.location_name})
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <p><b>Site Coordinates:</b> {activeEvent.latitude}, {activeEvent.longitude}</p>
              <p><b>Permitted Radius:</b> {activeEvent.allowed_radius_meters} meters</p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={detectBrowserLocation}>
                <Compass className="h-3.5 w-3.5 text-emerald-600" /> Use My Browser GPS
              </Button>
              <Button size="sm" variant="outline" onClick={applyDemoInsideLocation}>
                Demo: Inside Radius
              </Button>
              <Button size="sm" variant="ghost" onClick={applyDemoOutsideLocation}>
                Demo: Outside Radius
              </Button>
            </div>

            {geoError && (
              <p className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-xs text-amber-900">
                {geoError}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600">Latitude</label>
                <input
                  type="number"
                  step="any"
                  value={lat ?? ""}
                  onChange={(e) => setLat(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600">Longitude</label>
                <input
                  type="number"
                  step="any"
                  value={lng ?? ""}
                  onChange={(e) => setLng(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                />
              </div>
            </div>

            <Button onClick={submitCheckIn} disabled={lat === null || lng === null} className="w-full">
              <MapPin className="h-4 w-4" /> Verify Distance & Record Attendance
            </Button>

            {lastCheckIn && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Haversine Result</span>
                  <StatusBadge status={lastCheckIn.status} />
                </div>
                <p>Distance: <b>{lastCheckIn.distance_meters}m</b> / {lastCheckIn.allowed_radius_meters}m allowed</p>
              </div>
            )}
          </Card>

          <Card className="p-5 lg:col-span-7 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">OpenStreetMap Event Geofence Preview</h2>
            <EventMap
              latitude={activeEvent.latitude}
              longitude={activeEvent.longitude}
              radiusMeters={activeEvent.allowed_radius_meters}
              label={activeEvent.location_name}
              volunteerLat={lat}
              volunteerLng={lng}
            />
          </Card>
        </div>
      )}
    </div>
  );
}

export function VolunteerHistoryPage() {
  const { data, loading, error } = useVolunteerDashboard();
  const guard = VolunteerLoadGuard({ loading, error, data });
  if (guard || !data) return guard;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-900">Attendance & Service History</h1>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Distance</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Check-In (UTC)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.attendance_history.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{a.event_title}</td>
                  <td className="px-4 py-3">{a.location_name}</td>
                  <td className="px-4 py-3 font-mono">{a.distance_meters} m</td>
                  <td className="px-4 py-3">{a.is_demo_location ? "Demo Coordinates" : "Browser GPS"}</td>
                  <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
                  <td className="px-4 py-3 text-slate-500 flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" /> {formatDateTime(a.check_in_time)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
