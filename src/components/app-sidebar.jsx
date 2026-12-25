import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import {
  SquareTerminal,
  Bot,
  Settings2,
  LogOut,
} from "lucide-react";
import bslogo from "../assets/BsoftheaderLogo.png";
import {
  FiClipboard,
  FiArrowRightCircle,
  FiArrowLeftCircle,
  FiRotateCw,
  FiEdit,
  FiFileText,
  FiBarChart2,
  FiTrendingUp,
  FiLayers,
  FiShoppingBag,
  FiPackage,
} from "react-icons/fi";

import { NavMain } from "./nav-main";
import useAuth from "@/hooks/useAuth";
import { getUserAuthorizations, MENU_AUTH_MAPPING, hasUserAuthorization, hasUserAuthorizationByName } from "@/utils/utils";

export function AppSidebar() {
  const { logout } = useAuth();
  const userDetails = JSON.parse(localStorage.getItem("userDetails"));

  // Check if user has authorization for a specific menu item
  const hasAuthorization = (menuTitle) => {
    if (menuTitle === "Replenishment") {
      return (
        hasUserAuthorization("F10017") ||
        hasUserAuthorization("F10012") ||
        hasUserAuthorizationByName("Replenishment") ||
        hasUserAuthorizationByName("Purchase Requisition")
      );
    }

    const authCode = MENU_AUTH_MAPPING[menuTitle];
    if (!authCode) return true; // If no auth code mapped, allow access
    
    // First try exact code match
    if (hasUserAuthorization(authCode)) {
      return true;
    }
    
    // If no exact match, try "starts with" logic for names
    // This handles cases like "Stock Movement" matching "Stock Movement - Detail"
    return hasUserAuthorizationByName(menuTitle);
  };

  // Filter menu items based on user authorizations
  const getFilteredNavMain = () => {
    const userAuths = getUserAuthorizations();
    
    // Operations (non-report) items for Stock Control, gated by authorization (incl. Stock Take F10015)
    const operationsItems = [
      { title: "Goods Receive Note", url: "/goods-receive-note", icon: FiClipboard },
      { title: "Goods Transfer Out", url: "/goods-transfer-out", icon: FiArrowRightCircle },
      { title: "Goods Transfer In", url: "/goods-transfer-in", icon: FiArrowLeftCircle },
      { title: "Goods Return Note", url: "/goods-return-note", icon: FiRotateCw },
      { title: "Stock Adjustment", url: "/stock-adjustment", icon: FiEdit },
      { title: "Stock Usage Memo", url: "/stock-usage-memo", icon: FiFileText },
      { title: "Stock Balance", url: "/stock-balance-live", icon: FiLayers },
      { title: "Purchase Requisition", url: "/purchase-requisition", icon: FiShoppingBag },
      { title: "Stock Take", url: "/stock-take", icon: FiEdit },
      { title: "Item Master", url: "/item-master", icon: FiPackage },
    ].filter(item => hasAuthorization(item.title));


    // Report items (shown under Reports compartment)
    const reportItems = [
      { title: "Stock Balance Report", url: "/stock-balance", icon: FiBarChart2 },
      { title: "Stock Movement Report", url: "/stock-movement", icon: FiTrendingUp },
      { title: "Replenishment", url: "/replenishment-report", icon: FiLayers },
    ].filter(item => hasAuthorization(item.title));

    // If no authorizations found, show all menu items (fallback)
    if (!userAuths || userAuths.length === 0) {
      const fallbackStockControlItems = [
        { title: "Goods Receive Note", url: "/goods-receive-note", icon: FiClipboard },
        { title: "Goods Transfer Out", url: "/goods-transfer-out", icon: FiArrowRightCircle },
        { title: "Goods Transfer In", url: "/goods-transfer-in", icon: FiArrowLeftCircle },
        { title: "Goods Return Note", url: "/goods-return-note", icon: FiRotateCw },
        { title: "Stock Adjustment", url: "/stock-adjustment", icon: FiEdit },
        { title: "Stock Usage Memo", url: "/stock-usage-memo", icon: FiFileText },
        { title: "Stock Balance", url: "/stock-balance-live", icon: FiLayers },
        { title: "Stock Take", url: "/stock-take", icon: FiEdit },
        // { title: "Item Master", url: "/item-master", icon: FiPackage },
      ];
      const fallbackReportItems = [
        { title: "Stock Balance Report", url: "/stock-balance", icon: FiBarChart2 },
        { title: "Stock Movement Report", url: "/stock-movement", icon: FiTrendingUp },
        { title: "Replenishment", url: "/replenishment-report", icon: FiLayers },
      ];
      return [
        { title: "Dashboard", url: "/dashboard", icon: SquareTerminal, isActive: true },
        { title: "Stock Control ", url: "#", icon: Bot, items: fallbackStockControlItems },

        ...(fallbackReportItems.length > 0 ? [{ title: "Reports", url: "#", icon: FiBarChart2, items: fallbackReportItems }] : []),
        ...(userDetails?.isSettingEnabled === "Y" ? [{ title: "Settings", url: "/settings", icon: Settings2 }] : []),

      ];
    }

    const stockControlItems = [...operationsItems];

    return [
      {
        title: "Dashboard",
        url: "/dashboard",
        icon: SquareTerminal,
        isActive: true,
      },
      ...((stockControlItems.length > 0) ? [{
        title: "Stock Control ",
        url: "#",
        icon: Bot,
        items: stockControlItems,
      }] : []),
      ...(reportItems.length > 0 ? [{
        title: "Reports",
        url: "#",
        icon: FiBarChart2,
        items: reportItems,
      }] : []),
      // Only show Settings if user has isSettingEnabled = "Y"
      ...(userDetails?.isSettingEnabled === "Y" ? [{
        title: "Settings",
        url: "/settings",
        icon: Settings2,
      }] : []),
      // { title: "Purchase Requisition", url: "/purchase-requisition", icon: FiShoppingBag },

    ];
  };

  const navMain = getFilteredNavMain();

  return (
    <Sidebar
      className="border-r border-sidebar-border"
      collapsible="icon"
      variant="sidebar"
      defaultValue="dashboard"
    >
      <SidebarHeader className="px-4 pt-4 pb-2">
        <img
          src={bslogo}
          alt="Beautesoft"
          className="w-36 h-auto object-contain"
        />
        <p className="px-1 text-sm font-semibold tracking-wide text-sidebar-foreground">
          Inventory
        </p>
      </SidebarHeader>
      <SidebarContent className="px-1">
        <SidebarGroup>
          <SidebarGroupContent>
            <NavMain items={navMain} />
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              type="button"
              tooltip="Logout"
              className="hover:bg-sidebar-accent"
              onClick={() => logout()}
            >
              <LogOut className="text-primary h-4 w-4" />
              <span>Logout</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
