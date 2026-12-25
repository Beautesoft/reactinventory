import React, { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Filter, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import Pagination from "@/components/pagination";
import apiService from "@/services/apiService";
import apiService1 from "@/services/apiService1";
import itemMasterApi from "@/services/itemMasterApi";
import { prApi } from "@/services/prApi";
import { toast } from "sonner";
import {
  filterActiveItemSites,
  buildCodeDescMap,
  resolveCodeDesc,
  isHqUser,
} from "@/utils/utils";
import {
  enrichStockItemsWithDecimalFlag,
  getPrimaryUomLookup,
  qtyValidationMessageForItem,
  sanitizeQtyInputValue,
} from "@/utils/uomDecimalQty";
import {
  buildPrHeaderFromReplenishment,
  buildPrLinesFromReplenishment,
  buildReorderStockMap,
  buildReplenishmentPreview,
  buildReplenishmentRows,
  paginateReplenishmentRows,
  replenishmentRowKey,
  resolveReplenishmentSupplier,
  selectableReplenishmentRows,
  supplierOptionsForReplenishment,
  toArray,
  validateReplenishmentGenerate,
} from "@/utils/replenishment";

const emptyFilters = {
  departments: [],
  brands: [],
  ranges: [],
  itemQuery: "",
  showInactive: false,
};

const ReplenishmentReport = () => {
  const navigate = useNavigate();
  const userDetails = useMemo(
    () => JSON.parse(localStorage.getItem("userDetails") || "{}"),
    []
  );
  const loginSiteCode = userDetails?.siteCode || "";
  const hqUser = isHqUser(userDetails);

  const [filters, setFilters] = useState(emptyFilters);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewRows, setPreviewRows] = useState([]);
  const [previewSupplier, setPreviewSupplier] = useState(null);
  const [allRows, setAllRows] = useState([]);
  const [hasLoadedList, setHasLoadedList] = useState(false);
  const [sites, setSites] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [brands, setBrands] = useState([]);
  const [ranges, setRanges] = useState([]);
  const [supplierOptions, setSupplierOptions] = useState([]);
  const [supplierCode, setSupplierCode] = useState("");
  const [selectedKeys, setSelectedKeys] = useState(() => new Set());
  const [requestQtyByKey, setRequestQtyByKey] = useState({});
  const [page, setPage] = useState(1);
  const [deptDescByCode, setDeptDescByCode] = useState(() => new Map());
  const [brandDescByCode, setBrandDescByCode] = useState(() => new Map());
  const [rangeDescByCode, setRangeDescByCode] = useState(() => new Map());
  const [primaryUomByItem, setPrimaryUomByItem] = useState(() => new Map());
  const [lookupsReady, setLookupsReady] = useState(false);

  const loginSiteLabel =
    sites.find((site) => site.itemsiteCode === loginSiteCode)?.itemsiteDesc ||
    userDetails?.siteName ||
    loginSiteCode;

  const visibleRows = useMemo(() => {
    const itemQuery = String(filters.itemQuery || "")
      .trim()
      .toLowerCase();
    return allRows.filter((row) => {
      if (filters.departments.length > 0) {
        const deptCodes = filters.departments.map((d) => String(d.value));
        if (!deptCodes.includes(String(row.DeptCode || ""))) return false;
      }
      if (filters.brands.length > 0) {
        const brandCodes = filters.brands.map((b) => String(b.value));
        if (!brandCodes.includes(String(row.BrandCode || ""))) return false;
      }
      if (filters.ranges.length > 0) {
        const rangeCodes = filters.ranges.map((r) => String(r.value));
        if (!rangeCodes.includes(String(row.RangeCode || ""))) return false;
      }
      if (itemQuery) {
        const haystack = `${row.ItemCode} ${row.ItemName}`.toLowerCase();
        if (!haystack.includes(itemQuery)) return false;
      }
      return true;
    });
  }, [allRows, filters]);

  const selectedRows = useMemo(() => {
    return selectableReplenishmentRows(visibleRows, selectedKeys).map((row) => {
      const key = replenishmentRowKey(row);
      return {
        ...row,
        RequestQty: requestQtyByKey[key] ?? row.RequestQty ?? "",
      };
    });
  }, [visibleRows, selectedKeys, requestQtyByKey]);

  const allVisibleSelected =
    visibleRows.length > 0 &&
    visibleRows.every((row) => selectedKeys.has(replenishmentRowKey(row)));

  const pagination = useMemo(
    () => paginateReplenishmentRows(visibleRows, page),
    [visibleRows, page]
  );

  useEffect(() => {
    if (page !== pagination.page) {
      setPage(pagination.page);
    }
  }, [page, pagination.page]);

  const preview = useMemo(
    () =>
      buildReplenishmentPreview({
        siteLabel: loginSiteLabel,
        siteCode: loginSiteCode,
        supplier: previewSupplier,
        selectedRows: previewRows,
      }),
    [loginSiteLabel, loginSiteCode, previewSupplier, previewRows]
  );

  useEffect(() => {
    const abortController = new AbortController();

    const loadLookups = async () => {
      try {
        const siteCode = loginSiteCode || "NIL";
        const sitesResponse = await apiService.get("ItemSitelists", {
          signal: abortController.signal,
        });
        setSites(filterActiveItemSites(sitesResponse));

        const [brandResponse, rangeResponse, deptResponse] = await Promise.all([
          apiService1.get(`/api/Brand?siteCode=${siteCode}`, {
            signal: abortController.signal,
          }),
          apiService1.get(`/api/Range?siteCode=${siteCode}&brandCode=NIL`, {
            signal: abortController.signal,
          }),
          apiService1.get(`/api/department?siteCode=${siteCode}`, {
            signal: abortController.signal,
          }),
        ]);

        setBrands(
          toArray(brandResponse)
            .map((item) => ({
              value: item.brandCode || item.itmCode || "",
              label: item.brandName || item.itmDesc || "",
            }))
            .filter((item) => item.value && item.label)
        );
        setRanges(
          toArray(rangeResponse)
            .map((item) => ({
              value: item.rangeCode || item.itmCode || "",
              label: item.rangeName || item.itmDesc || "",
            }))
            .filter((item) => item.value && item.label)
        );
        setDepartments(
          toArray(deptResponse)
            .map((item) => ({
              value: item.departmentCode || item.itmCode || "",
              label: item.departmentName || item.itmDesc || "",
            }))
            .filter((item) => item.value && item.label)
        );

        const [deptLookup, brandLookup, rangeLookup] = await Promise.all([
          itemMasterApi.getItemDepts().catch(() => []),
          itemMasterApi.getItemBrands().catch(() => []),
          itemMasterApi.getItemRanges().catch(() => []),
        ]);
        setDeptDescByCode(buildCodeDescMap(deptLookup));
        setBrandDescByCode(buildCodeDescMap(brandLookup));
        setRangeDescByCode(buildCodeDescMap(rangeLookup));

        if (hqUser) {
          const supplies = await apiService.get("ItemSupplies", {
            signal: abortController.signal,
          });
          setSupplierOptions(
            supplierOptionsForReplenishment(supplies, { isHq: true })
          );
        }
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Error loading replenishment lookups:", error);
          toast.error("Failed to load replenishment filters");
        }
      }

      try {
        setPrimaryUomByItem(await getPrimaryUomLookup());
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Error loading UOM lookup:", error);
        }
      } finally {
        setLookupsReady(true);
      }
    };

    loadLookups();
    return () => abortController.abort();
  }, [hqUser, loginSiteCode]);

  const loadList = async () => {
    if (!loginSiteCode) {
      toast.error("Login site is missing. Please sign in again.");
      return;
    }

    setLoading(true);
    try {
      const [reorderStocks, invResponse] = await Promise.all([
        itemMasterApi.getReorderActiveStocks(),
        apiService1.get(`api/GetInvitems?Site=${encodeURIComponent(loginSiteCode)}`),
      ]);

      const stockByCode = buildReorderStockMap(reorderStocks, {
        showInactive: filters.showInactive,
      });
      const rows = buildReplenishmentRows({
        siteCode: loginSiteCode,
        siteLabel: loginSiteLabel,
        invResponse,
        stockByCode,
        filters: { showInactive: filters.showInactive },
        deptDescByCode,
        brandDescByCode,
        rangeDescByCode,
        primaryUomByItem,
        resolveCodeDesc,
      });
      const rowsWithDecimalFlag = await enrichStockItemsWithDecimalFlag(
        rows.map((row) => ({
          ...row,
          stockCode: row.ItemCode,
          uom: row.UomCode || row.UOM,
        }))
      );

      setAllRows(rowsWithDecimalFlag);
      setSelectedKeys(new Set(rowsWithDecimalFlag.map((row) => replenishmentRowKey(row))));
      setRequestQtyByKey(
        Object.fromEntries(
          rowsWithDecimalFlag.map((row) => [replenishmentRowKey(row), ""])
        )
      );
      setHasLoadedList(true);
      setPage(1);
      if (rows.length === 0) {
        toast.info("No items below reorder level for this site");
      }
    } catch (error) {
      console.error("Error loading replenishment list:", error);
      toast.error("Failed to load replenishment list");
      setAllRows([]);
      setSelectedKeys(new Set());
      setRequestQtyByKey({});
      setHasLoadedList(true);
      setPage(1);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!lookupsReady) return;
    loadList();
    // Reload when inactive toggle changes; other filters are client-side.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookupsReady, filters.showInactive, loginSiteLabel]);

  const handleFilterChange = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  const handleReset = () => {
    setFilters(emptyFilters);
    setPage(1);
  };

  const toggleRow = (row, checked) => {
    const key = replenishmentRowKey(row);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const handleRequestQtyChange = (row, rawValue) => {
    const sanitized = sanitizeQtyInputValue(rawValue, row);
    if (sanitized === null) {
      toast.error(qtyValidationMessageForItem({ ...row, uom: row.UOM || row.UomCode }));
      return;
    }
    setRequestQtyByKey((prev) => ({
      ...prev,
      [replenishmentRowKey(row)]: sanitized,
    }));
  };

  const toggleAllVisible = (checked) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      visibleRows.forEach((row) => {
        const key = replenishmentRowKey(row);
        if (checked) next.add(key);
        else next.delete(key);
      });
      return next;
    });
  };

  const handleGeneratePr = () => {
    const error = validateReplenishmentGenerate({
      isHq: hqUser,
      supplierCode,
      selectedRows,
    });
    if (error) {
      toast.error(error);
      return;
    }

    try {
      const supplier = resolveReplenishmentSupplier({
        isHq: hqUser,
        supplierCode,
        supplierOptions,
      });
      setPreviewRows(selectedRows);
      setPreviewSupplier(supplier);
      setPreviewOpen(true);
    } catch (err) {
      toast.error(err?.message || "Unable to prepare Purchase Requisition preview");
    }
  };

  const handlePreviewOpenChange = (open) => {
    if (generating) return;
    setPreviewOpen(open);
    if (!open) {
      setPreviewRows([]);
      setPreviewSupplier(null);
    }
  };

  const handleConfirmGeneratePr = async () => {
    if (!previewSupplier || previewRows.length === 0) {
      toast.error("Select at least one line");
      return;
    }

    const qtyError = validateReplenishmentGenerate({
      isHq: hqUser,
      supplierCode,
      selectedRows: previewRows,
    });
    if (qtyError) {
      toast.error(qtyError);
      return;
    }

    setGenerating(true);
    try {
      const lines = buildPrLinesFromReplenishment(previewRows, {
        siteCode: loginSiteCode,
      });
      const header = buildPrHeaderFromReplenishment({
        userDetails,
        supplier: previewSupplier,
        lines,
        reqStatus: "Posted",
      });
      const result = await prApi.createPR(header, lines);
      setPreviewOpen(false);
      toast.success(
        `Purchase Requisition ${result.reqNo} posted to ${previewSupplier.supplierName}`
      );
      navigate(`/purchase-requisition/details/${result.reqNo}?status=7`);
    } catch (err) {
      console.error("Error generating purchase requisition:", err);
      toast.error(err?.message || "Failed to generate Purchase Requisition");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Replenishment</h1>
          <p className="text-gray-600 mt-2">
            Site {loginSiteLabel || "—"} · items at or below reorder minimum
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button variant="outline" onClick={handleReset}>
            Reset filters
          </Button>
          <Button variant="outline" onClick={loadList} disabled={loading}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
        </div>
      </div>

      <Separator />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center">
            <Filter className="h-5 w-5 mr-2" />
            Filters
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <div className="space-y-2">
              <Label>Site</Label>
              <Input value={loginSiteLabel || loginSiteCode} disabled />
            </div>

            <div className="space-y-2">
              <Label>Department</Label>
              <MultiSelect
                options={departments}
                selected={filters.departments}
                onChange={(value) => handleFilterChange("departments", value)}
                placeholder="Optional"
              />
            </div>

            <div className="space-y-2">
              <Label>Brand</Label>
              <MultiSelect
                options={brands}
                selected={filters.brands}
                onChange={(value) => handleFilterChange("brands", value)}
                placeholder="Optional"
              />
            </div>

            <div className="space-y-2">
              <Label>Range</Label>
              <MultiSelect
                options={ranges}
                selected={filters.ranges}
                onChange={(value) => handleFilterChange("ranges", value)}
                placeholder="Optional"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="itemQuery">Item</Label>
              <Input
                id="itemQuery"
                value={filters.itemQuery}
                onChange={(e) => handleFilterChange("itemQuery", e.target.value)}
                placeholder="Optional item code or name"
              />
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <Checkbox
              id="showInactive"
              checked={filters.showInactive}
              onCheckedChange={(checked) =>
                handleFilterChange("showInactive", !!checked)
              }
            />
            <Label htmlFor="showInactive">Show Inactive Items</Label>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>Replenishment list</CardTitle>
            <p className="mt-1 text-sm text-gray-600">
              {selectedRows.length} selected
            </p>
          </div>
          {hqUser ? (
            <div className="w-full space-y-2 sm:w-80">
              <Label htmlFor="replenishmentSupplier">Request To *</Label>
              <Select value={supplierCode} onValueChange={setSupplierCode}>
                <SelectTrigger id="replenishmentSupplier" className="w-full">
                  <SelectValue placeholder="Select supplier for this PR" />
                </SelectTrigger>
                <SelectContent>
                  {supplierOptions.map((supplier) => (
                    <SelectItem key={supplier.value} value={supplier.value}>
                      {supplier.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-gray-500">
                One supplier for the whole Purchase Requisition. This does not
                filter the list.
              </p>
            </div>
          ) : (
            <div className="text-sm text-gray-600 sm:text-right">
              Request To HQ Warehouse
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <div className="py-10 text-center text-gray-500">Loading replenishment list...</div>
          ) : !hasLoadedList ? (
            <div className="py-10 text-center text-gray-500">Preparing list...</div>
          ) : visibleRows.length === 0 ? (
            <div className="py-10 text-center text-gray-500">
              No items below reorder level for this site
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox
                        checked={allVisibleSelected}
                        onCheckedChange={(checked) => toggleAllVisible(!!checked)}
                        aria-label="Select all lines"
                      />
                    </TableHead>
                    <TableHead>Item Code</TableHead>
                    <TableHead>Item Name</TableHead>
                    <TableHead>UOM</TableHead>
                    <TableHead className="text-right">On Hand</TableHead>
                    <TableHead className="text-right">Reorder Min</TableHead>
                    <TableHead className="text-right">Shortfall</TableHead>
                    <TableHead className="text-right">Request Qty</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagination.rows.map((row) => {
                    const key = replenishmentRowKey(row);
                    return (
                      <TableRow key={key}>
                        <TableCell>
                          <Checkbox
                            checked={selectedKeys.has(key)}
                            onCheckedChange={(checked) => toggleRow(row, !!checked)}
                            aria-label={`Select ${row.ItemCode}`}
                          />
                        </TableCell>
                        <TableCell>{row.ItemCode}</TableCell>
                        <TableCell>{row.ItemName}</TableCell>
                        <TableCell>{row.UOM}</TableCell>
                        <TableCell className="text-right">
                          {Number(row.OnHand).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right">
                          {Number(row.ReorderMin).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right">
                          {Number(row.Shortfall ?? row.SuggestedQty).toLocaleString()}
                        </TableCell>
                        <TableCell className="text-right">
                          <Input
                            type="text"
                            inputMode={row.allowDecimalQty ? "decimal" : "numeric"}
                            className="ml-auto h-8 w-20 text-right"
                            value={requestQtyByKey[key] ?? ""}
                            onChange={(e) => handleRequestQtyChange(row, e.target.value)}
                            placeholder="Enter qty"
                            aria-label={`Request Qty ${row.ItemCode}`}
                          />
                        </TableCell>
                        <TableCell
                          className={
                            row.Status === "Critical"
                              ? "font-semibold text-red-600"
                              : "font-semibold text-orange-600"
                          }
                        >
                          {row.Status}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-gray-600">
                  Showing {pagination.from}–{pagination.to} of {pagination.total}
                </p>
                <Pagination
                  currentPage={pagination.page}
                  totalPages={pagination.totalPages}
                  onPageChange={setPage}
                />
              </div>
            </>
          )}

          <div className="flex justify-end">
            <Button
              onClick={handleGeneratePr}
              disabled={generating || loading || selectedRows.length === 0}
              className="bg-blue-950 text-white hover:bg-blue-700"
            >
              {generating ? "Generating..." : "Generate Purchase Requisition"}
            </Button>
          </div>
          <p className="text-xs text-gray-500">
            Shortfall is reorder minimum minus on hand. Enter Request Qty for each
            selected line. Generate opens a preview. Confirm posts the Purchase
            Requisition. HQ approval then creates the transfer or GRN, same as the
            Purchase Requisition screen.
          </p>
        </CardContent>
      </Card>

      <Dialog open={previewOpen} onOpenChange={handlePreviewOpenChange}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Confirm Purchase Requisition</DialogTitle>
            <DialogDescription>
              Review the selected lines before posting. HQ approval still happens
              later, same as the Purchase Requisition screen.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs text-gray-500">Site</p>
                <p className="font-medium">{preview.site || "—"}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Request To</p>
                <p className="font-medium">{preview.requestTo || "—"}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Lines</p>
                <p className="font-medium">{preview.lineCount}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Total Request Qty</p>
                <p className="font-medium">{preview.totalQty.toLocaleString()}</p>
              </div>
            </div>

            <div className="max-h-72 overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item Code</TableHead>
                    <TableHead>Item Name</TableHead>
                    <TableHead>UOM</TableHead>
                    <TableHead className="text-right">On Hand</TableHead>
                    <TableHead className="text-right">Reorder Min</TableHead>
                    <TableHead className="text-right">Request Qty</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.lines.map((line) => (
                    <TableRow key={`${line.ItemCode}|${line.UOM}`}>
                      <TableCell>{line.ItemCode}</TableCell>
                      <TableCell>{line.ItemName}</TableCell>
                      <TableCell>{line.UOM}</TableCell>
                      <TableCell className="text-right">
                        {line.OnHand.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right">
                        {line.ReorderMin.toLocaleString()}
                      </TableCell>
                      <TableCell className="text-right">
                        {line.RequestQty.toLocaleString()}
                      </TableCell>
                      <TableCell
                        className={
                          line.Status === "Critical"
                            ? "font-semibold text-red-600"
                            : "font-semibold text-orange-600"
                        }
                      >
                        {line.Status}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => handlePreviewOpenChange(false)}
              disabled={generating}
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirmGeneratePr}
              disabled={generating || preview.lineCount === 0}
              className="bg-blue-950 text-white hover:bg-blue-700"
            >
              {generating ? "Posting..." : "Confirm"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ReplenishmentReport;
