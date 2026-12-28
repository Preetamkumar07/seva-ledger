import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Lock,
  MapPin,
  PackageCheck,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatINR } from "@/lib/format";
import { Button, Card, Skeleton, StatusBadge } from "@/components/ui/Primitives";

interface ImpactData {
  total_donations_inr: number;
  total_expenses_inr: number;
  available_balance_inr: number;
  utilization_percent: number;
  active_campaigns: number;
  verified_donations_count: number;
  active_volunteers: number;
  beneficiaries_supported: number;
  database_dialect: string;
  latest_verified_donation: {
    donation_code: string;
    campaign_title: string;
    amount: number;
    created_at: string;
  } | null;
}

interface CampaignItem {
  id: number;
  slug: string;
  title: string;
  category: string;
  description: string;
  image_url: string;
  location: string;
  target_amount: number;
  raised_amount: number;
  progress_percent: number;
  beneficiaries_target: number;
  beneficiaries_reached: number;
  status: string;
}

export default function HomePage() {
  const [impact, setImpact] = useState<ImpactData | null>(null);
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch<ImpactData>("/public/impact"),
      apiFetch<{ items: CampaignItem[] }>("/public/campaigns"),
    ])
      .then(([imp, campRes]) => {
        setImpact(imp);
        setCampaigns(campRes.items.slice(0, 3));
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                SHA-256 Verified NGO Ledger & FEFO Resource OS
              </div>
              <h1 className="mt-5 text-4xl font-bold tracking-tight text-navy-900 sm:text-5xl lg:leading-[1.1]">
                Every Rupee Has a Purpose.{" "}
                <span className="text-emerald-600">Every Resource Creates an Impact.</span>
              </h1>
              <p className="mt-5 max-w-2xl text-base text-slate-600 sm:text-lg leading-relaxed">
                SEVA-LEDGER unifies transparent charitable giving, tamper-evident financial auditing,
                C-powered First-Expired-First-Out inventory distribution, and geolocation-verified
                volunteer coordination into one verifiable ecosystem.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to="/donate">
                  <Button size="lg">
                    Donate Now
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/campaigns">
                  <Button variant="outline" size="lg">
                    Explore Campaigns
                  </Button>
                </Link>
                <Link to="/track-donation">
                  <Button variant="ghost" size="lg">
                    Track a Donation ID
                  </Button>
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <Card className="p-6 bg-navy-900 text-white border-navy-800 shadow-lg">
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                      Live Database Telemetry
                    </p>
                    <h2 className="mt-1 text-lg font-semibold">Real-Time Impact Ledger</h2>
                  </div>
                  <span className="rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                    {impact?.database_dialect === "postgresql" ? "PostgreSQL Live" : "Live SQL Ledger"}
                  </span>
                </div>
                {loading || !impact ? (
                  <div className="mt-5 space-y-3">
                    <Skeleton className="h-14 bg-slate-800" />
                    <Skeleton className="h-14 bg-slate-800" />
                    <Skeleton className="h-14 bg-slate-800" />
                  </div>
                ) : (
                  <>
                    <div className="mt-5 grid grid-cols-2 gap-3.5">
                      <div className="rounded-xl bg-slate-800/70 p-3.5">
                        <p className="text-xs text-slate-400">Verified Donations</p>
                        <p className="mt-1 text-xl font-bold text-white">
                          {formatINR(impact.total_donations_inr)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-emerald-400">
                          {impact.verified_donations_count} verified contributions
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-800/70 p-3.5">
                        <p className="text-xs text-slate-400">Audited Expenses</p>
                        <p className="mt-1 text-xl font-bold text-white">
                          {formatINR(impact.total_expenses_inr)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {impact.utilization_percent}% funds utilized
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-800/70 p-3.5">
                        <p className="text-xs text-slate-400">Remaining Balance</p>
                        <p className="mt-1 text-xl font-bold text-emerald-400">
                          {formatINR(impact.available_balance_inr)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Unspent campaign reserve
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-800/70 p-3.5">
                        <p className="text-xs text-slate-400">Community Impact</p>
                        <p className="mt-1 text-xl font-bold text-white">
                          {impact.beneficiaries_supported.toLocaleString("en-IN")} reached
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {impact.active_volunteers} active volunteers
                        </p>
                      </div>
                    </div>
                    {impact.latest_verified_donation && (
                      <div className="mt-3.5 rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                            Latest Verified Donation
                          </p>
                          <p className="truncate text-slate-200">
                            <span className="font-mono">{impact.latest_verified_donation.donation_code}</span> ·{" "}
                            {impact.latest_verified_donation.campaign_title}
                          </p>
                        </div>
                        <span className="font-bold text-emerald-300 shrink-0">
                          {formatINR(impact.latest_verified_donation.amount)}
                        </span>
                      </div>
                    )}
                  </>
                )}
                <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-4 text-xs text-slate-400">
                  <span>All financial figures computed live from database</span>
                  <Link to="/transparency" className="text-emerald-400 font-medium hover:underline">
                    Audit View →
                  </Link>
                </div>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* Impact Statistics Strip */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            { icon: Wallet, label: "Verified Gifts", val: impact ? impact.verified_donations_count : "—" },
            { icon: TrendingUp, label: "Active Campaigns", val: impact ? impact.active_campaigns : "—" },
            { icon: Users, label: "Field Volunteers", val: impact ? impact.active_volunteers : "—" },
            { icon: CheckCircle2, label: "People Reached", val: impact ? impact.beneficiaries_supported : "—" },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <Card key={stat.label} className="p-5 flex items-center gap-4">
                <div className="rounded-xl bg-emerald-50 p-3 text-emerald-600">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-slate-900">{stat.val}</p>
                  <p className="text-xs font-medium text-slate-500">{stat.label}</p>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Featured Campaigns */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Active Relief & Development
            </p>
            <h2 className="mt-1 text-2xl font-bold text-navy-900 sm:text-3xl">Featured Campaigns</h2>
          </div>
          <Link to="/campaigns">
            <Button variant="outline" size="sm">
              View All Campaigns
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
          {loading ? (
            [1, 2, 3].map((k) => <Skeleton key={k} className="h-96" />)
          ) : campaigns.length === 0 ? (
            <Card className="col-span-full p-8 text-center">
              <p className="text-sm font-semibold text-slate-900">No active campaigns created yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Sign in to the Admin Portal to create your first live campaign.
              </p>
              <div className="mt-4">
                <Link to="/admin/campaigns">
                  <Button size="sm">Create Campaign in Admin</Button>
                </Link>
              </div>
            </Card>
          ) : (
            campaigns.map((c) => (
                <Card key={c.id} className="overflow-hidden flex flex-col">
                  <img
                    src={c.image_url}
                    alt={c.title}
                    loading="lazy"
                    className="h-44 w-full object-cover bg-slate-200"
                  />
                  <div className="p-5 flex-1 flex flex-col">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-emerald-700">{c.category}</span>
                      <StatusBadge status={c.status} />
                    </div>
                    <h3 className="mt-2 text-base font-bold text-slate-900 line-clamp-2">{c.title}</h3>
                    <p className="mt-2 text-xs text-slate-600 line-clamp-3 flex-1">{c.description}</p>

                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs font-medium">
                        <span className="text-slate-900 font-semibold">{formatINR(c.raised_amount)} raised</span>
                        <span className="text-slate-500">Goal {formatINR(c.target_amount)}</span>
                      </div>
                      <div className="mt-1.5 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-600 transition-all"
                          style={{ width: `${c.progress_percent}%` }}
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                        <span>{c.progress_percent}% funded</span>
                        <span>{c.beneficiaries_target} beneficiaries targeted</span>
                      </div>
                    </div>

                    <div className="mt-5 flex gap-2">
                      <Link to={`/donate?campaign=${c.id}`} className="flex-1">
                        <Button className="w-full" size="sm">
                          Donate
                        </Button>
                      </Link>
                      <Link to={`/campaigns/${c.id}`}>
                        <Button variant="outline" size="sm">
                          Details
                        </Button>
                      </Link>
                    </div>
                  </div>
                </Card>
              ))
          )}
        </div>
      </section>

      {/* How It Works & Innovations */}
      <section className="border-y border-slate-200 bg-white py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Engineering Architecture
            </p>
            <h2 className="mt-1 text-2xl font-bold text-navy-900 sm:text-3xl">
              How SEVA-LEDGER Solves NGO Trust & Wastage
            </h2>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: Lock,
                title: "1. SHA-256 Audit Chain",
                desc: "Every verified donation, expense, and stock dispatch appends a canonical JSON hash linked to the previous record.",
              },
              {
                icon: Cpu,
                title: "2. C99 FEFO Engine",
                desc: "Earliest-expiring relief batches are allocated first via C ctypes (with Python fallback), eliminating expired wastage.",
              },
              {
                icon: MapPin,
                title: "3. Haversine Attendance",
                desc: "Field volunteers check in with HTML5 Geolocation verified against event coordinates and permitted radius.",
              },
              {
                icon: PackageCheck,
                title: "4. Public 6-Stage Tracking",
                desc: "Donors track their Donation ID from sandbox confirmation to campaign spend and masked beneficiary impact.",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.title} className="p-5 bg-slate-50/70">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-900 text-emerald-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-sm font-bold text-slate-900">{item.title}</h3>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">{item.desc}</p>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Transparency & Volunteer CTA */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-7 bg-emerald-700 text-white border-emerald-600">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-100">
              Open Financial Ledger
            </p>
            <h3 className="mt-2 text-2xl font-bold">Inspect Every Rupee-to-Impact Trail</h3>
            <p className="mt-2 text-sm text-emerald-50/90">
              Review real-time campaign balances, category expenses, and anonymized community
              distributions without logging in.
            </p>
            <div className="mt-6">
              <Link to="/transparency">
                <Button variant="secondary">Open Transparency Dashboard</Button>
              </Link>
            </div>
          </Card>

          <Card className="p-7 bg-white">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Volunteer Network
            </p>
            <h3 className="mt-2 text-2xl font-bold text-navy-900">
              Match Your Skills With Local Relief Missions
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Register your skills and availability to get matched automatically with high-priority
              field operations near you.
            </p>
            <div className="mt-6">
              <Link to="/volunteer-register">
                <Button>Register as Volunteer</Button>
              </Link>
            </div>
          </Card>
        </div>
      </section>
    </div>
  );
}
