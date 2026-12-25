import React, { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Layers, Package, ShoppingCart, TrendingUp, AlertTriangle, CheckCircle, Clock, DollarSign, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import apiService from "@/services/apiService";
import apiService1 from "@/services/apiService1";
import itemMasterApi from "@/services/itemMasterApi";
import { toast } from "sonner";
import {
  format_Date,
  getActiveCurrency,
  formatCurrency,
  getUserAuthorizations,
  hasUserAuthorization,
  hasUserAuthorizationByName,
  MENU_AUTH_MAPPING,
} from "@/utils/utils";
import { Link } from "react-router-dom";
import { resolveExpiryNotifyMonths } from "@/auth/loginSession";

const catalogItemCode = (code) => String(code || "").trim().replace(/0000$/, "");

function mapExpiringBatches(rows, stockItems) {
  const nameByCode = new Map();
  for (const item of stockItems || []) {
    const raw = String(item.stockCode || item.itemcode || "").trim();
    if (!raw) continue;
    const meta = {
      name: item.stockName || item.itemName || "",
      uom: item.uomDescription || item.uom || "",
    };
    nameByCode.set(raw, meta);
    const shortCode = catalogItemCode(raw);
    if (shortCode && !nameByCode.has(shortCode)) nameByCode.set(shortCode, meta);
  }

  const now = Date.now();
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row?.expDate && Number(row.qty) > 0)
    .slice(0, 5)
    .map((row) => {
      const code = String(row.itemCode || "").trim();
      const meta =
        nameByCode.get(code) || nameByCode.get(catalogItemCode(code)) || {};
      const exp = new Date(row.expDate);
      const expired = !Number.isNaN(exp.getTime()) && exp.getTime() < now;
      return {
        itemCode: code,
        stockName: meta.name || "",
        batchNo: String(row.batchNo || "").trim() || "No Batch",
        qty: Number(row.qty) || 0,
        uom: row.uom || meta.uom || "",
        expDate: row.expDate,
        expired,
      };
    });
}

/** Same gate as sidebar "Replenishment" (F10017). */
const canViewReplenishmentReport = () => {
  const userAuths = getUserAuthorizations();
  if (!userAuths || userAuths.length === 0) return true;
  const authCode = MENU_AUTH_MAPPING["Replenishment"] || MENU_AUTH_MAPPING["Replenishment Report"];
  if (!authCode) return true;
  if (hasUserAuthorization(authCode)) return true;
  return (
    hasUserAuthorizationByName("Replenishment") ||
    hasUserAuthorizationByName("Replenishment Report")
  );
};

