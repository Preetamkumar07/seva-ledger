import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { API_BASE, getAuthToken } from "@/lib/api";

export function ProtectedProofImage({
  apiPath,
  alt,
  className = "w-full max-h-80 rounded-xl border border-slate-200 object-cover bg-slate-50",
}: {
  apiPath: string;
  alt: string;
  className?: string;
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [error, setError] = useState<string>("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    const token = getAuthToken();

    if (!apiPath) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    fetch(`${API_BASE}${apiPath}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(async (res) => {
        if (!res.ok) {
          let detail = "Authentication required to view protected delivery photograph.";
          try {
            const j = await res.json();
            detail = j.detail || detail;
          } catch {
            // ignore
          }
          throw new Error(detail);
        }
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      })
      .catch((err: any) => {
        if (!active) return;
        setError(err.message || "Unable to load protected photograph.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [apiPath]);

  if (loading) {
    return (
      <div className="flex h-48 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-500">
        Loading protected delivery photograph...
      </div>
    );
  }

  if (error || !objectUrl) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
        <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
        <span>{error || "Photograph unavailable."}</span>
      </div>
    );
  }

  return <img src={objectUrl} alt={alt} className={className} />;
}
