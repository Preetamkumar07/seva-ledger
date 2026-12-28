import React, { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { Menu, ShieldCheck, X, ArrowRight, Bell, Check, HeartHandshake } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Button } from "@/components/ui/Primitives";

interface PublicNotificationItem {
  id: number;
  title: string;
  message: string;
  severity: string;
  is_read: boolean;
  link_path: string;
  created_at: string;
}

export function PublicLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<PublicNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    apiFetch<{ unread_count: number; items: PublicNotificationItem[] }>("/notifications")
      .then((res) => {
        setNotifications(res.items);
        setUnreadCount(res.unread_count);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadNotifications();
  }, [user?.id]);

  const markRead = async (id: number, linkPath?: string) => {
    await apiFetch(`/notifications/${id}/read`, { method: "POST" }).catch(() => {});
    loadNotifications();
    setNotifOpen(false);
    if (linkPath) navigate(linkPath);
  };

  const navItems = [
    { label: "Home", to: "/" },
    { label: "Campaigns", to: "/campaigns" },
    { label: "Track Donation", to: "/track-donation" },
    { label: "Transparency", to: "/transparency" },
    { label: "Volunteer", to: "/volunteer-register" },
    { label: "About", to: "/about" },
  ];

  const portalLink =
    user?.role === "INVENTORY_MANAGER"
      ? "/inventory"
      : user?.role === "VOLUNTEER"
      ? "/volunteer"
      : user?.role === "NGO_ADMIN"
      ? "/admin"
      : "/donate#history";

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <HeartHandshake className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-navy-900">SEVA-LEDGER</span>
              <span className="hidden sm:block text-[10px] font-medium uppercase tracking-widest text-emerald-700">
                Verified NGO OS
              </span>
            </div>
          </Link>

          <nav className="hidden lg:flex items-center gap-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-emerald-50 text-emerald-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden lg:flex items-center gap-2.5">
            {user ? (
              <>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      loadNotifications();
                      setNotifOpen(!notifOpen);
                    }}
                    className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                    aria-label="Notifications"
                  >
                    <Bell className="h-4 w-4" />
                    {unreadCount > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-lg z-50">
                      <div className="border-b border-slate-100 px-4 py-2.5 flex justify-between items-center">
                        <span className="text-xs font-semibold text-slate-900">Notifications</span>
                        <span className="text-[11px] text-slate-500">{unreadCount} unread</span>
                      </div>
                      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                        {notifications.length === 0 ? (
                          <p className="p-4 text-xs text-slate-500">No notifications yet.</p>
                        ) : (
                          notifications.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => markRead(n.id, n.link_path)}
                              className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors ${
                                !n.is_read ? "bg-emerald-50/50" : ""
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-900">{n.title}</span>
                                {!n.is_read && <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />}
                              </div>
                              <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
                              <p className="mt-1 text-[10px] text-slate-400">{formatDateTime(n.created_at)}</p>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <Link to={portalLink}>
                  <Button variant="outline" size="sm">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    {user.role === "PUBLIC_DONOR" ? "My Donor Dashboard" : `Open Portal (${user.role.replace("_", " ")})`}
                  </Button>
                </Link>
                <Button variant="ghost" size="sm" onClick={logout}>
                  Sign out
                </Button>
              </>
            ) : (
              <Link to="/login">
                <Button variant="outline" size="sm">
                  Portal Sign In
                </Button>
              </Link>
            )}
            <Link to="/donate">
              <Button size="sm">
                Donate Now
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>

          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `block rounded-lg px-3 py-2 text-sm font-medium ${
                    isActive ? "bg-emerald-50 text-emerald-700" : "text-slate-700 hover:bg-slate-50"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            <div className="pt-2 flex flex-col gap-2 border-t border-slate-100">
              {user && unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    const latest = notifications[0];
                    if (latest) markRead(latest.id, latest.link_path);
                  }}
                  className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"
                >
                  <span className="flex items-center gap-2">
                    <Bell className="h-4 w-4 text-emerald-600" />
                    Notifications ({unreadCount} unread)
                  </span>
                  <span>View</span>
                </button>
              )}
              <Link to={user ? portalLink : "/login"} onClick={() => setMobileOpen(false)}>
                <Button variant="outline" className="w-full">
                  {user ? (user.role === "PUBLIC_DONOR" ? "My Donor Dashboard" : "Open My Portal") : "Portal Sign In"}
                </Button>
              </Link>
              {user && (
                <Button
                  variant="ghost"
                  className="w-full"
                  onClick={() => {
                    setMobileOpen(false);
                    logout();
                  }}
                >
                  Sign out
                </Button>
              )}
              <Link to="/donate" onClick={() => setMobileOpen(false)}>
                <Button className="w-full">Donate Now</Button>
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-navy-900 text-slate-300">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
            <div className="md:col-span-2">
              <div className="flex items-center gap-2 text-white">
                <HeartHandshake className="h-5 w-5 text-emerald-400" />
                <span className="text-lg font-bold">SEVA-LEDGER</span>
              </div>
              <p className="mt-3 max-w-md text-sm text-slate-400">
                "Every Rupee Has a Purpose. Every Resource Creates an Impact." An integrated NGO Donation,
                FEFO Inventory, Geolocation Volunteer, and SHA-256 Audit Ledger platform.
              </p>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-white">Public Portals</h4>
              <ul className="mt-3 space-y-2 text-sm">
                <li><Link to="/campaigns" className="hover:text-emerald-400">Explore Campaigns</Link></li>
                <li><Link to="/donate" className="hover:text-emerald-400">Sandbox Donate</Link></li>
                <li><Link to="/track-donation" className="hover:text-emerald-400">Track Donation ID</Link></li>
                <li><Link to="/transparency" className="hover:text-emerald-400">Financial Transparency</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-white">Operations</h4>
              <ul className="mt-3 space-y-2 text-sm">
                <li><Link to="/login" className="hover:text-emerald-400">Admin & Staff Sign In</Link></li>
                <li><Link to="/volunteer-register" className="hover:text-emerald-400">Join as Volunteer</Link></li>
                <li><Link to="/about" className="hover:text-emerald-400">Architecture & Ethics</Link></li>
              </ul>
            </div>
          </div>
          <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-800 pt-6 text-xs text-slate-400">
            <p>SEVA-LEDGER Educational SaaS Platform — Demonstration receipts & sandbox payments only.</p>
            <p>SHA-256 Hash-Chained Ledger | C99 FEFO Engine | Haversine Geo-Attendance</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
