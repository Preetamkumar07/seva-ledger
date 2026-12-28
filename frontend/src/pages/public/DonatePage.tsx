import { useEffect, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  History,
  Lock,
  MapPin,
  Package,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  XCircle,
} from "lucide-react";
import { apiFetch, API_BASE } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDateTime, formatINR } from "@/lib/format";
import { Button, Card, StatusBadge, useToast } from "@/components/ui/Primitives";
import { ProtectedProofImage } from "@/components/ui/ProtectedProofImage";

interface CampaignOption {
  id: number;
  title: string;
  location: string;
  status: string;
}

interface InitiatedOrder {
  donation_code: string;
  donation_status: string;
  sandbox_order_id: string;
  payment_status: string;
  payment_method: string;
  sandbox_upi_id: string;
  sandbox_qr_url: string;
  amount: number;
  campaign_title: string;
}

interface ConfirmedResult {
  donation_code: string;
  donation_status: string;
  payment_status: string;
  sandbox_payment_ref?: string;
  receipt_number?: string;
  ledger_code?: string;
  ledger_hash?: string;
  campaign_title?: string;
  amount?: number;
  message?: string;
}

interface ItemDonationConfirmation {
  donation_code: string;
  donor_name: string;
  donor_email: string;
  campaign_title: string;
  category: string;
  item_name: string;
  quantity: number;
  unit: string;
  condition: string;
  donation_method: string;
  status: string;
  created_at: string;
}

interface HistoryRow {
  type: "MONEY" | "ITEM";
  donation_code: string;
  title: string;
  detail: string;
  status: string;
  delivery_status?: string;
  has_verified_proof?: boolean;
  created_at: string;
}

interface ItemJourneyStep {
  step: number;
  title: string;
  completed: boolean;
  timestamp: string | null;
  detail: string;
}

interface ItemDonationJourney {
  donation_code: string;
  item_name: string;
  category: string;
  quantity: number;
  accepted_quantity: number | null;
  unit: string;
  campaign_title: string;
  donation_status: string;
  delivery_status: string;
  status_message: string;
  is_verified: boolean;
  timeline: ItemJourneyStep[];
  verified_delivery: {
    proof_code: string;
    item_name: string;
    delivered_quantity: number;
    unit: string;
    delivery_date: string | null;
    beneficiary_reference: string;
    volunteer_name: string;
    delivery_status: string;
    proof_type: string;
    delivery_description: string;
    admin_remarks: string;
    image_url: string;
  } | null;
}

const ITEM_CATEGORIES = [
  "Clothes and Dresses",
  "Food Grains and Ration",
  "Cooking Essentials",
  "Books and Stationery",
  "Household Items",
  "Other Useful Items",
];

const CATEGORY_SUGGESTIONS: Record<string, { items: string[]; defaultUnit: string }> = {
  "Clothes and Dresses": { items: ["Shirts", "Sarees", "Dresses", "Winter Jackets", "Blankets"], defaultUnit: "pieces" },
  "Food Grains and Ration": { items: ["Rice", "Wheat", "Maize", "Ragi", "Dal"], defaultUnit: "kg" },
  "Cooking Essentials": { items: ["Oil", "Ghee", "Spices", "Sugar", "Salt"], defaultUnit: "litres" },
  "Books and Stationery": { items: ["Books", "Notebooks", "School Bags", "Geometry Kits"], defaultUnit: "pieces" },
  "Household Items": { items: ["Utensils", "Mats", "Solar Lamps", "Water Buckets"], defaultUnit: "pieces" },
  "Other Useful Items": { items: ["Bags", "Furniture", "First-Aid Kits", "Hygiene Packs"], defaultUnit: "pieces" },
};

