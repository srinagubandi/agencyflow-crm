"use client";
import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import { Plus, X, CheckSquare, Square, AlertTriangle, Clock } from "lucide-react";
import { toast } from "sonner";
import AddToCalendar from "@/components/AddToCalendar";
import { format, isPast, isToday } from "date-fns";

const PRIORITY_STYLES: Record<string,string> = {
  LOW:"bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  MEDIUM:"bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
  HIGH:"bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
};

function TaskModal({ task, users, deals, currentUserId, onClose, onSaved }: any) {
  const [form, setForm] = useState({ title:task?.title??"", description:task?.description??"", assigneeId:task?.assigneeId??currentUserId, dealId:task?.dealId??"", priority:task?.priority??"MEDIUM", dueDate:task?.dueDate?format(new Date(task.dueDate),"yyyy-MM-dd"):"" });
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    const body = {...form, dealId:form.dealId||null};
    const r = await fetch(task?`/api/tasks/${task.id}`:"/api/tasks", { method:task?"PUT":"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body) });
    setSaving(false);
    if (r.ok) { toast.success(task?"Task updated":"Task created"); onSaved(); onClose(); } else toast.error("Failed");
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-card border border-border rounded-xl shadow-xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-base font-semibold">{task?"Edit Task":"New Task"}</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-accent"><X className="w-4 h-4"/></button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-3">
          <div><label className="text-xs font-medium text-muted-foreground">Title *</label><input required className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.title} onChange={e=>setForm(f=>({...f,title:e.target.value}))}/></div>
          <div><label className="text-xs font-medium text-muted-foreground">Description</label><textarea rows={2} className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring resize-none" value={form.description} onChange={e=>setForm(f=>({...f,description:e.target.value}))}/></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs font-medium text-muted-foreground">Assignee</label>
              <select className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.assigneeId} onChange={e=>setForm(f=>({...f,assigneeId:e.target.value}))}>
                {users.map((u:any)=><option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
            <div><label className="text-xs font-medium text-muted-foreground">Priority</label>
              <select className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.priority} onChange={e=>setForm(f=>({...f,priority:e.target.value}))}>
                <option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option></select></div>
          </div>
          <div><label className="text-xs font-medium text-muted-foreground">Due Date</label><input type="date" className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.dueDate} onChange={e=>setForm(f=>({...f,dueDate:e.target.value}))}/></div>
          <div><label className="text-xs font-medium text-muted-foreground">Linked Deal (optional)</label>
            <select className="mt-1 w-full border border-input rounded-lg px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-ring" value={form.dealId} onChange={e=>setForm(f=>({...f,dealId:e.target.value}))}>
              <option value="">None</option>{deals.map((d:any)=><option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
          <div className="flex gap-2 justify-end pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm border border-border hover:bg-accent">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg text-sm bg-primary text-white font-semibold hover:bg-primary/90 disabled:opacity-50">{saving?"Saving...":task?"Update":"Create"}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function TasksPage() {
  const { data: session } = useSession();
  const userId = (session?.user as any)?.id ?? "";
  const role = (session?.user as any)?.role ?? "SALES_REP";
  const [tasks, setTasks] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [deals, setDeals] = useState<any[]>([]);
  const [filter, setFilter] = useState("all");
  const [showModal, setShowModal] = useState(false);
  const [editTask, setEditTask] = useState<any>(null);
  const load = useCallback(async () => {
    const [t,u,d] = await Promise.all([fetch("/api/tasks").then(r=>r.json()),fetch("/api/users").then(r=>r.json()),fetch("/api/deals").then(r=>r.json())]);
    setTasks(Array.isArray(t)?t:[]); setUsers(Array.isArray(u)?u:[]); setDeals(Array.isArray(d)?d:[]);
  }, []);
  useEffect(() => { load(); }, [load]);
  const toggleComplete = async (t: any) => {
    await fetch(`/api/tasks/${t.id}`, { method:"PUT", headers:{"Content-Type":"application/json"}, body:JSON.stringify({completed:!t.completed}) });
    load();
  };
  const del = async (id: string) => {
    if (!confirm("Delete task?")) return;
    const r = await fetch(`/api/tasks/${id}`, { method:"DELETE" });
    if (r.ok) toast.success("Task deleted"); else toast.error("You can only delete tasks you created");
    load();
  };
  const overdue = tasks.filter(t=>!t.completed&&t.dueDate&&isPast(new Date(t.dueDate))&&!isToday(new Date(t.dueDate))).length;
  const filtered = tasks.filter(t=>{
    if (filter==="mine") return t.assigneeId===userId;
    if (filter==="overdue") return !t.completed&&t.dueDate&&isPast(new Date(t.dueDate))&&!isToday(new Date(t.dueDate));
    return true;
  });
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div><h1 className="text-2xl font-bold text-foreground">Tasks</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {overdue>0&&<span className="text-red-500 font-medium">{overdue} overdue · </span>}
            {tasks.filter(t=>!t.completed).length} pending
          </p>
        </div>
        <button onClick={()=>{setEditTask(null);setShowModal(true);}} className="flex items-center gap-1.5 h-8 px-3 bg-primary text-white rounded-lg text-sm font-medium hover:bg-primary/90 active:scale-[0.98] transition-all"><Plus className="w-4 h-4"/>New Task</button>
      </div>
      <div className="flex gap-1 border-b border-border">
        {["all","mine","overdue"].map(f=>(
          <button key={f} onClick={()=>setFilter(f)} className={`px-4 py-2 text-sm font-medium capitalize transition-colors border-b-2 -mb-px ${filter===f?"border-primary text-primary":"border-transparent text-muted-foreground hover:text-foreground"}`}>{f}</button>
        ))}
      </div>
      <div className="space-y-2">
        {filtered.map(t=>{
          const isOverdue=!t.completed&&t.dueDate&&isPast(new Date(t.dueDate))&&!isToday(new Date(t.dueDate));
          return (
            <div key={t.id} className={`bg-card border rounded-xl p-4 flex items-start gap-3 transition-all ${isOverdue?"border-red-300 dark:border-red-800":"border-border"}`}>
              <button onClick={()=>toggleComplete(t)} className="mt-0.5 shrink-0">
                {t.completed?<CheckSquare className="w-4 h-4 text-primary"/>:<Square className="w-4 h-4 text-muted-foreground"/>}
              </button>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-medium ${t.completed?"line-through text-muted-foreground":"text-foreground"}`}>{t.title}</p>
                {t.description&&<p className="text-xs text-muted-foreground mt-0.5">{t.description}</p>}
                <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${PRIORITY_STYLES[t.priority]}`}>{t.priority}</span>
                  {t.assignee&&<span className="text-xs text-muted-foreground">→ {t.assignee.name}</span>}
                  {t.deal&&<span className="text-xs text-muted-foreground">📋 {t.deal.name}</span>}
                  {t.dueDate&&<span className={`text-xs flex items-center gap-1 ${isOverdue?"text-red-500 font-medium":"text-muted-foreground"}`}>
                    {isOverdue?<AlertTriangle className="w-3 h-3"/>:<Clock className="w-3 h-3"/>}{format(new Date(t.dueDate),"MMM d, yyyy")}
                  </span>}
                </div>
              </div>
              <div className="flex gap-2 shrink-0 items-start">
                {t.dueDate&&!t.completed&&<AddToCalendar uid={`task-${t.id}@crm`} label="Calendar" event={{ allDay: true, date: new Date(t.dueDate).toISOString().slice(0,10), title: t.title, details: [t.description, t.deal?`Deal: ${t.deal.name}`:null, `${typeof window!=="undefined"?window.location.origin:""}/dashboard/tasks`].filter(Boolean).join("\n\n") }}/>}
                <button onClick={()=>{setEditTask(t);setShowModal(true);}} className="text-xs text-primary hover:underline">Edit</button>
                <button onClick={()=>del(t.id)} className="text-xs text-destructive hover:underline">Delete</button>
              </div>
            </div>
          );
        })}
        {filtered.length===0&&<div className="py-12 text-center text-muted-foreground">No tasks found</div>}
      </div>
      {showModal&&<TaskModal task={editTask} users={users} deals={deals} currentUserId={userId} onClose={()=>{setShowModal(false);setEditTask(null);}} onSaved={load}/>}
    </div>
  );
}
