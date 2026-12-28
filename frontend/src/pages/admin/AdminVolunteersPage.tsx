import { useEffect, useState } from "react";
import { Compass, MapPin, Plus, Sparkles, UserCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { Button, Card, Modal, StatusBadge, useToast } from "@/components/ui/Primitives";

interface VolunteerRow {
  id: number;
  full_name: string;
  email: string;
  availability: string;
  preferred_location: string;
  total_hours: number;
  status: string;
  skills: { name: string; proficiency: number }[];
}

interface TaskRow {
  id: number;
  title: string;
  description: string;
  required_skills: string[];
  preferred_location: string;
  priority: string;
  status: string;
  assigned_volunteer_name: string | null;
  match_score: number | null;
  match_explanation: string;
}

interface MatchCandidate {
  volunteer_id: number;
  full_name: string;
  availability: string;
  preferred_location: string;
  skills: string[];
  match_score: number;
  match_explanation: string;
}

interface EventRow {
  id: number;
  title: string;
  description: string;
  location_name: string;
  latitude: number;
  longitude: number;
  allowed_radius_meters: number;
  start_time: string;
  end_time: string;
  status: string;
}

export default function AdminVolunteersPage() {
  const { toast } = useToast();
  const [volunteers, setVolunteers] = useState<VolunteerRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [campaigns, setCampaigns] = useState<{ id: number; title: string }[]>([]);
  const [matchModalTask, setMatchModalTask] = useState<TaskRow | null>(null);
  const [candidates, setCandidates] = useState<MatchCandidate[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [eventOpen, setEventOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("Pune, Maharashtra");
  const [priority, setPriority] = useState("HIGH");
  const [skillsText, setSkillsText] = useState("Nutrition, Logistics");
  const [description, setDescription] = useState("");

  // Field Event form state
  const [evTitle, setEvTitle] = useState("");
  const [evCampaignId, setEvCampaignId] = useState("");
  const [evLocationName, setEvLocationName] = useState("");
  const [evLat, setEvLat] = useState("12.9716");
  const [evLng, setEvLng] = useState("77.5946");
  const [evRadius, setEvRadius] = useState("500");
  const [evStart, setEvStart] = useState(() => new Date(Date.now() + 3600_000).toISOString().slice(0, 16));
  const [evEnd, setEvEnd] = useState(() => new Date(Date.now() + 18000_000).toISOString().slice(0, 16));
  const [evDesc, setEvDesc] = useState("");

  const load = () => {
    apiFetch<{ items: VolunteerRow[] }>("/volunteers").then((r) => setVolunteers(r.items));
    apiFetch<{ items: TaskRow[] }>("/volunteers/tasks").then((r) => setTasks(r.items));
    apiFetch<{ items: EventRow[] }>("/volunteers/events").then((r) => setEvents(r.items));
  };

  useEffect(() => {
    load();
    apiFetch<{ items: { id: number; title: string }[] }>("/admin/campaigns").then((r) => setCampaigns(r.items));
  }, []);

  const openMatcher = async (task: TaskRow) => {
    setMatchModalTask(task);
    const res = await apiFetch<{ matches: MatchCandidate[] }>(`/volunteers/tasks/${task.id}/matches`);
    setCandidates(res.matches);
  };

  const assignVolunteer = async (taskId: number, volunteerId: number) => {
    try {
      const res = await apiFetch<{ assigned_to: string; match_score: number }>(
        `/volunteers/tasks/${taskId}/assign`,
        {
          method: "POST",
          body: JSON.stringify({ volunteer_id: volunteerId }),
        }
      );
      toast({
        title: "Volunteer Assigned",
        description: `${res.assigned_to} assigned with ${res.match_score}% match score.`,
        variant: "success",
      });
      setMatchModalTask(null);
      load();
    } catch (err: any) {
      toast({ title: "Assignment Error", description: err.message, variant: "error" });
    }
  };

  const createTask = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/volunteers/tasks", {
        method: "POST",
        body: JSON.stringify({
          title,
          preferred_location: location,
          priority,
          required_skills: skillsText.split(",").map((s) => s.trim()).filter(Boolean),
          description,
        }),
      });
      toast({ title: "Field Task Created", variant: "success" });
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      load();
    } catch (err: any) {
      toast({ title: "Task Creation Failed", description: err.message, variant: "error" });
    }
  };

  const detectEventLocation = () => {
    if (!navigator.geolocation) {
      toast({ title: "Geolocation not supported", variant: "error" });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setEvLat(String(Number(pos.coords.latitude.toFixed(6))));
        setEvLng(String(Number(pos.coords.longitude.toFixed(6))));
        toast({ title: "Browser GPS Coordinates Loaded", variant: "success" });
      },
      (err) => {
        toast({ title: "Location Permission Error", description: err.message, variant: "error" });
      }
    );
  };

  const createEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/volunteers/events", {
        method: "POST",
        body: JSON.stringify({
          title: evTitle,
          campaign_id: evCampaignId ? Number(evCampaignId) : null,
          description: evDesc,
          location_name: evLocationName,
          latitude: Number(evLat),
          longitude: Number(evLng),
          allowed_radius_meters: Number(evRadius),
          start_time: new Date(evStart).toISOString(),
          end_time: new Date(evEnd).toISOString(),
        }),
      });
      toast({
        title: "Geo-Fenced Field Event Created",
        description: "Volunteers can now select this event in Geo Attendance.",
        variant: "success",
      });
      setEventOpen(false);
      setEvTitle("");
      setEvLocationName("");
      setEvDesc("");
      load();
    } catch (err: any) {
      toast({ title: "Event Creation Failed", description: err.message, variant: "error" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Volunteer Coordination & Skill Matching</h1>
          <p className="text-xs text-slate-500">Match open field tasks with registered volunteers and create geo-fenced attendance events.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setEventOpen(true)}>
            <MapPin className="h-4 w-4 text-emerald-600" /> New Field Event
          </Button>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Create Field Task
          </Button>
        </div>
      </div>

      <Card className="p-5">
        <h2 className="text-base font-bold text-slate-900">Geo-Fenced Field Events ({events.length})</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          {events.map((ev) => (
            <div key={ev.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">{ev.title}</span>
                <StatusBadge status={ev.status} />
              </div>
              <p className="text-slate-600">{ev.location_name}</p>
              <p className="font-mono text-[11px] text-slate-500">
                Coords: {ev.latitude}, {ev.longitude} · Radius: {ev.allowed_radius_meters}m
              </p>
              <p className="text-[11px] text-slate-500">
                {formatDateTime(ev.start_time)} → {formatDateTime(ev.end_time)}
              </p>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="text-base font-bold text-slate-900">Field Tasks & AI Skill Matching</h2>
        <div className="mt-4 space-y-3">
          {tasks.map((t) => (
            <div key={t.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-slate-900">{t.title}</span>
                  <StatusBadge status={t.priority} />
                  <StatusBadge status={t.status} />
                </div>
                <p className="text-xs text-slate-600">{t.description}</p>
                <p className="text-[11px] text-slate-500">
                  Location: <b>{t.preferred_location}</b> · Skills: {t.required_skills.join(", ") || "General"}
                </p>
                {t.assigned_volunteer_name && (
                  <p className="text-xs text-emerald-700 font-medium">
                    Assigned to {t.assigned_volunteer_name} ({t.match_score}% match) — {t.match_explanation}
                  </p>
                )}
              </div>
              <Button size="sm" variant="outline" onClick={() => openMatcher(t)}>
                <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                Find Best Match
              </Button>
            </div>
          ))}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-sm font-bold text-slate-900">Registered Volunteers ({volunteers.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Volunteer</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Availability</th>
                <th className="px-4 py-3">Skills</th>
                <th className="px-4 py-3">Logged Hours</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {volunteers.map((v) => (
                <tr key={v.id}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{v.full_name}</p>
                    <p className="text-[11px] text-slate-500">{v.email}</p>
                  </td>
                  <td className="px-4 py-3">{v.preferred_location}</td>
                  <td className="px-4 py-3 font-mono">{v.availability}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {v.skills.map((s) => (
                        <span key={s.name} className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                          {s.name} ({s.proficiency}/5)
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-semibold">{v.total_hours} hrs</td>
                  <td className="px-4 py-3"><StatusBadge status={v.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={!!matchModalTask} onClose={() => setMatchModalTask(null)} title={`Skill Match Rankings: ${matchModalTask?.title}`}>
        <div className="space-y-3">
          {candidates.map((c) => (
            <div key={c.volunteer_id} className="rounded-xl border border-slate-200 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-slate-900">{c.full_name}</span>
                <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-xs font-bold text-white">
                  {c.match_score}% Match
                </span>
              </div>
              <p className="text-[11px] text-slate-600">{c.match_explanation}</p>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-500">{c.skills.join(", ")}</span>
                <Button size="sm" onClick={() => matchModalTask && assignVolunteer(matchModalTask.id, c.volunteer_id)}>
                  <UserCheck className="h-3.5 w-3.5" /> Assign
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Modal>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Volunteer Task">
        <form onSubmit={createTask} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Task Title</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Location</label>
              <input required value={location} onChange={(e) => setLocation(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Required Skills (comma-separated)</label>
            <input value={skillsText} onChange={(e) => setSkillsText(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Description</label>
            <textarea rows={2} required minLength={5} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Create Task</Button>
          </div>
        </form>
      </Modal>

      <Modal open={eventOpen} onClose={() => setEventOpen(false)} title="Create Geo-Fenced Field Event">
        <form onSubmit={createEvent} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Event Title</label>
            <input required minLength={3} value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="e.g. Indiranagar Blood Drive Check-in" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Site / Venue Name</label>
              <input required value={evLocationName} onChange={(e) => setEvLocationName(e.target.value)} placeholder="e.g. Bengaluru Relief Center" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Link Campaign (Optional)</label>
              <select value={evCampaignId} onChange={(e) => setEvCampaignId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <option value="">None</option>
                {campaigns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">Geofence Coordinates</span>
            <Button type="button" size="sm" variant="outline" onClick={detectEventLocation}>
              <Compass className="h-3.5 w-3.5 text-emerald-600" /> Use My Browser GPS
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Latitude</label>
              <input type="number" step="any" required value={evLat} onChange={(e) => setEvLat(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Longitude</label>
              <input type="number" step="any" required value={evLng} onChange={(e) => setEvLng(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600">Radius (meters)</label>
              <input type="number" min={50} max={50000} required value={evRadius} onChange={(e) => setEvRadius(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs" />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">Start Time</label>
              <input type="datetime-local" required value={evStart} onChange={(e) => setEvStart(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">End Time</label>
              <input type="datetime-local" required value={evEnd} onChange={(e) => setEvEnd(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">Description</label>
            <textarea rows={2} required minLength={5} value={evDesc} onChange={(e) => setEvDesc(e.target.value)} placeholder="Field activity instructions for volunteers" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEventOpen(false)}>Cancel</Button>
            <Button type="submit">Create Field Event</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
