import React from "react";
import { Outlet } from "react-router-dom";
import { AppSidebar } from "./components/app-sidebar";
import { SidebarTrigger } from "./components/ui/sidebar";
import { BreadcrumbNav } from "./components/breadCrumbs";
import { User, MapPin } from "lucide-react";
import { Toaster } from "sonner";
import VersionStamp from "./components/VersionStamp";

const Layout = () => {
  const userDetails = JSON.parse(localStorage.getItem("userDetails"));
  const userName = userDetails?.username || "User";
  const siteName = userDetails?.siteName || "Site Name";
  const initials = String(userName).trim().slice(0, 1).toUpperCase() || "U";

  return (
    <>
      <Toaster richColors />
      <div className="flex w-full h-screen overflow-hidden bg-background">
        <AppSidebar />
        <div className="flex flex-col flex-1 min-w-0">
          <header className="flex items-center justify-between gap-3 h-14 px-4 bg-card/90 backdrop-blur-sm border-b border-border">
            <div className="flex items-center min-w-0 gap-1">
              <SidebarTrigger />
              <BreadcrumbNav />
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="hidden sm:flex items-center gap-1.5 rounded-full border border-border bg-muted/70 px-3 py-1">
                <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                <span className="text-xs font-medium text-muted-foreground max-w-[180px] truncate">
                  {siteName}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="hidden md:inline text-sm font-medium text-foreground">
                  {userName}
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-semibold">
                  {initials}
                </div>
                <User className="sr-only" />
              </div>
            </div>
          </header>
          <main className="flex-1 min-h-0 px-4 md:px-6 overflow-auto">
            <Outlet />
          </main>

          <div className="flex justify-center py-1.5 bg-card border-t border-border">
            <VersionStamp compact />
          </div>
        </div>
      </div>
    </>
  );
};

export default Layout;
