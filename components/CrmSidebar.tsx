"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { useTheme } from "@/components/ThemeProvider";
import {
  LayoutDashboard, TrendingUp, Users, Handshake,
  DollarSign, CheckSquare, BarChart2, LogOut,
  Menu, X, Sun, Moon, ChevronRight, Inbox, UserCog, Settings, UserCircle, PieChart, History, Plug, FileText
} from "lucide-react";
import { BrandMark, useBranding } from "@/components/Branding";

const NAV = [
  { href:"/dashboard",             label:"Dashboard",   icon:LayoutDashboard, roles:["ADMIN","SALES_REP","PARTNER"] },
  { href:"/dashboard/leads",       label:"Leads",       icon:Inbox,           roles:["ADMIN","PARTNER"] },
  { href:"/dashboard/deals",       label:"Deals",       icon:TrendingUp,      roles:["ADMIN","SALES_REP","PARTNER"] },
  { href:"/dashboard/proposals",   label:"Proposals",   icon:FileText,        roles:["ADMIN","SALES_REP"] },
  { href:"/dashboard/clients",     label:"Clients",     icon:Users,           roles:["ADMIN","SALES_REP"] },
  { href:"/dashboard/partners",    label:"Partners",    icon:Handshake,       roles:["ADMIN"] },
  { href:"/dashboard/commissions", label:"Commissions", icon:DollarSign,      roles:["ADMIN","SALES_REP","PARTNER"] },
  { href:"/dashboard/tasks",       label:"Tasks",       icon:CheckSquare,     roles:["ADMIN","SALES_REP"] },
  { href:"/dashboard/reports",     label:"Reports",     icon:PieChart,        roles:["ADMIN","SALES_REP"] },
  { href:"/dashboard/revenue",     label:"Revenue",     icon:BarChart2,       roles:["ADMIN"] },
  { href:"/dashboard/team",        label:"Team",        icon:UserCog,         roles:["ADMIN"] },
  { href:"/dashboard/audit",       label:"Audit log",   icon:History,         roles:["ADMIN"] },
  { href:"/dashboard/developers",  label:"API & webhooks", icon:Plug,        roles:["ADMIN"] },
  { href:"/dashboard/settings",    label:"Settings",    icon:Settings,        roles:["ADMIN"] },
  { href:"/dashboard/account",     label:"My Account",  icon:UserCircle,      roles:["ADMIN","SALES_REP","PARTNER"] },
];

export default function CrmSidebar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  const { theme, toggle } = useTheme();
  const branding = useBranding();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const role = (session?.user as any)?.role ?? "";
  const filtered = NAV.filter(n => n.roles.includes(role));

  const SidebarInner = () => (
    <div className="flex flex-col h-full bg-sidebar border-r border-sidebar-border">
      {/* Logo */}
      <div className={`flex items-center gap-3 px-4 h-16 border-b border-sidebar-border shrink-0 ${collapsed?"justify-center":""}`}>
        <BrandMark size={32} branding={branding} />
        {!collapsed && (
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground leading-tight truncate">{branding.agencyName}</p>
            <p className="text-[10px] text-muted-foreground">CRM</p>
          </div>
        )}
        <button onClick={() => setCollapsed(c=>!c)} className="ml-auto p-1 rounded hover:bg-accent hidden lg:block">
          <Menu className="w-4 h-4 text-muted-foreground" />
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
        {filtered.map(item => {
          const active = pathname === item.href || (item.href !== "/dashboard" && pathname?.startsWith(item.href));
          return (
            <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all cursor-pointer
                ${active ? "bg-primary/10 text-primary" : "text-sidebar-foreground hover:bg-accent hover:text-accent-foreground"}
                ${collapsed ? "justify-center" : ""}`}>
              <item.icon className={`w-4 h-4 shrink-0 ${active?"text-primary":""}`} />
              {!collapsed && <span>{item.label}</span>}
              {!collapsed && active && <ChevronRight className="w-3 h-3 ml-auto text-primary" />}
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="p-3 border-t border-sidebar-border space-y-1 shrink-0">
        <button onClick={toggle} className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-sidebar-foreground hover:bg-accent transition-colors ${collapsed?"justify-center":""}`}>
          {theme==="dark" ? <Sun className="w-4 h-4 shrink-0"/> : <Moon className="w-4 h-4 shrink-0"/>}
          {!collapsed && <span>{theme==="dark"?"Light Mode":"Dark Mode"}</span>}
        </button>
        <div className={`flex items-center gap-2 px-3 py-2 ${collapsed?"justify-center":""}`}>
          <div className="w-7 h-7 rounded-full bg-primary/20 flex items-center justify-center text-primary text-xs font-bold shrink-0">
            {session?.user?.name?.[0]?.toUpperCase()??"U"}
          </div>
          {!collapsed && (
            <>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-foreground truncate">{session?.user?.name}</p>
                <p className="text-[10px] text-muted-foreground capitalize">{role.toLowerCase().replace("_"," ")}</p>
              </div>
              <button onClick={() => signOut({ callbackUrl:"/login" })} className="p-1 rounded hover:bg-destructive/10 hover:text-destructive transition-colors">
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop */}
      <aside className={`hidden lg:flex flex-col transition-all duration-200 shrink-0 ${collapsed?"w-16":"w-60"}`}>
        <SidebarInner />
      </aside>
      {/* Mobile toggle */}
      <button onClick={() => setMobileOpen(o=>!o)} className="lg:hidden fixed top-3 left-3 z-50 p-2 bg-card border border-border rounded-lg shadow-sm">
        {mobileOpen ? <X className="w-5 h-5"/> : <Menu className="w-5 h-5"/>}
      </button>
      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-60 z-50"><SidebarInner /></aside>
        </div>
      )}
    </>
  );
}
