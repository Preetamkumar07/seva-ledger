import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, UserPlus } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth, AuthUser } from "@/lib/auth";
import { Button, Card, useToast } from "@/components/ui/Primitives";

const SKILL_OPTIONS = [
  "Medical First Aid",
  "Logistics",
  "Nutrition",
  "Water Testing",
  "Teaching",
  "STEM Mentorship",
  "Crisis Response",
  "Inventory Audit",
  "Community Outreach",
  "Data Entry",
];

export default function VolunteerRegisterPage() {
  const { setSession } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [availability, setAvailability] = useState("WEEKENDS");
  const [preferredLocation, setPreferredLocation] = useState("");
  const [skills, setSkills] = useState<string[]>(["Logistics", "Community Outreach"]);
  const [bio, setBio] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const toggleSkill = (skill: string) => {
    setSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<{ access_token: string; user: AuthUser }>("/volunteers/register", {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
          phone,
          availability,
          preferred_location: preferredLocation,
          skills,
          bio,
        }),
      });
      setSession(res.access_token, res.user);
      toast({
        title: "Welcome to SEVA-LEDGER Volunteers!",
        description: "Your profile is active and matched with field opportunities.",
        variant: "success",
      });
      navigate("/volunteer");
    } catch (err: any) {
      toast({ title: "Registration Failed", description: err.message, variant: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-navy-900 sm:text-3xl">Volunteer Registration</h1>
        <p className="mt-1 text-sm text-slate-600">
          Join our verified field force. Your skills and location power our intelligent task-matching engine.
        </p>
      </div>

      <Card className="p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Full Name</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Aarav Kulkarni"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="volunteer@example.org"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Phone Number</label>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91-98XXXXXXXX"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Password (min 8 chars)</label>
              <input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a secure password"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Availability</label>
              <select
                value={availability}
                onChange={(e) => setAvailability(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="WEEKENDS">Weekends</option>
                <option value="WEEKDAYS">Weekdays</option>
                <option value="FULL_TIME">Full Time</option>
                <option value="ON_CALL">On Call / Emergency</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Preferred City / District</label>
              <input
                required
                value={preferredLocation}
                onChange={(e) => setPreferredLocation(e.target.value)}
                placeholder="e.g. Pune, Maharashtra"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Select Skills (used for automatic task scoring)
            </label>
            <div className="flex flex-wrap gap-2">
              {SKILL_OPTIONS.map((skill) => {
                const active = skills.includes(skill);
                return (
                  <button
                    key={skill}
                    type="button"
                    onClick={() => toggleSkill(skill)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "border-emerald-600 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                    {skill}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">Brief Experience / Bio</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Share relevant field or community experience..."
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <Button type="submit" size="lg" disabled={submitting}>
            <UserPlus className="h-4 w-4" />
            {submitting ? "Creating Volunteer Profile..." : "Register & Open Volunteer Portal"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
