import { useEffect, useState } from "react";
import { AlertTriangle, Cpu, Plus, QrCode, ScanLine, SlidersHorizontal } from "lucide-react";
import { apiFetch, fetchProtectedBlobUrl } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { Button, Card, Modal, StatusBadge, useToast } from "@/components/ui/Primitives";

export function InventoryItemsPage() {
  const { toast } = useToast();
  const [items, setItems] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Medical");
  const [unit, setUnit] = useState("kits");
  const [threshold, setThreshold] = useState("20");

  const load = () => apiFetch<{ items: any[] }>("/inventory/items").then((r) => setItems(r.items));
  useEffect(() => { load(); }, []);

  const createItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/inventory/items", {
        method: "POST",
        body: JSON.stringify({ sku, name, category, unit, reorder_threshold: Number(threshold) }),
      });
      toast({ title: "Catalog Item Added", variant: "success" });
      setOpen(false);
      setSku("");
      setName("");
      load();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Inventory Items Catalog</h1>
          <p className="text-xs text-slate-500">Usable stock excludes expired batches automatically.</p>
        </div>
        <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add Item</Button>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Item Name</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Usable Stock</th>
                <th className="px-4 py-3">Threshold</th>
                <th className="px-4 py-3">Batches</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((it) => (
                <tr key={it.id}>
                  <td className="px-4 py-3 font-mono">{it.sku}</td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{it.name}</td>
                  <td className="px-4 py-3">{it.category}</td>
                  <td className="px-4 py-3 font-bold">{it.usable_quantity} {it.unit}</td>
                  <td className="px-4 py-3">{it.reorder_threshold} {it.unit}</td>
                  <td className="px-4 py-3">{it.batch_count}</td>
                  <td className="px-4 py-3"><StatusBadge status={it.is_low_stock ? "LOW" : "AVAILABLE"} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Add Inventory Catalog Item">
        <form onSubmit={createItem} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold">SKU Code</label>
              <input required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="SKU-MED-010" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Category</label>
              <input required value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold">Item Name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold">Unit</label>
              <input required value={unit} onChange={(e) => setUnit(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Reorder Threshold</label>
              <input type="number" min={0} required value={threshold} onChange={(e) => setThreshold(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <Button type="submit">Save Item</Button>
        </form>
      </Modal>
    </div>
  );
}

export function InventoryAddBatchPage() {
  const { toast } = useToast();
  const [items, setItems] = useState<any[]>([]);
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState("50");
  const [expiryDate, setExpiryDate] = useState("");
  const [location, setLocation] = useState("Pune Central Store");

  useEffect(() => {
    apiFetch<{ items: any[] }>("/inventory/items").then((r) => {
      setItems(r.items);
      if (r.items.length > 0) setItemId(String(r.items[0].id));
    });
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ batch_code: string; qr_payload: string }>("/inventory/batches", {
        method: "POST",
        body: JSON.stringify({
          item_id: Number(itemId),
          quantity_initial: Number(quantity),
          expiry_date: expiryDate ? new Date(expiryDate).toISOString() : null,
          storage_location: location,
        }),
      });
      toast({ title: `Batch ${res.batch_code} Created`, description: `QR: ${res.qr_payload}`, variant: "success" });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Intake Stock Batch</h1>
        <p className="text-xs text-slate-500">Generates a traceable Batch ID, QR payload, and SHA-256 ledger entry.</p>
      </div>
      <Card className="p-6">
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Inventory Item</label>
            <select value={itemId} onChange={(e) => setItemId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
              {items.map((it) => <option key={it.id} value={it.id}>{it.name} ({it.sku})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Quantity Received</label>
              <input type="number" min={1} required value={quantity} onChange={(e) => setQuantity(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Expiry Date (blank if non-perishable)</label>
              <input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Storage Location</label>
            <input required value={location} onChange={(e) => setLocation(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <Button type="submit"><Plus className="h-4 w-4" /> Receive Batch & Generate QR</Button>
        </form>
      </Card>
    </div>
  );
}

export function InventoryBatchesPage() {
  const { toast } = useToast();
  const [batches, setBatches] = useState<any[]>([]);
  const [qrBatch, setQrBatch] = useState<any>(null);
  const [qrBlobUrl, setQrBlobUrl] = useState<string | null>(null);
  const [scanInput, setScanInput] = useState("");
  const [scanResult, setScanResult] = useState<any>(null);

  const load = () => apiFetch<{ items: any[] }>("/inventory/batches").then((r) => setBatches(r.items));
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!qrBatch) {
      setQrBlobUrl(null);
      return;
    }
    let active = true;
    let createdUrl: string | null = null;
    fetchProtectedBlobUrl(`/inventory/batches/${qrBatch.id}/qr.png`)
      .then((url) => {
        createdUrl = url;
        if (active) setQrBlobUrl(url);
        else URL.revokeObjectURL(url);
      })
      .catch(() => {
        if (active) setQrBlobUrl(null);
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [qrBatch]);

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch(`/inventory/batches/scan/${encodeURIComponent(scanInput)}`);
      setScanResult(res);
    } catch (err: any) {
      setScanResult(null);
      toast({ title: "Scan Lookup Failed", description: err.message, variant: "error" });
    }
  };

  const handleAdjust = async (batchId: number, delta: number) => {
    try {
      await apiFetch(`/inventory/batches/${batchId}/adjust`, {
        method: "POST",
        body: JSON.stringify({ delta_quantity: delta, reason: "Manual warehouse audit cycle count" }),
      });
      toast({ title: "Audited Stock Adjustment Saved", variant: "success" });
      load();
    } catch (err: any) {
      toast({ title: "Adjustment Rejected", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Batch Tracking & QR Scanner</h1>
        <p className="text-xs text-slate-500">Every batch carries a QR payload and audited movement history.</p>
      </div>

      <Card className="p-4">
        <form onSubmit={handleScan} className="flex flex-wrap gap-2 items-center">
          <ScanLine className="h-4 w-4 text-emerald-600" />
          <input
            value={scanInput}
            onChange={(e) => setScanInput(e.target.value)}
            placeholder="Scan or paste QR payload (e.g. BCH-ORS-10D or SEVA-BATCH|BCH-ORS-10D|...)"
            className="flex-1 min-w-[240px] rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono"
          />
          <Button size="sm" type="submit">Verify QR / Batch</Button>
        </form>
        {scanResult && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs flex flex-wrap justify-between gap-2">
            <span><b>{scanResult.batch_code}</b> — {scanResult.item_name} ({scanResult.storage_location})</span>
            <span>Available: <b>{scanResult.quantity_available} {scanResult.unit}</b> · Status: <b>{scanResult.status}</b></span>
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Batch ID</th>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Available / Initial</th>
                <th className="px-4 py-3">Expiry Date</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">QR & Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batches.map((b) => (
                <tr key={b.id}>
                  <td className="px-4 py-3 font-mono font-semibold">{b.batch_code}</td>
                  <td className="px-4 py-3">{b.item_name}</td>
                  <td className="px-4 py-3 font-bold">{b.quantity_available} / {b.quantity_initial} {b.unit}</td>
                  <td className="px-4 py-3">{b.expiry_date ? formatDate(b.expiry_date) : "No Expiry"}</td>
                  <td className="px-4 py-3">{b.storage_location}</td>
                  <td className="px-4 py-3"><StatusBadge status={b.status} /></td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-1.5">
                      <Button variant="outline" size="sm" onClick={() => setQrBatch(b)}>
                        <QrCode className="h-3.5 w-3.5" /> QR
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => handleAdjust(b.id, 5)} title="Add +5 audited units">
                        <SlidersHorizontal className="h-3.5 w-3.5" /> +5
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={!!qrBatch} onClose={() => setQrBatch(null)} title={`Batch QR Code: ${qrBatch?.batch_code}`}>
        {qrBatch && (
          <div className="flex flex-col items-center text-center space-y-3">
            {qrBlobUrl ? (
              <img
                src={qrBlobUrl}
                alt={qrBatch.batch_code}
                className="h-48 w-48 rounded-xl border border-slate-200 p-2"
              />
            ) : (
              <div className="h-48 w-48 rounded-xl border border-slate-200 flex items-center justify-center text-xs text-slate-400">
                Loading QR...
              </div>
            )}
            <code className="rounded bg-slate-100 px-3 py-1.5 text-xs">{qrBatch.qr_payload}</code>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function InventoryFefoPage() {
  const { toast } = useToast();
  const [items, setItems] = useState<any[]>([]);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<any[]>([]);
  const [itemId, setItemId] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [beneficiaryId, setBeneficiaryId] = useState("");
  const [qty, setQty] = useState("55");
  const [location, setLocation] = useState("Kamrup Relief Camp");
  const [preview, setPreview] = useState<any>(null);

  useEffect(() => {
    apiFetch<{ items: any[] }>("/inventory/items").then((r) => {
      setItems(r.items);
      if (r.items.length > 0) setItemId(String(r.items[0].id));
    });
    apiFetch<{ items: any[] }>("/public/campaigns").then((r) => {
      setCampaigns(r.items);
      if (r.items.length > 0) setCampaignId(String(r.items[0].id));
    });
    apiFetch<{ items: any[] }>("/admin/beneficiaries").then((r) => {
      setBeneficiaries(r.items);
      if (r.items.length > 0) setBeneficiaryId(String(r.items[0].id));
    });
  }, []);

  const runPreview = async () => {
    try {
      const res = await apiFetch(`/inventory/fefo/preview?item_id=${itemId}&requested_quantity=${qty}`, {
        method: "POST",
      });
      setPreview(res);
    } catch (err: any) {
      toast({ title: "FEFO Preview Failed", description: err.message, variant: "error" });
    }
  };

  const commitDistribution = async () => {
    try {
      const res = await apiFetch<{ distribution_code: string; allocated_quantity: number; algorithm_used: string }>(
        "/inventory/distribute",
        {
          method: "POST",
          body: JSON.stringify({
            campaign_id: Number(campaignId),
            beneficiary_id: Number(beneficiaryId),
            item_id: Number(itemId),
            requested_quantity: Number(qty),
            location,
            notes: "FEFO prioritized dispatch",
          }),
        }
      );
      toast({
        title: `Distribution ${res.distribution_code} Completed`,
        description: `Allocated ${res.allocated_quantity} units via ${res.algorithm_used}.`,
        variant: "success",
      });
      runPreview();
    } catch (err: any) {
      toast({ title: "Distribution Rejected", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">FEFO Allocation Engine (C99 ctypes + Python)</h1>
        <p className="text-xs text-slate-500">
          Excludes expired batches, sorts earliest expiry first, supports multi-batch partial splits, and prevents negative stock atomically.
        </p>
      </div>

      <Card className="p-6 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Item</label>
            <select value={itemId} onChange={(e) => setItemId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs">
              {items.map((it) => <option key={it.id} value={it.id}>{it.name} ({it.usable_quantity} {it.unit})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Requested Quantity</label>
            <input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Campaign</label>
            <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs">
              {campaigns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Beneficiary Cohort</label>
            <select value={beneficiaryId} onChange={(e) => setBeneficiaryId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs">
              {beneficiaries.map((b) => <option key={b.id} value={b.id}>{b.beneficiary_code} — {b.full_name}</option>)}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs font-semibold text-slate-700">Dispatch Location</label>
            <input value={location} onChange={(e) => setLocation(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
          </div>
          <Button variant="outline" onClick={runPreview}>
            <Cpu className="h-4 w-4 text-emerald-600" /> Simulate FEFO Plan
          </Button>
          <Button onClick={commitDistribution}>Execute Atomic Distribution</Button>
        </div>
      </Card>

      {preview && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">FEFO Batch Allocation Visualization</h2>
              <p className="text-xs text-slate-500">
                Engine: <code>{preview.algorithm_used}</code> · Allocated {preview.total_allocated} / {preview.requested_quantity} {preview.unit}
              </p>
            </div>
            <StatusBadge status={preview.is_full_allocation ? "VERIFIED" : "PENDING"} />
          </div>
          <div className="space-y-2.5">
            {preview.allocations.map((a: any, idx: number) => (
              <div key={a.batch_id} className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="inline-block rounded bg-emerald-700 px-2 py-0.5 text-[10px] font-bold text-white mr-2">
                    Priority #{idx + 1}
                  </span>
                  <strong className="font-mono">{a.batch_code}</strong> · {a.storage_location}
                  <p className="mt-1 text-slate-600">
                    Expiry: <b>{a.expiry_date ? formatDate(a.expiry_date) : "Non-Perishable"}</b>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold text-emerald-700">-{a.allocated_quantity} {preview.unit}</p>
                  <p className="text-[11px] text-slate-500">
                    {a.available_before} → {a.available_after} remaining
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

export function InventoryAlertsPage() {
  const [alerts, setAlerts] = useState<any>(null);
  useEffect(() => {
    apiFetch("/inventory/alerts").then(setAlerts);
  }, []);

  if (!alerts) return null;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-900">Expiry & Low-Stock Alerts</h1>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="p-5 border-rose-200">
          <h2 className="text-sm font-bold text-rose-700 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" /> Expired (Blocked by FEFO)
          </h2>
          <div className="mt-3 space-y-2">
            {alerts.expired_batches.map((b: any) => (
              <div key={b.id} className="rounded-lg bg-rose-50 p-3 text-xs">
                <p className="font-bold">{b.item_name} ({b.batch_code})</p>
                <p className="text-rose-700">{b.quantity_available} {b.unit} · Expired {formatDate(b.expiry_date)}</p>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 border-amber-200">
          <h2 className="text-sm font-bold text-amber-700">Expiring Within 30 Days</h2>
          <div className="mt-3 space-y-2">
            {alerts.expiring_soon_batches.map((b: any) => (
              <div key={b.id} className="rounded-lg bg-amber-50 p-3 text-xs">
                <p className="font-bold">{b.item_name} ({b.batch_code})</p>
                <p className="text-amber-800">{b.quantity_available} {b.unit} · {b.days_remaining}d remaining</p>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 border-orange-200">
          <h2 className="text-sm font-bold text-orange-700">Low Stock Items</h2>
          <div className="mt-3 space-y-2">
            {alerts.low_stock_items.map((it: any) => (
              <div key={it.id} className="rounded-lg bg-orange-50 p-3 text-xs">
                <p className="font-bold">{it.name} ({it.sku})</p>
                <p className="text-orange-800">{it.available} {it.unit} available (threshold {it.reorder_threshold})</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function InventoryDistributionsPage() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => {
    apiFetch<{ items: any[] }>("/inventory/distributions").then((r) => setRows(r.items));
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-900">Distribution History</h1>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Distribution ID</th>
                <th className="px-4 py-3">Campaign & Cohort</th>
                <th className="px-4 py-3">Item & Qty</th>
                <th className="px-4 py-3">Batches Consumed (FEFO)</th>
                <th className="px-4 py-3">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-mono font-semibold">{r.distribution_code}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{r.campaign_title}</p>
                    <p className="text-[11px] text-emerald-700 font-mono">{r.beneficiary_code} · {r.location}</p>
                  </td>
                  <td className="px-4 py-3 font-bold">{r.allocated_quantity} {r.unit} · {r.item_name}</td>
                  <td className="px-4 py-3">
                    {r.batches_used.map((b: any, i: number) => (
                      <div key={i} className="font-mono text-[11px]">
                        {b.batch_code}: {b.allocated_quantity} ({b.algorithm_used})
                      </div>
                    ))}
                  </td>
                  <td className="px-4 py-3 text-slate-500">{formatDateTime(r.distributed_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