export default function DonatePage() {
  const [params] = useSearchParams();
  const location = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();

  const [donationType, setDonationType] = useState<"MONEY" | "ITEM">(
    params.get("type") === "item" ? "ITEM" : "MONEY"
  );
  const [campaigns, setCampaigns] = useState<CampaignOption[]>([]);
  const [campaignId, setCampaignId] = useState<string>(params.get("campaign") || "");

  // Money donation state (unchanged)
  const [amount, setAmount] = useState<string>("2500");
  const [donorName, setDonorName] = useState(user?.full_name || "");
  const [donorEmail, setDonorEmail] = useState(user?.email || "");
  const [donorPhone, setDonorPhone] = useState(user?.phone || "");
  const [donorCity, setDonorCity] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("UPI_SIM");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [pendingOrder, setPendingOrder] = useState<InitiatedOrder | null>(null);
  const [confirmed, setConfirmed] = useState<ConfirmedResult | null>(null);
  const [sandboxUtr, setSandboxUtr] = useState("");
  const [copiedUpi, setCopiedUpi] = useState(false);

  // Item donation state
  const [itemCategory, setItemCategory] = useState<string>(ITEM_CATEGORIES[0]);
  const [itemName, setItemName] = useState<string>("");
  const [itemQuantity, setItemQuantity] = useState<string>("10");
  const [itemUnit, setItemUnit] = useState<string>("pieces");
  const [itemCondition, setItemCondition] = useState<"New" | "Good Condition">("New");
  const [itemNotes, setItemNotes] = useState<string>("");
  const [itemMethod, setItemMethod] = useState<"DROP_OFF" | "PICKUP">("DROP_OFF");
  const [pickupAddress, setPickupAddress] = useState<string>("");
  const [pickupContact, setPickupContact] = useState<string>("");
  const [itemConfirmed, setItemConfirmed] = useState<ItemDonationConfirmation | null>(null);

  // Donor Donation History & "Where Did My Donation Go?" Delivery Journey state
  const [historyEmail, setHistoryEmail] = useState<string>(user?.email || "");
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [selectedItemCode, setSelectedItemCode] = useState<string>(params.get("track_item") || "");
  const [journey, setJourney] = useState<ItemDonationJourney | null>(null);
  const [journeyLoading, setJourneyLoading] = useState(false);

  const loadItemJourney = (code: string) => {
    if (!code) return;
    setSelectedItemCode(code);
    setJourneyLoading(true);
    apiFetch<ItemDonationJourney>(`/public/item-donations/${encodeURIComponent(code)}/journey`)
      .then(setJourney)
      .catch(() => setJourney(null))
      .finally(() => setJourneyLoading(false));
  };

  const loadHistory = (emailOverride?: string) => {
    const emailToQuery = (emailOverride ?? historyEmail ?? user?.email ?? "").trim();
    if (!emailToQuery && !user) return;
    const qs = emailToQuery ? `?email=${encodeURIComponent(emailToQuery)}` : "";
    apiFetch<{ email: string | null; items: HistoryRow[] }>(`/public/donations/history${qs}`)
      .then((res) => {
        setHistory(res.items);
        const requested = params.get("track_item");
        if (requested) {
          loadItemJourney(requested);
        } else {
          const firstItem = res.items.find((r) => r.type === "ITEM");
          if (firstItem && !selectedItemCode) {
            loadItemJourney(firstItem.donation_code);
          }
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    apiFetch<{ items: CampaignOption[] }>("/public/campaigns?status_filter=ACTIVE").then((res) => {
      setCampaigns(res.items);
      if (!campaignId && res.items.length > 0) {
        setCampaignId(String(res.items[0].id));
      }
    });
    const trackedCode = params.get("track_item");
    if (trackedCode) {
      loadItemJourney(trackedCode);
    }
  }, []);

  useEffect(() => {
    if (location.hash === "#history") {
      setTimeout(() => {
        document.getElementById("history")?.scrollIntoView({ behavior: "smooth" });
      }, 120);
    }
  }, [location.hash]);

  useEffect(() => {
    if (user) {
      if (!donorName) setDonorName(user.full_name);
      if (!donorEmail) setDonorEmail(user.email);
      if (!donorPhone && user.phone) setDonorPhone(user.phone);
      if (!historyEmail) setHistoryEmail(user.email);
      loadHistory(user.email);
    }
  }, [user]);

  const handleCategoryChange = (nextCat: string) => {
    setItemCategory(nextCat);
    const meta = CATEGORY_SUGGESTIONS[nextCat];
    if (meta) setItemUnit(meta.defaultUnit);
  };

  // Money donation submission (preserved)
  const handleInitiate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const order = await apiFetch<InitiatedOrder>("/public/donations", {
        method: "POST",
        body: JSON.stringify({
          campaign_id: Number(campaignId),
          amount: Number(amount),
          donor_name: donorName,
          donor_email: donorEmail,
          donor_phone: donorPhone,
          donor_city: donorCity,
          is_anonymous: isAnonymous,
          payment_method: paymentMethod,
          message,
        }),
      });
      setPendingOrder(order);
      toast({
        title: "Sandbox Payment Order Created",
        description: `Order ${order.sandbox_order_id} is awaiting sandbox authorization.`,
        variant: "info",
      });
    } catch (err: any) {
      toast({ title: "Donation Error", description: err.message, variant: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSandboxConfirm = async (outcome: "SUCCESS" | "FAIL") => {
    if (!pendingOrder) return;
    setSubmitting(true);
    try {
      const res = await apiFetch<ConfirmedResult>("/public/payments/sandbox/confirm", {
        method: "POST",
        body: JSON.stringify({
          sandbox_order_id: pendingOrder.sandbox_order_id,
          outcome,
          sandbox_utr: sandboxUtr.trim() || undefined,
        }),
      });
      setConfirmed(res);
      setPendingOrder(null);
      setSandboxUtr("");
      if (donorEmail) {
        setHistoryEmail(donorEmail);
        loadHistory(donorEmail);
      }
      toast({
        title: outcome === "SUCCESS" ? "Sandbox Donation Verified" : "Sandbox Payment Declined",
        description: `Donation ID: ${res.donation_code}`,
        variant: outcome === "SUCCESS" ? "success" : "error",
      });
    } catch (err: any) {
      toast({ title: "Confirmation Error", description: err.message, variant: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  // Physical Item donation submission
  const handleItemSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<ItemDonationConfirmation>("/public/item-donations", {
        method: "POST",
        body: JSON.stringify({
          campaign_id: campaignId ? Number(campaignId) : null,
          donor_name: donorName,
          donor_email: donorEmail,
          donor_phone: donorPhone || pickupContact,
          category: itemCategory,
          item_name: itemName,
          quantity: Number(itemQuantity),
          unit: itemUnit,
          condition: itemCondition,
          notes: itemNotes,
          donation_method: itemMethod,
          pickup_address: itemMethod === "PICKUP" ? pickupAddress : "",
          pickup_contact: itemMethod === "PICKUP" ? pickupContact : "",
        }),
      });
      setItemConfirmed(res);
      setHistoryEmail(res.donor_email);
      loadHistory(res.donor_email);
      loadItemJourney(res.donation_code);
      toast({
        title: "Item Donation Submitted",
        description: `Donation ID ${res.donation_code} recorded for NGO review.`,
        variant: "success",
      });
    } catch (err: any) {
      toast({ title: "Submission Error", description: err.message, variant: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  const resetItemForm = () => {
    setItemConfirmed(null);
    setItemName("");
    setItemNotes("");
    setPickupAddress("");
  };

  const suggestions = CATEGORY_SUGGESTIONS[itemCategory]?.items || [];

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900 sm:text-3xl">Donate to SEVA-LEDGER</h1>
        <p className="mt-1 text-sm text-slate-600">
          Contribute funds via verified sandbox checkout or donate essential physical relief items directly to our NGO team.
        </p>
      </div>

      {/* Step 0: Donation Type Selection (unless mid-confirmation) */}
      {!pendingOrder && !confirmed && !itemConfirmed && (
        <Card className="p-5 sm:p-6">
          <h2 className="text-sm font-bold text-navy-900">What Would You Like to Donate?</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setDonationType("MONEY")}
              className={`flex items-center gap-3.5 rounded-xl border p-4 text-left transition-all ${
                donationType === "MONEY"
                  ? "border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20"
                  : "border-slate-200 bg-white hover:bg-slate-50"
              }`}
            >
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                  donationType === "MONEY" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                <Banknote className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">Money Donation</p>
                <p className="text-xs text-slate-500">Sandbox UPI QR, card, or netbanking</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setDonationType("ITEM")}
              className={`flex items-center gap-3.5 rounded-xl border p-4 text-left transition-all ${
                donationType === "ITEM"
                  ? "border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20"
                  : "border-slate-200 bg-white hover:bg-slate-50"
              }`}
            >
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                  donationType === "ITEM" ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                <Package className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">Item Donation</p>
                <p className="text-xs text-slate-500">Clothes, food grains, books & essentials</p>
              </div>
            </button>
          </div>
        </Card>
      )}

      {/* Money Donation Flow (preserved unchanged) */}
      {donationType === "MONEY" && (
        <>
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <b>Educational Sandbox Mode:</b> Do NOT enter real bank cards, UPI PINs, or real financial credentials.
              Payments stay <code>INITIATED</code> until explicitly confirmed in the sandbox gateway step below.
            </div>
          </div>

          {confirmed ? (
            <Card className="p-6 sm:p-8">
              <div className="flex items-center gap-3">
                {confirmed.donation_status === "VERIFIED" ? (
                  <CheckCircle2 className="h-8 w-8 text-emerald-600" />
                ) : (
                  <XCircle className="h-8 w-8 text-rose-600" />
                )}
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {confirmed.donation_status === "VERIFIED"
                      ? "Donation Verified & Recorded on Audit Ledger"
                      : "Sandbox Payment Failed"}
                  </h2>
                  <p className="text-sm text-slate-600">
                    Unique Donation ID: <strong className="font-mono text-slate-900">{confirmed.donation_code}</strong>
                  </p>
                </div>
              </div>

              {confirmed.donation_status === "VERIFIED" && (
                <div className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 text-xs">
                  <div>
                    <span className="text-slate-500">Campaign:</span>{" "}
                    <strong className="text-slate-900">{confirmed.campaign_title}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Amount:</span>{" "}
                    <strong className="text-emerald-700">{formatINR(confirmed.amount)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Demo Receipt #:</span>{" "}
                    <strong className="font-mono">{confirmed.receipt_number}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Ledger Code:</span>{" "}
                    <strong className="font-mono">{confirmed.ledger_code}</strong>
                  </div>
                  <div className="sm:col-span-2 break-all">
                    <span className="text-slate-500">SHA-256 Hash:</span>{" "}
                    <code className="text-[11px] text-slate-700">{confirmed.ledger_hash}</code>
                  </div>
                </div>
              )}

              <div className="mt-6 flex flex-wrap gap-3">
                <Link to={`/track-donation?id=${confirmed.donation_code}`}>
                  <Button>Track Donation Timeline</Button>
                </Link>
                {confirmed.donation_status === "VERIFIED" && (
                  <a
                    href={`${API_BASE}/public/donations/${confirmed.donation_code}/receipt.pdf`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Button variant="outline">
                      <Download className="h-4 w-4" />
                      Download Demo Receipt PDF
                    </Button>
                  </a>
                )}
                <Button
                  variant="ghost"
                  onClick={() => {
                    setConfirmed(null);
                  }}
                >
                  Make Another Demo Contribution
                </Button>
              </div>
            </Card>
          ) : pendingOrder ? (
            <Card className="p-6 sm:p-8 border-emerald-200">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <CreditCard className="h-5 w-5 text-emerald-600" />
                  <div>
                    <h2 className="text-lg font-bold text-navy-900">SEVA Sandbox Payment Gateway</h2>
                    <p className="text-xs text-slate-500">
                      Mode: <span className="font-mono font-semibold">{pendingOrder.payment_method}</span> (Simulated Checkout)
                    </p>
                  </div>
                </div>
                <StatusBadge status={pendingOrder.payment_status} />
              </div>

              <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-12 items-center">
                <div className="md:col-span-5 flex flex-col items-center rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-center">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                    <QrCode className="h-4 w-4" />
                    Sandbox Demo UPI QR
                  </div>
                  <img
                    src={`${API_BASE}${pendingOrder.sandbox_qr_url}`}
                    alt={`Sandbox QR for ${pendingOrder.sandbox_order_id}`}
                    className="mt-3 h-44 w-44 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
                  />
                  <div className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="text-left min-w-0">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">Sandbox UPI ID</p>
                      <p className="font-mono font-semibold text-slate-900 truncate">{pendingOrder.sandbox_upi_id}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(pendingOrder.sandbox_upi_id);
                        setCopiedUpi(true);
                        setTimeout(() => setCopiedUpi(false), 2000);
                      }}
                      className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedUpi ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      {copiedUpi ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <p className="mt-2 text-[10px] text-amber-800">
                    Demo QR only — do not transfer real money from a live banking app.
                  </p>
                </div>

                <div className="md:col-span-7 space-y-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-sm">
                    <p>
                      <span className="text-slate-500">Sandbox Order ID:</span>{" "}
                      <strong className="font-mono">{pendingOrder.sandbox_order_id}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Donation Tracking ID:</span>{" "}
                      <strong className="font-mono">{pendingOrder.donation_code}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Campaign:</span> <strong>{pendingOrder.campaign_title}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">Payable Amount:</span>{" "}
                      <strong className="text-xl text-emerald-700">{formatINR(pendingOrder.amount)}</strong>
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Simulated Sandbox Reference / UTR (Optional)
                    </label>
                    <input
                      value={sandboxUtr}
                      onChange={(e) => setSandboxUtr(e.target.value)}
                      placeholder="e.g. SBX-UTR-904218 (auto-generated if blank)"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
                    />
                  </div>

                  <div className="flex flex-wrap gap-3 pt-1">
                    <Button onClick={() => handleSandboxConfirm("SUCCESS")} disabled={submitting}>
                      <Lock className="h-4 w-4" />
                      {submitting ? "Verifying Payment..." : "Complete & Verify Sandbox Payment"}
                    </Button>
                    <Button variant="danger" onClick={() => handleSandboxConfirm("FAIL")} disabled={submitting}>
                      Simulate Payment Failure
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          ) : (
            <Card className="p-6 sm:p-8">
              <form onSubmit={handleInitiate} className="space-y-5">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Select Campaign
                  </label>
                  <select
                    value={campaignId}
                    onChange={(e) => setCampaignId(e.target.value)}
                    required
                    className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    {campaigns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.location})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Contribution Amount (INR)
                  </label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {[500, 1500, 2500, 5000, 10000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAmount(String(preset))}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                          amount === String(preset)
                            ? "border-emerald-600 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {formatINR(preset)}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={10}
                    max={10000000}
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="mt-2.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Full Name</label>
                    <input
                      required
                      value={donorName}
                      onChange={(e) => setDonorName(e.target.value)}
                      placeholder="e.g. Rohan Deshmukh"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Email Address</label>
                    <input
                      type="email"
                      required
                      value={donorEmail}
                      onChange={(e) => setDonorEmail(e.target.value)}
                      placeholder="donor@example.org"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Phone (Optional)</label>
                    <input
                      value={donorPhone}
                      onChange={(e) => setDonorPhone(e.target.value)}
                      placeholder="+91-98XXXXXXXX"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">City (Optional)</label>
                    <input
                      value={donorCity}
                      onChange={(e) => setDonorCity(e.target.value)}
                      placeholder="Mumbai / Pune"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 items-center">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Sandbox Payment Mode</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    >
                      <option value="UPI_SIM">Simulated UPI</option>
                      <option value="CARD_SIM">Simulated Debit/Credit Card</option>
                      <option value="NETBANKING_SIM">Simulated NetBanking</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-2.5 pt-4 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isAnonymous}
                      onChange={(e) => setIsAnonymous(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                    />
                    Make my contribution anonymous on public ledgers
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Note (Optional)</label>
                  <input
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Message for the field team"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <Button type="submit" size="lg" disabled={submitting} className="w-full sm:w-auto">
                  Proceed to Sandbox Gateway
                </Button>
              </form>
            </Card>
          )}
        </>
      )}

      {/* Physical Item Donation Flow */}
      {donationType === "ITEM" && (
        <>
          {itemConfirmed ? (
            <Card className="p-6 sm:p-8 border-emerald-200">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="h-8 w-8 text-emerald-600" />
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Item Donation Submitted Successfully</h2>
                  <p className="text-sm text-slate-600">
                    Unique Donation ID:{" "}
                    <strong className="font-mono text-slate-900">{itemConfirmed.donation_code}</strong>
                  </p>
                </div>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 text-xs">
                <div>
                  <span className="text-slate-500">Category:</span>{" "}
                  <strong className="text-slate-900">{itemConfirmed.category}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Item & Quantity:</span>{" "}
                  <strong className="text-emerald-700">
                    {itemConfirmed.quantity} {itemConfirmed.unit} · {itemConfirmed.item_name}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Condition:</span>{" "}
                  <strong className="text-slate-900">{itemConfirmed.condition}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Donation Method:</span>{" "}
                  <strong className="text-slate-900">
                    {itemConfirmed.donation_method === "PICKUP" ? "Request Pickup" : "Drop off at NGO"}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Campaign:</span>{" "}
                  <strong className="text-slate-900">{itemConfirmed.campaign_title}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Status:</span> <StatusBadge status={itemConfirmed.status} />
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <Button onClick={resetItemForm}>Donate Another Item</Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    resetItemForm();
                    setDonationType("MONEY");
                  }}
                >
                  Switch to Money Donation
                </Button>
              </div>
            </Card>
          ) : (
            <Card className="p-6 sm:p-8">
              <form onSubmit={handleItemSubmit} className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Select Donation Category</label>
                    <select
                      value={itemCategory}
                      onChange={(e) => handleCategoryChange(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                    >
                      {ITEM_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Support Campaign (Optional)
                    </label>
                    <select
                      value={campaignId}
                      onChange={(e) => setCampaignId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                    >
                      <option value="">General NGO Relief Pool</option>
                      {campaigns.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Select or Enter Item Name</label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {suggestions.map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => setItemName(sug)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                          itemName.toLowerCase() === sug.toLowerCase()
                            ? "border-emerald-600 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                  <input
                    required
                    minLength={2}
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="e.g. Rice, Shirts, Cooking Oil, School Books"
                    className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Quantity</label>
                    <input
                      type="number"
                      step="any"
                      min={0.5}
                      required
                      value={itemQuantity}
                      onChange={(e) => setItemQuantity(e.target.value)}
                      placeholder="10"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Unit</label>
                    <select
                      value={itemUnit}
                      onChange={(e) => setItemUnit(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      <option value="pieces">pieces</option>
                      <option value="kg">kg</option>
                      <option value="litres">litres</option>
                      <option value="packs">packs</option>
                      <option value="boxes">boxes</option>
                      <option value="sets">sets</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Condition</label>
                    <select
                      value={itemCondition}
                      onChange={(e) => setItemCondition(e.target.value as "New" | "Good Condition")}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      <option value="New">New</option>
                      <option value="Good Condition">Good Condition</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Full Name</label>
                    <input
                      required
                      value={donorName}
                      onChange={(e) => setDonorName(e.target.value)}
                      placeholder="Your full name"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Email Address</label>
                    <input
                      type="email"
                      required
                      value={donorEmail}
                      onChange={(e) => setDonorEmail(e.target.value)}
                      placeholder="donor@example.org"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Phone Number</label>
                    <input
                      value={donorPhone}
                      onChange={(e) => {
                        setDonorPhone(e.target.value);
                        if (!pickupContact) setPickupContact(e.target.value);
                      }}
                      placeholder="+91-98XXXXXXXX"
                      className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Donation Method</label>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setItemMethod("DROP_OFF")}
                      className={`rounded-lg border px-4 py-2.5 text-left text-sm font-medium transition-colors ${
                        itemMethod === "DROP_OFF"
                          ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      Drop off at NGO
                    </button>
                    <button
                      type="button"
                      onClick={() => setItemMethod("PICKUP")}
                      className={`rounded-lg border px-4 py-2.5 text-left text-sm font-medium transition-colors ${
                        itemMethod === "PICKUP"
                          ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      Request pickup
                    </button>
                  </div>
                </div>

                {itemMethod === "PICKUP" && (
                  <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Pickup Address</label>
                      <input
                        required
                        value={pickupAddress}
                        onChange={(e) => setPickupAddress(e.target.value)}
                        placeholder="House/Flat, Street, Locality, City"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Pickup Contact Details</label>
                      <input
                        required
                        value={pickupContact}
                        onChange={(e) => setPickupContact(e.target.value)}
                        placeholder="+91-98XXXXXXXX"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Additional Note (Optional)</label>
                  <textarea
                    rows={2}
                    value={itemNotes}
                    onChange={(e) => setItemNotes(e.target.value)}
                    placeholder="Short description (sizes, expiry note, or preferred drop-off time)"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <Button type="submit" size="lg" disabled={submitting} className="w-full sm:w-auto">
                  {submitting ? "Submitting..." : "SUBMIT DONATION"}
                </Button>
              </form>
            </Card>
          )}
        </>
      )}

      {/* Donor Donation History & Delivery Proof Journey */}
      <Card className="p-6" >
        <div id="history" className="scroll-mt-24 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">Your Donation History</h2>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadHistory();
            }}
            className="flex gap-2"
          >
            <input
              type="email"
              value={historyEmail}
              onChange={(e) => setHistoryEmail(e.target.value)}
              placeholder="Lookup by donor email..."
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
            />
            <Button type="submit" variant="outline" size="sm">
              View History
            </Button>
          </form>
        </div>

        {history.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">
            Submit a money or item donation (or enter your donor email above) to view your contribution history.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 uppercase">
                <tr>
                  <th className="py-2 pr-3">Donation ID</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Campaign / Item</th>
                  <th className="py-2 pr-3">Details</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 text-right">Journey</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((row) => {
                  const isSelected = row.type === "ITEM" && selectedItemCode === row.donation_code;
                  return (
                    <tr
                      key={row.donation_code}
                      className={isSelected ? "bg-emerald-50/60" : "hover:bg-slate-50/70"}
                    >
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">{row.donation_code}</td>
                      <td className="py-2.5 pr-3">
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {row.type}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{row.title}</td>
                      <td className="py-2.5 pr-3 text-slate-600">{row.detail}</td>
                      <td className="py-2.5 pr-3">
                        <StatusBadge status={row.type === "ITEM" && row.delivery_status ? row.delivery_status : row.status} />
                      </td>
                      <td className="py-2.5 pr-3 text-slate-500">{formatDateTime(row.created_at)}</td>
                      <td className="py-2.5 text-right">
                        {row.type === "ITEM" ? (
                          <Button
                            size="sm"
                            variant={isSelected ? "primary" : "outline"}
                            onClick={() => loadItemJourney(row.donation_code)}
                          >
                            Where Did It Go?
                          </Button>
                        ) : (
                          <Link to={`/track-donation?id=${row.donation_code}`}>
                            <Button size="sm" variant="ghost">Track</Button>
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* "Where Did My Donation Go?" Section */}
      {(journeyLoading || journey) && (
        <Card className="p-6 border-emerald-200">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                Where Did My Donation Go?
              </p>
              <h3 className="mt-0.5 text-lg font-bold text-navy-900">
                {journey ? `${journey.item_name} (${journey.donation_code})` : "Loading delivery journey..."}
              </h3>
              {journey && (
                <p className="text-xs text-slate-500">
                  {journey.category} · {journey.accepted_quantity ?? journey.quantity} {journey.unit} · {journey.campaign_title}
                </p>
              )}
            </div>
            {journey && <StatusBadge status={journey.delivery_status} />}
          </div>

          {journeyLoading ? (
            <p className="py-6 text-xs text-slate-500">Loading verified delivery timeline...</p>
          ) : journey ? (
            <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* 8-Stage Delivery Timeline */}
              <div className="lg:col-span-6 space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  8-Stage Delivery Journey
                </h4>
                <div className="space-y-3.5">
                  {journey.timeline.map((step) => (
                    <div key={step.step} className="flex items-start gap-3">
                      <div
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                          step.completed
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-slate-300 bg-white text-slate-400"
                        }`}
                      >
                        {step.completed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3 w-3" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900">
                            {step.step}. {step.title}
                          </p>
                          <span className="text-[10px] text-slate-500">
                            {step.timestamp ? formatDateTime(step.timestamp) : "Pending"}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600">{step.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Verified Proof Photo & Delivery Summary (or Processing Notice) */}
              <div className="lg:col-span-6 space-y-4">
                {journey.is_verified && journey.verified_delivery ? (
                  <>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
                      <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-bold text-emerald-900">
                          Your donated items have successfully reached their beneficiary!
                        </p>
                        <p className="mt-0.5 text-xs text-emerald-800">
                          Admin-verified delivery proof ({journey.verified_delivery.proof_code}).
                        </p>
                      </div>
                    </div>

                    {user ? (
                      <div className="space-y-2">
                        <ProtectedProofImage
                          apiPath={journey.verified_delivery.image_url}
                          alt={`Verified delivery proof for ${journey.donation_code}`}
                          className="w-full max-h-72 rounded-xl border border-emerald-200 object-cover bg-slate-50 shadow-sm"
                        />
                        <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <Lock className="h-3.5 w-3.5 text-emerald-600" />
                          Protected delivery photograph accessible only to the donating account and authorized NGO administrators.
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
                        <p className="font-semibold flex items-center gap-1.5">
                          <Lock className="h-4 w-4 text-amber-700" />
                          Sign in to view your private verified delivery photograph
                        </p>
                        <p>
                          To protect beneficiary privacy, delivery photographs are never publicly exposed. Sign in with{" "}
                          <b>{historyEmail}</b> to view your verified photograph.
                        </p>
                        <Link to="/login">
                          <Button size="sm" variant="outline">Sign in as Donor</Button>
                        </Link>
                      </div>
                    )}

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <span className="text-slate-500">Item Donated:</span>{" "}
                        <strong className="text-slate-900">{journey.verified_delivery.item_name}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Quantity Delivered:</span>{" "}
                        <strong className="text-emerald-700">
                          {journey.verified_delivery.delivered_quantity} {journey.verified_delivery.unit}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Delivery Date:</span>{" "}
                        <strong className="text-slate-900">
                          {journey.verified_delivery.delivery_date
                            ? formatDateTime(journey.verified_delivery.delivery_date)
                            : "—"}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Confirmation Status:</span>{" "}
                        <StatusBadge status={journey.verified_delivery.delivery_status} />
                      </div>
                      <div className="sm:col-span-2 flex items-start gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>
                          <span className="text-slate-500">Beneficiary Reference (Privacy Masked):</span>{" "}
                          <strong className="font-mono text-slate-900">
                            {journey.verified_delivery.beneficiary_reference}
                          </strong>
                        </span>
                      </div>
                      <div className="sm:col-span-2 flex items-start gap-1.5">
                        <UserCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>
                          <span className="text-slate-500">Delivered by Volunteer:</span>{" "}
                          <strong className="text-slate-900">{journey.verified_delivery.volunteer_name}</strong>
                        </span>
                      </div>
                      {journey.verified_delivery.delivery_description && (
                        <div className="sm:col-span-2 text-slate-600 border-t border-slate-200 pt-2">
                          <b>Field Note:</b> {journey.verified_delivery.delivery_description}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center space-y-3">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                      <ShieldCheck className="h-6 w-6" />
                    </div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Delivery Verification Pending
                    </h4>
                    <p className="text-xs text-slate-600 max-w-md mx-auto">
                      {journey.status_message}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Unverified field photographs are withheld until an NGO administrator verifies delivery quantity and beneficiary consent.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </Card>
      )}
    </div>
  );
}
