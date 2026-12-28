import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth, AuthUser } from "@/lib/auth";
import { Button, Card, useToast } from "@/components/ui/Primitives";

const DEMO_ACCOUNTS = [
  { label: "NGO Admin", email: "admin@sevaledger.org", pwd: "SevaAdmin@2026", portal: "/admin" },
  { label: "Inventory Manager", email: "inventory@sevaledger.org", pwd: "SevaInventory@2026", portal: "/inventory" },
  { label: "Volunteer", email: "volunteer@sevaledger.org", pwd: "SevaVolunteer@2026", portal: "/volunteer" },
  { label: "Public Donor", email: "donor@sevaledger.org", pwd: "SevaDonor@2026", portal: "/" },
];

export default function LoginPage() {
  const { login, setSession } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("admin@sevaledger.org");
  const [password, setPassword] = useState("SevaAdmin@2026");
  const [loading, setLoading] = useState(false);

  const routeByRole = (role: string) => {
    if (role === "NGO_ADMIN") return "/admin";
    if (role === "INVENTORY_MANAGER") return "/inventory";
    if (role === "VOLUNTEER") return "/volunteer";
    return "/donate#history";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "login") {
        const user = await login(email, password);
        toast({ title: `Signed in as ${user.full_name}`, description: `Role: ${user.role}`, variant: "success" });
        navigate(routeByRole(user.role));
      } else {
        const res = await apiFetch<{ access_token: string; user: AuthUser }>("/auth/register", {
          method: "POST",
          body: JSON.stringify({ full_name: fullName, email, password }),
        });
        setSession(res.access_token, res.user);
        toast({ title: "Donor account created", variant: "success" });
        navigate("/donate#history");
      }
    } catch (err: any) {
      toast({ title: "Authentication Error", description: err.message, variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-8 md:grid-cols-12 items-start">
        <Card className="p-6 sm:p-8 md:col-span-7">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 text-emerald-600" />
            <h1 className="text-xl font-bold text-navy-900">
              {mode === "login" ? "Sign in to SEVA-LEDGER" : "Create Public Donor Account"}
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Role-based JWT authentication enforced across every backend endpoint.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === "register" && (
              <div>
                <label className="block text-xs font-semibold text-slate-700">Full Name</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Password</label>
              <input
                type="password"
                required
                minLength={mode === "register" ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Authenticating..." : mode === "login" ? "Sign In" : "Register Donor Account"}
            </Button>
          </form>

          <div className="mt-4 text-center text-xs text-slate-600">
            {mode === "login" ? (
              <button type="button" onClick={() => setMode("register")} className="text-emerald-700 font-medium hover:underline">
                New donor? Create a public donor account
              </button>
            ) : (
              <button type="button" onClick={() => setMode("login")} className="text-emerald-700 font-medium hover:underline">
                Already have an account? Sign in
              </button>
            )}
          </div>
        </Card>

        <Card className="p-6 md:col-span-5 bg-slate-900 text-slate-200 border-slate-800">
          <div className="flex items-center gap-2 text-emerald-400">
            <KeyRound className="h-4 w-4" />
            <h2 className="text-sm font-bold">Demo Credentials (Educational Use)</h2>
          </div>
          <p className="mt-1.5 text-xs text-slate-400">
            Click any role below to populate credentials for a live presentation walkthrough.
          </p>
          <div className="mt-4 space-y-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setMode("login");
                  setEmail(acc.email);
                  setPassword(acc.pwd);
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-800/70 p-2.5 text-left hover:border-emerald-500 transition-colors"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-white">
                  <span>{acc.label}</span>
                  <span className="text-[10px] text-emerald-400">{acc.portal}</span>
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-slate-400">{acc.email}</p>
              </button>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
