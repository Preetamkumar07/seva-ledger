import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Boxes,
  CalendarCheck,
  Compass,
  FileText,
  HandCoins,
  History,
  LayoutDashboard,
  Lock,
  PackageCheck,
  PackagePlus,
  Receipt,
  Settings,
  Shield,
  Sparkles,
  Target,
  UserCheck,
  Users,
  Warehouse,
} from "lucide-react";
import { AuthProvider, useAuth } from "@/lib/auth";
import { ToastProvider, Skeleton } from "@/components/ui/Primitives";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { PortalShell, NavSectionItem } from "@/components/layout/PortalShell";

// Lazy-loaded routes for low-bandwidth performance
const HomePage = lazy(() => import("@/pages/public/HomePage"));
const AboutPage = lazy(() => import("@/pages/public/AboutPage"));
const CampaignsPage = lazy(() => import("@/pages/public/CampaignsPages").then((m) => ({ default: m.CampaignsPage })));
const CampaignDetailPage = lazy(() => import("@/pages/public/CampaignsPages").then((m) => ({ default: m.CampaignDetailPage })));
const DonatePage = lazy(() => import("@/pages/public/DonatePage"));
const TrackDonationPage = lazy(() => import("@/pages/public/TrackDonationPage"));
const TransparencyPage = lazy(() => import("@/pages/public/TransparencyPage"));
const VolunteerRegisterPage = lazy(() => import("@/pages/public/VolunteerRegisterPage"));
const LoginPage = lazy(() => import("@/pages/public/LoginPage"));

const AdminDashboardPage = lazy(() => import("@/pages/admin/AdminDashboardPage"));
const AdminDonationsPage = lazy(() => import("@/pages/admin/AdminDonationsPage"));
const AdminCampaignsPage = lazy(() => import("@/pages/admin/AdminCampaignsPage"));
const AdminExpensesPage = lazy(() => import("@/pages/admin/AdminExpensesPage"));
const AdminBeneficiariesPage = lazy(() => import("@/pages/admin/AdminBeneficiariesPage"));
const AdminVolunteersPage = lazy(() => import("@/pages/admin/AdminVolunteersPage"));
const AdminAnalyticsPage = lazy(() => import("@/pages/admin/AdminAnalyticsPage"));
const AdminLedgerPage = lazy(() => import("@/pages/admin/AdminLedgerPage"));
const AdminReportsPage = lazy(() => import("@/pages/admin/AdminReportsPage"));
const AdminUsersPage = lazy(() => import("@/pages/admin/AdminUsersPage"));
const AdminSettingsPage = lazy(() => import("@/pages/admin/AdminSettingsPage"));

const InventoryDashboardPage = lazy(() => import("@/pages/inventory/InventoryDashboardPage"));
const InventoryItemsPage = lazy(() => import("@/pages/inventory/InventoryPages").then((m) => ({ default: m.InventoryItemsPage })));
const InventoryAddBatchPage = lazy(() => import("@/pages/inventory/InventoryPages").then((m) => ({ default: m.InventoryAddBatchPage })));
const InventoryBatchesPage = lazy(() => import("@/pages/inventory/InventoryPages").then((m) => ({ default: m.InventoryBatchesPage })));
const InventoryFefoPage = lazy(() => import("@/pages/inventory/InventoryPages").then((m) => ({ default: m.InventoryFefoPage })));
const InventoryAlertsPage = lazy(() => import("@/pages/inventory/InventoryPages").then((m) => ({ default: m.InventoryAlertsPage })));
const InventoryDistributionsPage = lazy(() => import("@/pages/inventory/InventoryPages").then((m) => ({ default: m.InventoryDistributionsPage })));

const VolunteerDashboardPage = lazy(() => import("@/pages/volunteer/VolunteerPages").then((m) => ({ default: m.VolunteerDashboardPage })));
const VolunteerProfilePage = lazy(() => import("@/pages/volunteer/VolunteerPages").then((m) => ({ default: m.VolunteerProfilePage })));
const VolunteerOpportunitiesPage = lazy(() => import("@/pages/volunteer/VolunteerPages").then((m) => ({ default: m.VolunteerOpportunitiesPage })));
const VolunteerTasksPage = lazy(() => import("@/pages/volunteer/VolunteerPages").then((m) => ({ default: m.VolunteerTasksPage })));
const VolunteerAttendancePage = lazy(() => import("@/pages/volunteer/VolunteerPages").then((m) => ({ default: m.VolunteerAttendancePage })));
const VolunteerHistoryPage = lazy(() => import("@/pages/volunteer/VolunteerPages").then((m) => ({ default: m.VolunteerHistoryPage })));

const ADMIN_NAV: NavSectionItem[] = [
  { label: "Dashboard", to: "/admin", icon: LayoutDashboard },
  { label: "Donations", to: "/admin/donations", icon: HandCoins },
  { label: "Campaigns", to: "/admin/campaigns", icon: Target },
  { label: "Expenses", to: "/admin/expenses", icon: Receipt },
  { label: "Beneficiaries", to: "/admin/beneficiaries", icon: Users },
  { label: "Volunteers", to: "/admin/volunteers", icon: UserCheck },
  { label: "Analytics", to: "/admin/analytics", icon: BarChart3 },
  { label: "Audit Ledger", to: "/admin/ledger", icon: Lock },
  { label: "PDF Reports", to: "/admin/reports", icon: FileText },
  { label: "Users & Roles", to: "/admin/users", icon: Shield },
  { label: "Settings", to: "/admin/settings", icon: Settings },
];

