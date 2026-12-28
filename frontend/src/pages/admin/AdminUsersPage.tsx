import { useEffect, useState } from "react";
import { Shield } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { Card, StatusBadge, useToast } from "@/components/ui/Primitives";

interface UserRow {
  id: number;
  email: string;
  full_name: string;
  phone: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

export default function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<{ name: string }[]>([]);

  const load = () => {
    apiFetch<{ items: UserRow[]; roles: { name: string }[] }>("/admin/users").then((r) => {
      setUsers(r.items);
      setRoles(r.roles);
    });
  };

  useEffect(() => {
    load();
  }, []);

  const updateRole = async (uid: number, roleName: string, isActive: boolean) => {
    try {
      await apiFetch(`/admin/users/${uid}`, {
        method: "PATCH",
        body: JSON.stringify({ role_name: roleName, is_active: isActive }),
      });
      toast({ title: "User Role Updated", variant: "success" });
      load();
    } catch (err: any) {
      toast({ title: "Permission Required", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">User & Role Governance (RBAC)</h1>
        <p className="text-xs text-slate-500">
          Backend role checks enforce strict boundaries across all 4 roles. Only NGO_ADMIN can reassign roles.
        </p>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Joined</th>
                {currentUser?.role === "NGO_ADMIN" && <th className="px-4 py-3 text-right">Governance</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{u.full_name}</p>
                    <p className="text-[11px] text-slate-500">{u.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-navy-900">
                      <Shield className="h-3 w-3 text-emerald-600" /> {u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={u.is_active ? "ACTIVE" : "FAILED"} />
                  </td>
                  <td className="px-4 py-3 text-slate-500">{formatDate(u.created_at)}</td>
                  {currentUser?.role === "NGO_ADMIN" && (
                    <td className="px-4 py-3 text-right">
                      <select
                        value={u.role}
                        onChange={(e) => updateRole(u.id, e.target.value, u.is_active)}
                        className="rounded border border-slate-200 px-2 py-1 text-xs"
                      >
                        {roles.map((r) => (
                          <option key={r.name} value={r.name}>{r.name}</option>
                        ))}
                      </select>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
