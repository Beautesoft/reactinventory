import { useLocation, Link } from "react-router-dom";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { ChevronRight } from "lucide-react";

const STOCK_CONTROL = { path: "#", label: "Stock Control" };
const REPORTS = { path: "#", label: "Reports" };

const routeConfig = [
  { path: "/dashboard", crumbs: [{ label: "Dashboard" }] },
  { path: "/goods-receive-note/print", crumbs: [STOCK_CONTROL, { path: "/goods-receive-note", label: "Goods Receive Note" }, { label: "Print GRN" }] },
  { path: "/goods-receive-note/details", crumbs: [STOCK_CONTROL, { path: "/goods-receive-note", label: "Goods Receive Note" }, { label: "GRN Details" }] },
  { path: "/goods-receive-note/edit", crumbs: [STOCK_CONTROL, { path: "/goods-receive-note", label: "Goods Receive Note" }, { label: "Edit GRN" }] },
  { path: "/goods-receive-note/add", crumbs: [STOCK_CONTROL, { path: "/goods-receive-note", label: "Goods Receive Note" }, { label: "Add GRN" }] },
  { path: "/goods-receive-note", crumbs: [STOCK_CONTROL, { label: "Goods Receive Note" }] },
  { path: "/goods-transfer-out/print", crumbs: [STOCK_CONTROL, { path: "/goods-transfer-out", label: "Goods Transfer Out" }, { label: "Print GTO" }] },
  { path: "/goods-transfer-out/details", crumbs: [STOCK_CONTROL, { path: "/goods-transfer-out", label: "Goods Transfer Out" }, { label: "GTO Details" }] },
  { path: "/goods-transfer-out/edit", crumbs: [STOCK_CONTROL, { path: "/goods-transfer-out", label: "Goods Transfer Out" }, { label: "Edit GTO" }] },
  { path: "/goods-transfer-out/add", crumbs: [STOCK_CONTROL, { path: "/goods-transfer-out", label: "Goods Transfer Out" }, { label: "Add GTO" }] },
  { path: "/goods-transfer-out", crumbs: [STOCK_CONTROL, { label: "Goods Transfer Out" }] },
  { path: "/goods-transfer-in/print", crumbs: [STOCK_CONTROL, { path: "/goods-transfer-in", label: "Goods Transfer In" }, { label: "Print GTI" }] },
  { path: "/goods-transfer-in/details", crumbs: [STOCK_CONTROL, { path: "/goods-transfer-in", label: "Goods Transfer In" }, { label: "GTI Details" }] },
  { path: "/goods-transfer-in/edit", crumbs: [STOCK_CONTROL, { path: "/goods-transfer-in", label: "Goods Transfer In" }, { label: "Edit GTI" }] },
  { path: "/goods-transfer-in/add", crumbs: [STOCK_CONTROL, { path: "/goods-transfer-in", label: "Goods Transfer In" }, { label: "Add GTI" }] },
  { path: "/goods-transfer-in", crumbs: [STOCK_CONTROL, { label: "Goods Transfer In" }] },
  { path: "/goods-return-note/print", crumbs: [STOCK_CONTROL, { path: "/goods-return-note", label: "Goods Return Note" }, { label: "Print Return" }] },
  { path: "/goods-return-note/details", crumbs: [STOCK_CONTROL, { path: "/goods-return-note", label: "Goods Return Note" }, { label: "Return Details" }] },
  { path: "/goods-return-note/edit", crumbs: [STOCK_CONTROL, { path: "/goods-return-note", label: "Goods Return Note" }, { label: "Edit Return" }] },
  { path: "/goods-return-note/add", crumbs: [STOCK_CONTROL, { path: "/goods-return-note", label: "Goods Return Note" }, { label: "Add Return" }] },
  { path: "/goods-return-note", crumbs: [STOCK_CONTROL, { label: "Goods Return Note" }] },
  { path: "/stock-adjustment/print", crumbs: [STOCK_CONTROL, { path: "/stock-adjustment", label: "Stock Adjustment" }, { label: "Print Adjustment" }] },
  { path: "/stock-adjustment/details", crumbs: [STOCK_CONTROL, { path: "/stock-adjustment", label: "Stock Adjustment" }, { label: "Adjustment Details" }] },
  { path: "/stock-adjustment/edit", crumbs: [STOCK_CONTROL, { path: "/stock-adjustment", label: "Stock Adjustment" }, { label: "Edit Adjustment" }] },
  { path: "/stock-adjustment/add", crumbs: [STOCK_CONTROL, { path: "/stock-adjustment", label: "Stock Adjustment" }, { label: "Add Adjustment" }] },
  { path: "/stock-adjustment", crumbs: [STOCK_CONTROL, { label: "Stock Adjustment" }] },
  { path: "/stock-usage-memo/print", crumbs: [STOCK_CONTROL, { path: "/stock-usage-memo", label: "Stock Usage Memo" }, { label: "Print Usage Memo" }] },
  { path: "/stock-usage-memo/details", crumbs: [STOCK_CONTROL, { path: "/stock-usage-memo", label: "Stock Usage Memo" }, { label: "Usage Memo Details" }] },
  { path: "/stock-usage-memo/edit", crumbs: [STOCK_CONTROL, { path: "/stock-usage-memo", label: "Stock Usage Memo" }, { label: "Edit Usage Memo" }] },
  { path: "/stock-usage-memo/add", crumbs: [STOCK_CONTROL, { path: "/stock-usage-memo", label: "Stock Usage Memo" }, { label: "Add Usage Memo" }] },
  { path: "/stock-usage-memo", crumbs: [STOCK_CONTROL, { label: "Stock Usage Memo" }] },
  { path: "/stock-take/print", crumbs: [STOCK_CONTROL, { path: "/stock-take", label: "Stock Take" }, { label: "Print Stock Take" }] },
  { path: "/stock-take/details", crumbs: [STOCK_CONTROL, { path: "/stock-take", label: "Stock Take" }, { label: "Stock Take Details" }] },
  { path: "/stock-take/edit", crumbs: [STOCK_CONTROL, { path: "/stock-take", label: "Stock Take" }, { label: "Edit Stock Take" }] },
  { path: "/stock-take/add", crumbs: [STOCK_CONTROL, { path: "/stock-take", label: "Stock Take" }, { label: "Add Stock Take" }] },
  { path: "/stock-take", crumbs: [STOCK_CONTROL, { label: "Stock Take" }] },
  { path: "/stock-balance-live", crumbs: [STOCK_CONTROL, { label: "Stock Balance" }] },
  { path: "/purchase-requisition/print", crumbs: [STOCK_CONTROL, { path: "/purchase-requisition", label: "Purchase Requisition" }, { label: "Print PR" }] },
  { path: "/purchase-requisition/details", crumbs: [STOCK_CONTROL, { path: "/purchase-requisition", label: "Purchase Requisition" }, { label: "PR Details" }] },
  { path: "/purchase-requisition/edit", crumbs: [STOCK_CONTROL, { path: "/purchase-requisition", label: "Purchase Requisition" }, { label: "Edit PR" }] },
  { path: "/purchase-requisition/add", crumbs: [STOCK_CONTROL, { path: "/purchase-requisition", label: "Purchase Requisition" }, { label: "Add PR" }] },
  { path: "/purchase-requisition", crumbs: [STOCK_CONTROL, { label: "Purchase Requisition" }] },
  { path: "/item-master/edit", crumbs: [STOCK_CONTROL, { path: "/item-master", label: "Item Master" }, { label: "Edit Item" }] },
  { path: "/item-master/add", crumbs: [STOCK_CONTROL, { path: "/item-master", label: "Item Master" }, { label: "Add Item" }] },
  { path: "/item-master", crumbs: [STOCK_CONTROL, { label: "Item Master" }] },
  { path: "/purchase-order/details", crumbs: [STOCK_CONTROL, { path: "/purchase-order", label: "Purchase Order" }, { label: "PO Details" }] },
  { path: "/purchase-order/edit", crumbs: [STOCK_CONTROL, { path: "/purchase-order", label: "Purchase Order" }, { label: "Edit PO" }] },
  { path: "/purchase-order/add", crumbs: [STOCK_CONTROL, { path: "/purchase-order", label: "Purchase Order" }, { label: "Add PO" }] },
  { path: "/purchase-order", crumbs: [STOCK_CONTROL, { label: "Purchase Order" }] },
  { path: "/stock-balance", crumbs: [REPORTS, { label: "Stock Balance Report" }] },
  { path: "/stock-movement", crumbs: [REPORTS, { label: "Stock Movement Report" }] },
  { path: "/replenishment-report", crumbs: [REPORTS, { label: "Replenishment" }] },
  { path: "/settings", crumbs: [{ label: "Settings" }] },
];

