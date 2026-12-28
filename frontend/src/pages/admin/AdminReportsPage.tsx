import { Download, FileText, ShieldAlert } from "lucide-react";
import { downloadProtectedFile } from "@/lib/api";
import { Button, Card, useToast } from "@/components/ui/Primitives";

const REPORTS = [
  { key: "donations", title: "Donations Audit Report", desc: "Complete record of verified and pending contributions with source labels." },
  { key: "expenses", title: "Expenses Utilization Report", desc: "Campaign-wise vendor disbursements and supporting document references." },
  { key: "campaigns", title: "Campaign Performance Report", desc: "Funding targets vs raised amounts and beneficiary coverage progress." },
  { key: "financial-summary", title: "Consolidated Financial Summary", desc: "Executive balance sheet: inflows, outflows, and net campaign reserves." },
  { key: "inventory", title: "Inventory & Batch Expiry Report", desc: "FEFO batch snapshot highlighting expiring, expired, and low-stock items." },
  { key: "volunteers", title: "Volunteer Activity Report", desc: "Registered field volunteers, skill matrices, availability, and logged hours." },
];

export default function AdminReportsPage() {
  const { toast } = useToast();

  const handleDownload = async (key: string) => {
    try {
      await downloadProtectedFile(`/admin/reports/${key}.pdf`, `seva-ledger-${key}-report.pdf`);
      toast({ title: "PDF Report Generated", description: `Downloaded seva-ledger-${key}-report.pdf`, variant: "success" });
    } catch (err: any) {
      toast({ title: "Report Error", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">ReportLab PDF Report Center</h1>
        <p className="text-xs text-slate-500">Generate formatted PDF audits directly from live PostgreSQL/ORM database records.</p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
        <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <b>Demonstration Document Disclaimer:</b> Generated PDF receipts and reports are clearly watermarked as
          project demonstration documents and are <b>NOT</b> official statutory Section 80G certificates or Form 10BE tax filings.
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {REPORTS.map((r) => (
          <Card key={r.key} className="p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <FileText className="h-5 w-5" />
              </div>
              <h2 className="mt-3 text-base font-bold text-slate-900">{r.title}</h2>
              <p className="mt-1 text-xs text-slate-600">{r.desc}</p>
            </div>
            <Button variant="outline" onClick={() => handleDownload(r.key)}>
              <Download className="h-4 w-4" /> Download PDF
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}
