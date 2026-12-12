"use client";
import { signOut, useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import CrmSidebar from "@/components/CrmSidebar";
import NotificationBell from "@/components/NotificationBell";
import GlobalSearch from "@/components/GlobalSearch";
import { Loader2 } from "lucide-react";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const router = useRouter();

  // A session without a role means the account was deactivated or deleted.
  const disabled = status === "authenticated" && !(session?.user as any)?.role;
  useEffect(() => {
    if (status === "unauthenticated") router.push("/login");
    if (disabled) signOut({ callbackUrl: "/login" });
  }, [status, disabled, router]);

  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }
  if (!session || disabled) return null;

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <CrmSidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-14 border-b border-border bg-card flex items-center pl-16 pr-4 lg:px-6 gap-3 shrink-0">
          <div className="flex-1 min-w-0"><GlobalSearch /></div>
          <div className="flex items-center gap-2">
            <NotificationBell />
            <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-primary text-sm font-bold">
              {session.user?.name?.[0]?.toUpperCase() ?? "U"}
            </div>
            <div className="hidden sm:block">
              <p className="text-xs font-medium text-foreground leading-tight">{session.user?.name}</p>
              <p className="text-[10px] text-muted-foreground capitalize">{((session.user as any)?.role ?? "").toLowerCase().replace("_"," ")}</p>
            </div>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