const INVENTORY_NAV: NavSectionItem[] = [
  { label: "Inventory Overview", to: "/inventory", icon: Warehouse },
  { label: "Catalog Items", to: "/inventory/items", icon: Boxes },
  { label: "Add Stock Batch", to: "/inventory/add", icon: PackagePlus },
  { label: "Batches & QR", to: "/inventory/batches", icon: Activity },
  { label: "FEFO Allocator", to: "/inventory/fefo", icon: Sparkles },
  { label: "Expiry Alerts", to: "/inventory/alerts", icon: AlertTriangle },
  { label: "Distributions", to: "/inventory/distributions", icon: PackageCheck },
];

const VOLUNTEER_NAV: NavSectionItem[] = [
  { label: "Dashboard", to: "/volunteer", icon: LayoutDashboard },
  { label: "My Profile", to: "/volunteer/profile", icon: UserCheck },
  { label: "Opportunities", to: "/volunteer/opportunities", icon: Sparkles },
  { label: "My Tasks", to: "/volunteer/tasks", icon: CalendarCheck },
  { label: "Geo Attendance", to: "/volunteer/attendance", icon: Compass },
  { label: "Service History", to: "/volunteer/history", icon: History },
];

function RequireRole({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="p-8 space-y-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function PageFallback() {
  return (
    <div className="mx-auto max-w-6xl p-8 space-y-4">
      <Skeleton className="h-10 w-56" />
      <Skeleton className="h-72" />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Suspense fallback={<PageFallback />}>
            <Routes>
              {/* Portal 1: Public Portal */}
              <Route element={<PublicLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/campaigns" element={<CampaignsPage />} />
                <Route path="/campaigns/:id" element={<CampaignDetailPage />} />
                <Route path="/donate" element={<DonatePage />} />
                <Route path="/track-donation" element={<TrackDonationPage />} />
                <Route path="/transparency" element={<TransparencyPage />} />
                <Route path="/volunteer-register" element={<VolunteerRegisterPage />} />
                <Route path="/login" element={<LoginPage />} />
              </Route>

              {/* Portal 2: Admin Portal */}
              <Route
                path="/admin"
                element={
                  <RequireRole roles={["NGO_ADMIN"]}>
                    <PortalShell
                      portalTitle="NGO Admin Portal"
                      navItems={ADMIN_NAV}
                      switcherLinks={[
                        { label: "Inventory Portal", to: "/inventory" },
                        { label: "Public Portal", to: "/" },
                      ]}
                    />
                  </RequireRole>
                }
              >
                <Route index element={<AdminDashboardPage />} />
                <Route path="donations" element={<AdminDonationsPage />} />
                <Route path="campaigns" element={<AdminCampaignsPage />} />
                <Route path="expenses" element={<AdminExpensesPage />} />
                <Route path="beneficiaries" element={<AdminBeneficiariesPage />} />
                <Route path="volunteers" element={<AdminVolunteersPage />} />
                <Route path="analytics" element={<AdminAnalyticsPage />} />
                <Route path="ledger" element={<AdminLedgerPage />} />
                <Route path="reports" element={<AdminReportsPage />} />
                <Route path="users" element={<AdminUsersPage />} />
                <Route path="settings" element={<AdminSettingsPage />} />
              </Route>

              {/* Portal 3: Inventory Portal */}
              <Route
                path="/inventory"
                element={
                  <RequireRole roles={["NGO_ADMIN", "INVENTORY_MANAGER"]}>
                    <PortalShell
                      portalTitle="Inventory & FEFO Portal"
                      navItems={INVENTORY_NAV}
                      switcherLinks={[
                        { label: "Admin Portal", to: "/admin" },
                        { label: "Public Portal", to: "/" },
                      ]}
                    />
                  </RequireRole>
                }
              >
                <Route index element={<InventoryDashboardPage />} />
                <Route path="items" element={<InventoryItemsPage />} />
                <Route path="add" element={<InventoryAddBatchPage />} />
                <Route path="batches" element={<InventoryBatchesPage />} />
                <Route path="fefo" element={<InventoryFefoPage />} />
                <Route path="alerts" element={<InventoryAlertsPage />} />
                <Route path="distributions" element={<InventoryDistributionsPage />} />
              </Route>

              {/* Portal 4: Volunteer Portal */}
              <Route
                path="/volunteer"
                element={
                  <RequireRole roles={["NGO_ADMIN", "VOLUNTEER"]}>
                    <PortalShell
                      portalTitle="Volunteer Portal"
                      navItems={VOLUNTEER_NAV}
                      switcherLinks={[{ label: "Public Portal", to: "/" }]}
                    />
                  </RequireRole>
                }
              >
                <Route index element={<VolunteerDashboardPage />} />
                <Route path="profile" element={<VolunteerProfilePage />} />
                <Route path="opportunities" element={<VolunteerOpportunitiesPage />} />
                <Route path="tasks" element={<VolunteerTasksPage />} />
                <Route path="attendance" element={<VolunteerAttendancePage />} />
                <Route path="history" element={<VolunteerHistoryPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