function DashBoard() {
  const userDetails = JSON.parse(localStorage.getItem("userDetails") || "{}");
  const canViewReplenishment = canViewReplenishmentReport();
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState({
    totalStockItems: 0,
    pendingDocuments: 0,
    last30DaysTransactions: 0,
    inStockCount: 0,
    lowStockItems: [],
    recentTransactions: [],
    stockBalance: [],
    stockItems: [],
    expiringBatches: [],
    expiryNotifyMonths: resolveExpiryNotifyMonths(userDetails.expiryNotifyMonths),
  });

  // Batch modal state
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [batchData, setBatchData] = useState([]);
  const [batchLoading, setBatchLoading] = useState(false);

  // Fetch dashboard data
  const fetchDashboardData = async () => {
    setLoading(true);
    try {
      const siteCode = userDetails.siteCode;
      if (!siteCode) {
        toast.error("Site code not found");
        return;
      }

      // Fetch stock items (cards / top stock value); reorder data only if Replenishment Report is authorized
      const stockQuery = `?Site=${siteCode}`;
      const notifyMonths = resolveExpiryNotifyMonths(userDetails.expiryNotifyMonths);
      const expiryCutoff = new Date();
      expiryCutoff.setMonth(expiryCutoff.getMonth() + notifyMonths);
      expiryCutoff.setHours(23, 59, 59, 999);
      const expiryFilter = {
        where: {
          and: [
            { siteCode },
            { qty: { gt: 0 } },
            { expDate: { neq: null } },
            { expDate: { lte: expiryCutoff.toISOString() } },
          ],
        },
        order: "expDate ASC",
        limit: 5,
      };
      const [stockResponse, reorderStocks, expiryRows] = await Promise.all([
        apiService1.get(`api/GetInvitems${stockQuery}`),
        canViewReplenishment
          ? itemMasterApi.getReorderActiveStocks()
          : Promise.resolve([]),
        apiService
          .get(
            `ItemBatches?filter=${encodeURIComponent(JSON.stringify(expiryFilter))}`
          )
          .catch((error) => {
            console.error("Error fetching expiring batches:", error);
            return [];
          }),
      ]);
      const stockItems = Array.isArray(stockResponse?.result) ? stockResponse.result : [];

      // Fetch transaction count (last 30 days) and recent list from Stktrns
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const dateFilter = {
        where: {
          and: [
            { storeNo: siteCode },
            { trnDate: { gte: thirtyDaysAgo.toISOString().split("T")[0] } },
          ],
        },
      };

      // Get accurate count for Last 30 Days Transactions card
      const [countResponse, recentResponse] = await Promise.all([
        apiService.get(`Stktrns/count?filter=${encodeURIComponent(JSON.stringify(dateFilter))}`),
        apiService.get(
          `Stktrns?filter=${encodeURIComponent(
            JSON.stringify({
              ...dateFilter,
              order: ["trnPost DESC"],
              limit: 5,
            })
          )}`
        ),
      ]);

      const last30DaysCount = countResponse?.count ?? recentResponse?.length ?? 0;

      // Fetch pending documents (documents with status != 7)
      const pendingFilter = {
        where: {
          and: [{ storeNo: siteCode }, { docStatus: { neq: 7 } }],
        },
      };
      const pendingResponse = await apiService.get(
        `StkMovdocHdrs?filter=${encodeURIComponent(JSON.stringify(pendingFilter))}`
      );

      let lowStockItems = [];
      if (canViewReplenishment) {
        // Low Stock Alert: same rule and on-hand source as Replenishment Report
        const stockByCode = new Map();
        for (const stock of reorderStocks || []) {
          if (!stock?.itemCode) continue;
          if (stock.itemIsactive === false) continue;
          const minQty = Number(stock.reorderMinqty);
          if (!Number.isFinite(minQty) || minQty <= 0) continue;
          const key = catalogItemCode(stock.itemCode);
          if (key) stockByCode.set(key, stock);
        }

        lowStockItems = (stockItems || [])
          .filter((item) => {
            const itemCode = catalogItemCode(item.stockCode || item.itemcode);
            const stock = stockByCode.get(itemCode);
            if (!stock) return false;
            const parsedQty = Number(item.quantity);
            const onHand = Number.isFinite(parsedQty) ? parsedQty : 0;
            const reorderMin = Number(stock.reorderMinqty) || 0;
            return onHand <= reorderMin;
          })
          .map((item) => {
            const itemCode = catalogItemCode(item.stockCode || item.itemcode);
            const stock = stockByCode.get(itemCode);
            const parsedQty = Number(item.quantity);
            const onHand = Number.isFinite(parsedQty) ? parsedQty : 0;
            const reorderMin = Number(stock.reorderMinqty) || 0;
            return {
              stockCode: item.stockCode || stock.itemCode,
              stockName: item.stockName || stock.itemName || stock.itemDesc || "N/A",
              quantity: onHand,
              reorderMin,
              suggestedQty: Math.max(0, reorderMin - onHand),
              uomDescription: item.uom || item.uomDescription || stock.itemUom || "",
            };
          })
          .sort((a, b) => a.quantity - b.quantity || a.stockCode.localeCompare(b.stockCode))
          .slice(0, 5);
      }

      // Calculate top stock items by value
      const topStockItems = stockItems
        .filter((item) => Number(item.quantity || 0) > 0)
        .map((item) => {
          const price = Number(item?.item_Price) || Number(item?.Price) || Number(item?.Cost) || 0;
          const quantity = Number(item.quantity || 0);
          return {
            ...item,
            calculatedPrice: price,
            calculatedValue: quantity * price,
          };
        })
        .sort((a, b) => b.calculatedValue - a.calculatedValue)
        .slice(0, 5)
        .map((item) => ({
          stockCode: item.stockCode,
          stockName: item.stockName || "N/A",
          quantity: item.quantity,
          value: item.calculatedValue,
          uomDescription: item.uomDescription,
        }));

      const inStockCount = stockItems.filter((item) => Number(item.quantity || 0) > 0).length;

      setDashboardData({
        totalStockItems: stockItems.length,
        pendingDocuments: pendingResponse?.length || 0,
        last30DaysTransactions: last30DaysCount,
        inStockCount,
        lowStockItems,
        recentTransactions: recentResponse || [],
        stockBalance: topStockItems,
        stockItems: stockItems,
        expiringBatches: mapExpiringBatches(expiryRows, stockItems),
        expiryNotifyMonths: notifyMonths,
      });
    } catch (error) {
      console.error("Error fetching dashboard data:", error);
      toast.error("Failed to load dashboard data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const stats = [
    {
      title: "Pending Documents",
      value: dashboardData.pendingDocuments.toLocaleString(),
      unit: "open docs",
      icon: ShoppingCart,
      color: "text-orange-600",
      borderColor: "border-orange-500",
      bgColor: "bg-orange-500/10",
      loading: loading,
    },
    {
      title: "Items In Stock",
      value: dashboardData.inStockCount.toLocaleString(),
      unit: "items with qty",
      icon: Layers,
      color: "text-purple-600",
      borderColor: "border-purple-500",
      bgColor: "bg-purple-500/10",
      loading: loading,
    },
    {
      title: "Last 30 Days Transactions",
      value: dashboardData.last30DaysTransactions.toLocaleString(),
      unit: "stock postings",
      icon: TrendingUp,
      color: "text-green-600",
      borderColor: "border-green-500",
      bgColor: "bg-green-500/10",
      loading: loading,
    },
    {
      title: "Total Stock Items",
      value: dashboardData.totalStockItems.toLocaleString(),
      unit: "SKU lines",
      icon: Package,
      color: "text-blue-600",
      borderColor: "border-blue-500",
      bgColor: "bg-blue-500/10",
      loading: loading,
    },
  ];


  const getTrnTypeColor = (trnType) => {
    switch (trnType) {
      case "GRN": return "text-green-600 bg-green-100";
      case "TFRF": return "text-blue-600 bg-blue-100";
      case "TFRT": return "text-purple-600 bg-purple-100";
      case "VGRN": return "text-orange-600 bg-orange-100";
      case "TKE": return "text-yellow-600 bg-yellow-100";
      case "ADJ": return "text-red-600 bg-red-100";
      default: return "text-gray-600 bg-gray-100";
    }
  };

  const getTrnTypeText = (trnType) => {
    switch (trnType) {
      case "GRN": return "Goods Receive";
      case "TFRF": return "Transfer In";
      case "TFRT": return "Transfer Out";
      case "VGRN": return "Return";
      case "TKE": return "Stock Take";
      case "ADJ": return "Adjustment";
      default: return trnType || "Unknown";
    }
  };

  // Batch details functions
  const getBatchDetails = async (item) => {
    setBatchLoading(true);
    try {
      console.log(`🔄 Fetching batch details for item: ${item.stockCode}`);
      
      // Call ItemBatches API to get all batches for this item in the current store
      const filter = {
        where: {
          and: [
            { itemCode: item.stockCode },
            { siteCode: userDetails?.siteCode },
            // { qty: { gt: 0 } } // Only show batches with available quantity
          ]
        },
        order: "expDate ASC" // Sort by expiry date first, then batch number
      };

      const query = `?filter=${encodeURIComponent(JSON.stringify(filter))}`;
      const response = await apiService.get(`ItemBatches${query}`);
      
      console.log(`📦 Found ${response?.length || 0} batch records for ${item.stockCode}`);
      
      if (response && response.length > 0) {
        const batchInfo = response.map(batch => ({
          batchNo: batch.batchNo || "No Batch",
          uom: batch.uom || item.uomDescription || "N/A",
          qty: Number(batch.qty) || 0,
          batchCost: Number(batch.batchCost) || 0,
          expDate: batch.expDate,
          formattedExpDate: format_Date(batch.expDate),
          siteCode: batch.siteCode
        }));

        // Sort by expiry date (FEFO) - earliest expiry first
        batchInfo.sort((a, b) => {
          if (!a.expDate && !b.expDate) return 0;
          if (!a.expDate) return 1; // No expiry goes to end
          if (!b.expDate) return -1; // No expiry goes to end
          return new Date(a.expDate) - new Date(b.expDate);
        });

        setBatchData(batchInfo);
      } else {
        // No batch records found
        setBatchData([]);
        console.log(`⚠️ No batch records found for item ${item.stockCode} in store ${userDetails?.siteCode}`);
      }
    } catch (error) {
      console.error("Error fetching batch details:", error);
      setBatchData([]);
    } finally {
      setBatchLoading(false);
    }
  };

  const handleBatchClick = (item) => {
    setSelectedItem(item);
    setShowBatchModal(true);
    getBatchDetails(item);
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Welcome back, {userDetails?.username || "User"}!
          </h1>
          <p className="text-gray-500 mt-1">
            Here's what's happening with your inventory today.
          </p>
        </div>
        <Button
          onClick={fetchDashboardData}
          className="bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
        >
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        {stats.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <Card key={index} className={`p-6 gap-0 hover:shadow-xl transition-all duration-300 border-t-4 ${stat.borderColor} overflow-hidden`}>
              <div className="flex items-center justify-between h-full">
                <div className="min-w-0 flex-1 pr-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 min-h-[2.5rem] line-clamp-2">
                    {stat.title}
                  </p>
                  <div className="mt-2">
                    <p className="text-3xl font-bold text-gray-900 leading-tight">
                      {stat.loading ? "..." : stat.value}
                    </p>
                    {stat.unit ? (
                      <p className="text-xs text-gray-500 mt-1 font-medium">{stat.unit}</p>
                    ) : null}
                  </div>
                </div>
                <div className={`p-4 rounded-2xl ${stat.bgColor} shadow-inner shrink-0`}>
                  <Icon className={`h-8 w-8 ${stat.color}`} />
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Dashboard sections — two aligned columns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left column — action alerts */}
        <div className="space-y-6">
          <Card className="overflow-hidden shadow-md border border-slate-200 p-0 gap-0">
            <div className="bg-gradient-to-r from-rose-50 to-amber-50 border-b px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white rounded-xl shadow-sm border border-rose-100">
                  <AlertTriangle className="h-5 w-5 text-rose-500" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-gray-800">Expiring Stock</h2>
                  <p className="text-xs text-gray-500">
                    Site {userDetails?.siteCode || "—"} · within {dashboardData.expiryNotifyMonths} months
                  </p>
                </div>
              </div>
            </div>
            <div className="p-6 space-y-3">
              {loading ? (
                <div className="text-center py-4 text-gray-500">Loading...</div>
              ) : dashboardData.expiringBatches.length > 0 ? (
                dashboardData.expiringBatches.map((batch, index) => {
                  const uom = batch.uom ? ` ${batch.uom}` : "";
                  return (
                    <div
                      key={`${batch.itemCode}-${batch.batchNo}-${index}`}
                      className={`flex items-start justify-between gap-3 p-3 rounded-xl border-l-4 ${batch.expired ? "bg-red-50 border-red-400" : "bg-amber-50 border-amber-400"}`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-sm">{batch.itemCode}</p>
                        {batch.stockName ? (
                          <p className="text-xs text-gray-600 truncate" title={batch.stockName}>
                            {batch.stockName}
                          </p>
                        ) : null}
                        <p className="text-[11px] text-gray-500 mt-1">
                          Batch: {batch.batchNo}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-semibold text-gray-800">
                          {batch.qty.toLocaleString()}{uom}
                        </p>
                        <p className="text-xs text-gray-500 mt-0.5">{format_Date(batch.expDate)}</p>
                        <p className={`text-xs font-medium mt-0.5 ${batch.expired ? "text-red-600" : "text-amber-700"}`}>
                          {batch.expired ? "Expired" : "Expiring"}
                        </p>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-8 bg-green-50 rounded-xl border border-green-100">
                  <CheckCircle className="h-10 w-10 text-green-500 mx-auto mb-2" />
                  <p className="font-medium text-green-700">
                    No on-hand batches expiring within {dashboardData.expiryNotifyMonths} months
                  </p>
                </div>
              )}
            </div>
          </Card>

          {canViewReplenishment && (
          <Card className="overflow-hidden shadow-md border border-slate-200 p-0 gap-0">
            <div className="bg-gradient-to-r from-amber-50 to-orange-50 border-b px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white rounded-xl shadow-sm border border-orange-100">
                  <AlertTriangle className="h-5 w-5 text-orange-500" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-gray-800">Low Stock Alert</h2>
                  <p className="text-xs text-gray-500">
                    Site {userDetails?.siteCode || "—"} · on-hand at or below reorder minimum
                  </p>
                </div>
              </div>
              <Link
                to="/replenishment-report"
                className="text-xs font-medium text-orange-700 hover:text-orange-900 underline-offset-2 hover:underline"
              >
                Full report
              </Link>
            </div>
            <div className="p-6 space-y-3">
              {loading ? (
                <div className="text-center py-4 text-gray-500">Loading...</div>
              ) : dashboardData.lowStockItems.length > 0 ? (
                dashboardData.lowStockItems.map((item, index) => {
                  const qty = Number(item.quantity || 0);
                  const isCritical = qty <= 0;
                  const uom = item.uomDescription ? ` ${item.uomDescription}` : "";
                  return (
                  <div key={index} className={`flex items-start justify-between gap-3 p-3 rounded-xl border-l-4 ${isCritical ? "bg-red-50 border-red-400" : "bg-orange-50 border-orange-400"}`}>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-sm">{item.stockCode}</p>
                      <p className="text-xs text-gray-600">{item.stockName}</p>
                      <dl className="mt-1.5 space-y-0.5 text-[11px] text-gray-600">
                        <div className="flex flex-wrap gap-x-1">
                          <dt className="font-medium text-gray-500">Reorder Min:</dt>
                          <dd>{item.reorderMin}{uom}</dd>
                        </div>
                        <div className="flex flex-wrap gap-x-1">
                          <dt className="font-medium text-gray-500">Suggested Qty:</dt>
                          <dd>{item.suggestedQty}{uom}</dd>
                        </div>
                      </dl>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[11px] font-medium text-gray-500">On Hand</p>
                      <p className={`text-sm font-semibold ${isCritical ? "text-red-600" : "text-orange-600"}`}>
                        {item.quantity}{uom}
                      </p>
                      <p className={`text-xs font-medium mt-0.5 ${isCritical ? "text-red-500" : "text-orange-500"}`}>
                        {isCritical ? "Critical" : "Low Stock"}
                      </p>
                    </div>
                  </div>
                );})
              ) : (
                <div className="text-center py-8 bg-green-50 rounded-xl border border-green-100">
                  <CheckCircle className="h-10 w-10 text-green-500 mx-auto mb-2" />
                  <p className="font-medium text-green-700">No items below reorder level at this site</p>
                  <p className="text-xs text-green-600 mt-1">
                    Only items with Re-Order Level enabled are checked
                  </p>
                </div>
              )}
            </div>
          </Card>
          )}
        </div>

        {/* Right column — activity & overview */}
        <div className="space-y-6">
          <Card className="overflow-hidden shadow-md border border-slate-200 p-0 gap-0">
            <div className="bg-gradient-to-r from-slate-50 to-slate-100 border-b px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white rounded-xl shadow-sm border border-slate-200">
                  <Clock className="h-5 w-5 text-blue-500" />
                </div>
                <h2 className="text-lg font-bold text-gray-800">Recent Stock Transfers</h2>
              </div>
            </div>
            <div className="p-6 space-y-3">
              {loading ? (
                <div className="text-center py-4 text-gray-500">Loading...</div>
              ) : dashboardData.recentTransactions.length > 0 ? (
                dashboardData.recentTransactions.map((transaction, index) => (
                  <div key={index} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition-colors border border-slate-100">
                    <div>
                      <p className="font-medium text-sm">{transaction.trnDocno}</p>
                      <p className="text-xs text-gray-500">{transaction.itemcode?.replace("0000", "")} - {format_Date(transaction.trnDate)}</p>
                      <p className="text-xs text-gray-400">Amount: {getActiveCurrency()} {transaction.trnAmt || 0}</p>
                    </div>
                    <div className="text-right">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${getTrnTypeColor(transaction.trnType)}`}>
                        {getTrnTypeText(transaction.trnType)}
                      </span>
                      <p className="text-xs text-gray-500 mt-1">Qty: {transaction.trnQty || 0}</p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-4 text-gray-500">No recent stock transfers</div>
              )}
            </div>
          </Card>

          <Card className="overflow-hidden shadow-md border border-slate-200 p-0 gap-0">
            <div className="bg-gradient-to-r from-green-50 to-emerald-50 border-b px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white rounded-xl shadow-sm border border-green-100">
                  <DollarSign className="h-5 w-5 text-green-500" />
                </div>
                <h2 className="text-lg font-bold text-gray-800">Top Stock Items by Value</h2>
              </div>
            </div>
            <div className="p-6 space-y-3">
              {loading ? (
                <div className="text-center py-4 text-gray-500">Loading...</div>
              ) : dashboardData.stockBalance.length > 0 ? (
                dashboardData.stockBalance.map((item, index) => (
                  <div key={index} className="flex items-center justify-between p-3 bg-green-50 rounded-xl border border-green-100 hover:bg-green-100/50 transition-colors">
                    <div>
                      <p className="font-medium text-sm">{item.stockCode}</p>
                      <p className="text-xs text-gray-600">{item.stockName}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-green-600">
                        {item.quantity} {item.uomDescription}
                      </p>
                      <p className="text-xs text-gray-500">
                        Value: {getActiveCurrency()} {item.value.toLocaleString()}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-center py-4 text-gray-500">No items currently in stock</div>
              )}
            </div>
          </Card>

          {/* Stock Balance Mini View */}
          <Card className="overflow-hidden shadow-md border border-slate-200 p-0 gap-0">
            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border-b px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-white rounded-xl shadow-sm border border-blue-100">
                  <Package className="h-5 w-5 text-blue-500" />
                </div>
                <h2 className="text-lg font-bold text-gray-800">Stock Balance Overview</h2>
              </div>
            </div>
            <div className="p-6 space-y-3">
              {loading ? (
                <div className="text-center py-4 text-gray-500">Loading...</div>
              ) : dashboardData.stockItems.length > 0 ? (
                <>
                  {/* Summary Stats */}
                  <div className="grid grid-cols-3 gap-4 mb-4">
                    <div className="text-center p-4 bg-blue-50 rounded-xl border border-blue-100">
                      <p className="text-2xl font-bold text-blue-600">{dashboardData.stockItems.length}</p>
                      <p className="text-xs font-medium text-blue-600 mt-1">Total Items</p>
                    </div>
                    <div className="text-center p-4 bg-green-50 rounded-xl border border-green-100">
                      <p className="text-2xl font-bold text-green-600">
                        {dashboardData.stockItems.filter(item => Number(item.quantity || 0) > 0).length}
                      </p>
                      <p className="text-xs font-medium text-green-600 mt-1">In Stock</p>
                    </div>
                    <div className="text-center p-4 bg-orange-50 rounded-xl border border-orange-100">
                      <p className="text-2xl font-bold text-orange-600">
                        {dashboardData.stockItems.filter(item => Number(item.quantity || 0) === 0).length}
                      </p>
                      <p className="text-xs font-medium text-orange-600 mt-1">Out of Stock</p>
                    </div>
                  </div>

                  {/* Top 5 Stock Items Table */}
                  <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-slate-100 sticky top-0">
                          <tr>
                            <th className="text-left p-3 font-semibold text-slate-700">Stock Code</th>
                            <th className="text-left p-3 font-semibold text-slate-700">Stock Name</th>
                            <th className="text-right p-3 font-semibold text-slate-700">Qty</th>
                            <th className="text-right p-3 font-semibold text-slate-700">Value</th>
                            <th className="text-center p-3 font-semibold text-slate-700">Batches</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dashboardData.stockItems
                            .filter(item => Number(item.quantity || 0) > 0)
                            .sort((a, b) => (Number(b.quantity || 0) * Number(b.item_Price || 0)) - (Number(a.quantity || 0) * Number(a.item_Price || 0)))
                            .slice(0, 5)
                            .map((item, index) => (
                              <tr key={index} className={`border-t border-slate-100 hover:bg-blue-50/50 transition-colors ${index % 2 === 0 ? "bg-white" : "bg-slate-50/50"}`}>
                                <td className="p-3 font-semibold text-sm text-blue-600">{item.stockCode}</td>
                                <td className="p-3 text-sm text-gray-600 truncate max-w-[150px]" title={item.stockName || "N/A"}>
                                  {item.stockName || "N/A"}
                                </td>
                                <td className="p-3 text-right text-sm">
                                  {Number(item.quantity || 0).toLocaleString()} {item.uomDescription}
                                </td>
                                <td className="p-3 text-right text-sm font-semibold text-green-600">
                                  {getActiveCurrency()} {((Number(item.quantity || 0) * (Number(item?.item_Price) || Number(item?.Price) || Number(item?.Cost) || 0))).toLocaleString()}
                                </td>
                                <td className="p-3 text-center">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleBatchClick(item)}
                                    className="cursor-pointer hover:bg-blue-100 hover:text-blue-600 transition-all duration-150 font-bold text-lg w-10 h-10 rounded-xl border-2 border-blue-200 hover:border-blue-500 hover:shadow-sm"
                                    title="View Batch Details"
                                  >
                                    B
                                  </Button>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* View All Button - only show when there are in-stock items, or show contextual message */}
                  <div className="text-center pt-4">
                    {dashboardData.stockItems.filter(item => Number(item.quantity || 0) > 0).length > 0 ? (
                      <button
                        onClick={() => window.location.href = '/stock-balance-live'}
                        className="text-blue-600 hover:text-blue-800 text-sm font-semibold hover:underline transition-colors"
                      >
                        View Full Stock Balance →
                      </button>
                    ) : (
                      <>
                        <p className="text-sm text-gray-500 mb-2">No items currently in stock</p>
                        <button
                          onClick={() => window.location.href = '/stock-balance-live'}
                          className="text-blue-600 hover:text-blue-800 text-sm font-medium hover:underline transition-colors"
                        >
                          View Full Stock Balance page →
                        </button>
                      </>
                    )}
                  </div>
                </>
              ) : (
                <div className="text-center py-4 text-gray-500">No stock data available</div>
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* Batch Details Modal */}
      <Dialog open={showBatchModal} onOpenChange={setShowBatchModal}>
        <DialogContent className="!max-w-[900px] !w-[95vw] max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span>Batch Details</span>
              <Badge variant="outline" className="text-sm">
                {selectedItem?.stockCode}
              </Badge>
            </DialogTitle>
            <div className="text-sm text-gray-600 mt-1">
              {selectedItem?.stockName} - Store: {userDetails?.siteCode}
            </div>
          </DialogHeader>
          
          <div className="mt-4">
            {batchLoading ? (
              <div className="flex items-center justify-center p-8">
                <Loader2 className="w-6 h-6 animate-spin mr-2" />
                <span>Loading batch details...</span>
              </div>
            ) : batchData.length === 0 ? (
              <div className="text-center p-8 text-gray-500">
                <div className="flex flex-col items-center gap-2">
                  <FileText className="w-12 h-12 text-gray-300" />
                  <p className="text-lg font-medium">No batch records found</p>
                  <p className="text-sm">This item has no batch records in the current store.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Summary */}
                <div className="bg-blue-50 p-4 rounded-lg">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-semibold text-blue-900">Batch Summary</h3>
                      <p className="text-sm text-blue-700">
                        Total Batches: {batchData.length} | 
                        Total Quantity: {batchData.reduce((sum, batch) => sum + batch.qty, 0)}
                      </p>
                    </div>
                    <Badge variant="secondary" className="bg-blue-100 text-blue-800">
                      FEFO Sorted
                    </Badge>
                  </div>
                </div>

                {/* Batch Table */}
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="font-semibold">#</TableHead>
                        <TableHead className="font-semibold">Batch No</TableHead>
                        <TableHead className="font-semibold">UOM</TableHead>
                        <TableHead className="font-semibold text-right">Quantity</TableHead>
                        <TableHead className="font-semibold text-right">Batch Cost</TableHead>
                        <TableHead className="font-semibold">Expiry Date</TableHead>
                        <TableHead className="font-semibold">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {batchData.map((batch, index) => {
                        const isExpired = batch.expDate && new Date(batch.expDate) < new Date();
                        const isExpiringSoon = batch.expDate && 
                          new Date(batch.expDate) <= new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) && 
                          !isExpired;
                        
                        return (
                          <TableRow key={index} className={isExpired ? "bg-red-50" : isExpiringSoon ? "bg-yellow-50" : ""}>
                            <TableCell className="font-medium">{index + 1}</TableCell>
                            <TableCell className="font-medium">
                              {batch.batchNo === "No Batch" ? (
                                <Badge variant="outline" className="text-gray-600">No Batch</Badge>
                              ) : (
                                <Badge variant="secondary" className="bg-gray-100">{batch.batchNo}</Badge>
                              )}
                            </TableCell>
                            <TableCell>{batch.uom}</TableCell>
                            <TableCell className="text-right font-medium">{batch.qty.toLocaleString()}</TableCell>
                            <TableCell className="text-right">{batch.batchCost.toFixed(2)}</TableCell>
                            <TableCell>
                              {batch.formattedExpDate}
                              {isExpired && (
                                <Badge variant="destructive" className="ml-2 text-xs">Expired</Badge>
                              )}
                              {isExpiringSoon && !isExpired && (
                                <Badge variant="outline" className="ml-2 text-xs border-yellow-500 text-yellow-700">Expiring Soon</Badge>
                              )}
                            </TableCell>
                            <TableCell>
                              {batch.qty > 0 ? (
                                <Badge variant="default" className="bg-green-100 text-green-800">Available</Badge>
                              ) : (
                                <Badge variant="destructive">Out of Stock</Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default DashBoard;
