"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import CrmSidebar from "@/components/CrmSidebar";
import { Loader2 } from "lucide-react";
import { AuthContext, useAuthState } from "@/hooks/useAuth";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const auth = useAuthState();
  const router = useRouter();

  useEffect(() => {
    if (!auth.loading && !auth.user) router.push("/login");
  }, [auth.loading, auth.user, router]);

  if (auth.loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }
  if (!auth.user) return null;

  return (
    <AuthContext.Provider value={auth}>
      <div className="flex h-screen bg-background overflow-hidden">
        <CrmSidebar />
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header className="h-14 border-b border-border bg-card flex items-center px-6 gap-3 shrink-0">
            <div className="flex-1" />
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-primary text-sm font-bold">
                {auth.user.name?.[0]?.toUpperCase() ?? auth.user.email[0].toUpperCase()}
              </div>
              <div className="hidden sm:block">
                <p className="text-xs font-medium text-foreground leading-tight">{auth.user.name ?? auth.user.email}</p>
                <p className="text-[10px] text-muted-foreground capitalize">{auth.user.role.toLowerCase().replace("_"," ")}</p>
              </div>
            </div>
          </header>
          <main className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
        </div>
      </div>
    </AuthContext.Provider>
  );
}
