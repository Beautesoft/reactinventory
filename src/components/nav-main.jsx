import { ChevronRight } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@/components/ui/sidebar";
import { Link, useLocation } from "react-router-dom";

function isPathActive(pathname, url) {
  if (!url || url === "#") return false;
  if (url === "/dashboard") {
    return pathname === "/" || pathname === "/dashboard";
  }
  return pathname === url || pathname.startsWith(`${url}/`);
}

export function NavMain({ items }) {
  const { pathname } = useLocation();

  return (
    <SidebarGroup>
      <SidebarMenu>
        {items.map((item) => {
          const childActive = item.items?.some((subItem) =>
            isPathActive(pathname, subItem.url)
          );
          const itemActive = isPathActive(pathname, item.url) || childActive;

          return item.items?.length ? (
            <Collapsible
              key={item.title}
              asChild
              defaultOpen={itemActive || item.isActive}
              className="group/collapsible"
            >
              <SidebarMenuItem className="w-full">
                <CollapsibleTrigger asChild>
                  <SidebarMenuButton
                    className="w-full mb-1 hover:bg-sidebar-accent font-medium"
                    tooltip={item.title}
                    isActive={itemActive}
                  >
                    {item.icon && (
                      <item.icon className="text-primary h-4 w-4" />
                    )}
                    <span className="font-medium text-sidebar-foreground text-sm">
                      {item.title}
                    </span>
                    <ChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90 text-muted-foreground" />
                  </SidebarMenuButton>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <SidebarMenuSub>
                    {item.items.map((subItem) => {
                      const subActive = isPathActive(pathname, subItem.url);
                      return (
                        <SidebarMenuSubItem key={subItem.title}>
                          <SidebarMenuSubButton
                            className="w-full mb-0.5 py-2 hover:bg-sidebar-accent font-medium data-[active=true]:bg-primary/10 data-[active=true]:text-primary"
                            size="md"
                            isActive={subActive}
                            asChild
                          >
                            <Link to={subItem.url}>
                              <span className={`text-[13px] break-words whitespace-normal ${subActive ? "text-primary font-medium" : "text-sidebar-foreground/80"}`}>
                                {subItem.title}
                              </span>
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      );
                    })}
                  </SidebarMenuSub>
                </CollapsibleContent>
              </SidebarMenuItem>
            </Collapsible>
          ) : item.onClick ? (
            <SidebarMenuItem className="w-full" key={item.title}>
              <SidebarMenuButton
                type="button"
                className="w-full mb-1 hover:bg-sidebar-accent font-medium"
                tooltip={item.title}
                onClick={item.onClick}
              >
                {item.icon && (
                  <item.icon className="text-primary h-4 w-4" />
                )}
                <span className="text-sidebar-foreground">{item.title}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ) : (
            <SidebarMenuItem className="w-full" key={item.title}>
              <SidebarMenuButton
                className="w-full mb-1 hover:bg-sidebar-accent font-medium"
                asChild
                tooltip={item.title}
                isActive={itemActive}
              >
                <Link to={item.url}>
                  {item.icon && (
                    <item.icon className="text-primary h-4 w-4" />
                  )}
                  <span className="text-sidebar-foreground">{item.title}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
}