function matchRoute(pathname) {
  if (pathname === "/") {
    return routeConfig.find((route) => route.path === "/dashboard");
  }
  return routeConfig.find(
    (route) => pathname === route.path || pathname.startsWith(`${route.path}/`)
  );
}

export function BreadcrumbNav() {
  const location = useLocation();
  const matched = matchRoute(location.pathname);
  const breadcrumbs = (matched?.crumbs || []).map((crumb, index, list) => ({
    path: crumb.path || location.pathname,
    label: crumb.label,
    isLast: index === list.length - 1,
  }));

  if (breadcrumbs.length === 0) {
    return null;
  }

  return (
    <Breadcrumb className="px-2 py-1">
      <BreadcrumbList className="text-sm">
        {breadcrumbs.flatMap((breadcrumb, index) => [
          <BreadcrumbItem key={`${breadcrumb.label}-${index}`} className="font-medium">
            {!breadcrumb.isLast ? (
              <BreadcrumbLink asChild>
                <Link
                  to={breadcrumb.path}
                  className={
                    breadcrumb.path === "#"
                      ? "cursor-default pointer-events-none text-muted-foreground"
                      : "text-muted-foreground hover:text-foreground cursor-pointer"
                  }
                >
                  {breadcrumb.label}
                </Link>
              </BreadcrumbLink>
            ) : (
              <BreadcrumbPage className="font-semibold text-foreground">
                {breadcrumb.label}
              </BreadcrumbPage>
            )}
          </BreadcrumbItem>,
          ...(index < breadcrumbs.length - 1
            ? [
                <BreadcrumbSeparator key={`sep-${breadcrumb.label}-${index}`}>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </BreadcrumbSeparator>,
              ]
            : []),
        ])}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
