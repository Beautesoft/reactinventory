import React, { useState, useEffect, memo, useCallback, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import TableSpinner from "@/components/tabelSpinner";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  FileText,
  Hand,
  Pencil,
  Trash2,
  Plus,
  Loader,
  Loader2,
} from "lucide-react";
import { toast, Toaster } from "sonner";
// import moment from "moment";
import moment from "moment-timezone";
import apiService from "@/services/apiService";
import { batchExchangeMessage, logStktrnPost, writeInventoryLog } from "@/services/inventoryLog";
import apiService1 from "@/services/apiService1";
import { applyNoBatchQtyChange, noBatchRowFilter, storedNoBatchExpiry } from "@/services/noBatchStock";
import { claimControlNumber } from "@/utils/controlNo";
import ReverseDocumentButton from "@/components/ReverseDocumentButton";

import {
  buildCountObject,
  buildCountQuery,
  buildFilterObject,
  buildFilterQuery,
  format_Date,
  queryParamsGenerate,
  getConfigValue,
  normalizeExpDate,
  formatOrdMemo4Pair,
  isVoidDocStatus,
  resolveSiteName,
  buildLinkCodeLookup,
  lookupLinkCode,
} from "@/utils/utils";
import { pickItemBatch, storedExpiryDay } from "@/utils/itemBatchMatch";
import {
  enrichStockItemsWithDecimalFlag,
  validateQtyForItemOrToast,
  isValidQtyForItem,
  qtyValidationMessageForItem,
  coerceStockListFieldValue,
  calcDocAmtFromQtyPrice,
  roundMoney,
  roundStockLineMoney,
  parseQtyNumber,
  isEmptyOrInvalidQty,
} from "@/utils/uomDecimalQty";
import QtyInput from "@/components/QtyInput";
import { AddSupplierModal } from "@/components/grn/AddSupplierModal";
import { useParams } from "react-router-dom";
import { useSearchParams } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import Pagination from "@/components/pagination";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import useDebounce from "@/hooks/useDebounce";
import { MultiSelect } from "@/components/ui/multi-select";
import { Badge } from "@/components/ui/badge";
import { Command, CommandGroup, CommandItem } from "@/components/ui/command";
import ItemTable from "@/components/itemTable";
import SelectItemsSiteHint from "@/components/SelectItemsSiteHint";

const calculateTotals = (cartData) => {
  return cartData.reduce(
    (acc, item) => ({
      totalQty: acc.totalQty + Number(item.docQty),
      totalAmt: roundMoney(acc.totalAmt + Number(item.docAmt)),
    }),
    { totalQty: 0, totalAmt: 0 }
  );
};

// Helper function to calculate default expiry date
const calculateDefaultExpiryDate = () => {
  const defaultDays = getConfigValue('DEFAULT_EXPIRY_DAYS') || 365;
  const currentDate = new Date();
  const expiryDate = new Date(currentDate);
  expiryDate.setDate(currentDate.getDate() + defaultDays);
  return expiryDate.toISOString().split("T")[0]; // Return in YYYY-MM-DD format
};


const EditDialog = memo(
  ({
    showEditDialog,
    setShowEditDialog,
    editData,
    onEditCart,
    onSubmit,
    isBatchEdit,
    urlStatus,
    userDetails,
  }) => {
    const [batchOptions, setBatchOptions] = useState([]);
    const [selectedBatch, setSelectedBatch] = useState(null);
    const [isExpiryReadOnly, setIsExpiryReadOnly] = useState(false);
    const [newBatchNo, setNewBatchNo] = useState("");
    const [useExistingBatch, setUseExistingBatch] = useState(true);
    const [isLoadingBatches, setIsLoadingBatches] = useState(false);
    const [validationErrors, setValidationErrors] = useState([]);

    // Reset states when dialog closes
    useEffect(() => {
      if (!showEditDialog) {
        setSelectedBatch(null);
        setNewBatchNo("");
        setUseExistingBatch(true);
        setIsExpiryReadOnly(false);
        setBatchOptions([]);
        setValidationErrors([]);
      }
    }, [showEditDialog]);

    useEffect(() => {
      if (showEditDialog && editData?.itemcode) {
        setIsLoadingBatches(true);
        // Call getBatches when dialog opens
        const filter = {
          where: {
            itemCode: editData.itemcode,
            siteCode: JSON.parse(localStorage.getItem("userDetails"))?.siteCode,
            uom: editData.docUom,
          },
        };

        apiService
          .get(`ItemBatches${buildFilterQuery(filter)}`)
          .then((batches) => {
            // Filter out items with empty or null batchNo
            const validBatches = batches.filter(
              (item) => item.batchNo && item.batchNo.trim() !== ""
            );

            // Remove duplicates based on batchNo
            const uniqueBatches = validBatches.reduce((acc, current) => {
              const exists = acc.find(
                (item) => item.batchNo === current.batchNo
              );
              if (!exists) acc.push(current);
              return acc;
            }, []);

            const formattedOptions = uniqueBatches.map((item) => ({
              value: item.batchNo,
              label: item.batchNo,
              expDate: item.expDate,
            }));

            setBatchOptions(formattedOptions);

            // If there's an existing batch number, try to find and select it
            if (editData.docBatchNo) {
              const existingBatch = formattedOptions.find(
                (opt) => opt.value === editData.docBatchNo
              );
              if (existingBatch) {
                setSelectedBatch(existingBatch);
                setUseExistingBatch(true);
                // If existing batch has expiry date, make it read-only
                setIsExpiryReadOnly(!!existingBatch.expDate);
                // Update the useExistingBatch flag in editData
                onEditCart({ target: { value: true } }, "useExistingBatch");
              } else {
                setNewBatchNo(editData.docBatchNo);
                setUseExistingBatch(false);
                setIsExpiryReadOnly(false);
                // Update the useExistingBatch flag in editData
                onEditCart({ target: { value: false } }, "useExistingBatch");
              }
            }
          })
          .catch((error) => {
            console.error("Error fetching batches:", error);
            setBatchOptions([]);
          })
          .finally(() => {
            setIsLoadingBatches(false);
          });
      }
    }, [showEditDialog]);

    const handleExistingBatchChange = (value) => {
      const selected = batchOptions.find((opt) => opt.value === value);
      setSelectedBatch(selected);
      setNewBatchNo("");
      setUseExistingBatch(true);

      if (selected && selected.expDate) {
        // If batch exists in options and has expiry date, set it as default and make it read-only
        const formattedDate = selected.expDate.split("T")[0]; // Convert to yyyy-MM-dd format
        onEditCart({ target: { value: formattedDate } }, "docExpdate");
        editData.docExpdate = formattedDate;
        // When existing batch is selected, expiry date should be read-only
        setIsExpiryReadOnly(true);
      } else {
        // If batch doesn't exist or has no expiry date, allow manual entry
        setIsExpiryReadOnly(false);
      }

      // Update the useExistingBatch flag in editData
      onEditCart({ target: { value: true } }, "useExistingBatch");
      onEditCart({ target: { value } }, "docBatchNo");
    };

    const handleNewBatchChange = (e) => {
      const value = e.target.value;
      // Limit to 20 characters
      if (value.length <= 20) {
        setNewBatchNo(value);
        setSelectedBatch(null);
        setUseExistingBatch(false);
        // When creating new batch, expiry date should be editable
        setIsExpiryReadOnly(false);
        // Update the useExistingBatch flag in editData
        onEditCart({ target: { value: false } }, "useExistingBatch");
        onEditCart({ target: { value } }, "docBatchNo");
        // Set default expiry date when creating new batch
        if (!editData?.docExpdate) {
          onEditCart({ target: { value: calculateDefaultExpiryDate() } }, "docExpdate");
        }
      }
    };

    const handleSubmit = () => {
      const errors = [];

      // Only validate quantity and price if not batch editing
      if (!isBatchEdit) {
        if (!editData?.docQty || editData.docQty <= 0) {
          errors.push("Quantity must be greater than 0");
        }
        if (
          editData?.docQty &&
          !isValidQtyForItem(editData.docQty, editData)
        ) {
          errors.push(qtyValidationMessageForItem(editData));
        }
        if (!editData?.docPrice || editData.docPrice <= 0) {
          errors.push("Price must be greater than 0");
        }
      }

      // Validate batch number only if batch functionality is enabled
      if (getConfigValue('BATCH_NO') === "Yes") {
        if (isLoadingBatches) {
          errors.push("Batch list is still loading. Wait and try again.");
        } else if (useExistingBatch && !selectedBatch?.value) {
          errors.push("Please select an existing batch");
        } else if (!useExistingBatch && !newBatchNo.trim()) {
          errors.push("Please enter a new batch number");
        } else if (!useExistingBatch) {
          const typed = newBatchNo.trim().toLowerCase();
          const existing = batchOptions.find(
            (opt) => (opt.value || "").trim().toLowerCase() === typed
          );
          if (existing) {
            errors.push(
              `Batch ${existing.value} already exists. Use Existing Batch.`
            );
          }
        }

        // Note: Expiry date is now optional - if not provided, it will be auto-calculated
        // No validation error for missing expiry date
      }

      if (errors.length > 0) {
        setValidationErrors(errors);
        return;
      }

      // Auto-calculate expiry date if not provided and creating new batch
      const expiryOn = getConfigValue("EXPIRY_DATE") === "Yes";
      const batchOn = getConfigValue("BATCH_NO") === "Yes";
      const stockExpiryLocked = !batchOn && editData?.expiryFromStock;
      let finalExpiryDate = editData?.docExpdate;
      if (expiryOn && !stockExpiryLocked && !finalExpiryDate && (!batchOn || !useExistingBatch)) {
        finalExpiryDate = calculateDefaultExpiryDate();
      }

      const updatedEditData = {
        ...editData,
        useExistingBatch,
        docBatchNo: useExistingBatch ? selectedBatch?.value : newBatchNo,
        docExpdate: finalExpiryDate,
      };

      onSubmit(updatedEditData);
    };

    return (
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent
          className="sm:max-w-[425px]"
          aria-describedby="edit-item-description"
        >
          <DialogHeader>
            <DialogTitle>
              {isBatchEdit ? "Edit Selected Item Details" : "Edit Item Details"}
            </DialogTitle>
            <div
              id="edit-item-description"
              className="text-sm text-muted-foreground"
            >
              {urlStatus == 7 &&
              userDetails?.isSettingPostedChangePrice === "True"
                ? "Only price can be modified for posted documents"
                : "Modify item details"}
            </div>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            {validationErrors.length > 0 && (
              <div className="bg-red-50 border border-red-200 rounded-md p-3">
                <ul className="list-disc pl-5 text-sm text-red-600">
                  {validationErrors.map((error, index) => (
                    <li key={index}>{error}</li>
                  ))}
                </ul>
              </div>
            )}
            {/* Show Quantity and Price only for individual edit (not batch edit) */}
            {!isBatchEdit && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="qty">Quantity</Label>
                  <QtyInput
                    id="qty"
                    item={editData}
                    min="0"
                    value={editData?.docQty || ""}
                    onChange={(e) => onEditCart(e, "docQty")}
                    className="w-full"
                    disabled={urlStatus == 7 || (editData?.transferType === 'specific' && editData?.batchDetails)}
                  />
                </div>
                {userDetails?.isSettingViewPrice === "True" && (
                  <div className="space-y-2">
                    <Label htmlFor="price">Price</Label>
                    <Input
                      id="price"
                      type="number"
                      min="0"
                      value={editData?.docPrice || ""}
                      isBatchEdit
                      onChange={(e) => onEditCart(e, "docPrice")}
                      className="w-full"
                    />
                  </div>
                )}
              </>
            )}
            {/* Always show Batch No, Expiry Date, and Remarks */}
            {getConfigValue('BATCH_NO') === "Yes" && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="batchNo">Batch No</Label>
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2">
                      <Checkbox
                        id="useExisting"
                        checked={useExistingBatch}
                        onCheckedChange={(checked) => {
                          setUseExistingBatch(checked);
                          if (checked) {
                            setNewBatchNo("");
                            // When switching to existing batch, expiry date will be set based on selected batch
                            onEditCart({ target: { value: true } }, "useExistingBatch");
                          } else {
                            setSelectedBatch(null);
                            setIsExpiryReadOnly(false);
                            onEditCart({ target: { value: false } }, "useExistingBatch");
                            onEditCart({ target: { value: "" } }, "docBatchNo");
                            // Set default expiry date when switching to create new batch
                            onEditCart({ target: { value: calculateDefaultExpiryDate() } }, "docExpdate");
                          }
                        }}
                        disabled={urlStatus == 7}
                      />
                      <label htmlFor="useExisting" className="text-sm">
                        Use Existing Batch
                      </label>
                    </div>
                    {useExistingBatch ? (
                      <div className="relative">
                        <Select
                          value={selectedBatch?.value || ""}
                          onValueChange={handleExistingBatchChange}
                          disabled={isLoadingBatches || urlStatus == 7}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue
                              placeholder={
                                isLoadingBatches
                                  ? "Loading batches..."
                                  : "Select existing batch"
                              }
                            />
                          </SelectTrigger>
                          <SelectContent>
                            {isLoadingBatches ? (
                              <div className="flex items-center justify-center p-2">
                                <Loader2 className="h-4 w-4 animate-spin" />
                              </div>
                            ) : batchOptions.length === 0 ? (
                              <div className="p-2 text-sm text-muted-foreground text-center">
                                No existing batches found
                              </div>
                            ) : (
                              batchOptions.map((option) => (
                                <SelectItem
                                  key={option.value}
                                  value={option.value}
                                >
                                  {option.label}
                                </SelectItem>
                              ))
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : (
                      <Input
                        value={newBatchNo}
                        onChange={handleNewBatchChange}
                        placeholder="Enter new batch number"
                        className="w-full"
                        maxLength={20}
                        disabled={urlStatus == 7}
                      />
                    )}
                  </div>
                </div>
              </>
            )}
            {getConfigValue("EXPIRY_DATE") === "Yes" && (
                <div className="space-y-2">
                  <Label htmlFor="expiry">Expiry Date</Label>
                  <Input
                    id="expiry"
                    type="date"
                    value={editData?.docExpdate || ""}
                    onChange={(e) => onEditCart(e, "docExpdate")}
                    className="w-full"
                    disabled={
                      urlStatus == 7 ||
                      (getConfigValue("BATCH_NO") !== "Yes" && editData?.expiryFromStock) ||
                      (useExistingBatch && selectedBatch?.expDate)
                    }
                  />
                  {getConfigValue("BATCH_NO") !== "Yes" && editData?.expiryFromStock && (
                    <p className="text-xs text-gray-500">
                      This date is already on stock. Change it on Stock Balance.
                    </p>
                  )}
                  {isExpiryReadOnly && (
                    <p className="text-xs text-blue-500">
                      Expiry date is auto-filled from existing batch
                    </p>
                  )}
                  {!editData?.expiryFromStock && !useExistingBatch && (
                    <p className="text-xs text-gray-500">
                      Default expiry date is set to {getConfigValue('DEFAULT_EXPIRY_DAYS') || 365} days from today
                    </p>
                  )}
                </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="remarks">Remarks</Label>
              <Input
                id="remarks"
                value={editData?.itemRemark || ""}
                onChange={(e) => onEditCart(e, "itemRemark")}
                placeholder="Enter remarks"
                className="w-full"
                disabled={
                  urlStatus == 7 &&
                  userDetails?.isSettingPostedChangePrice !== "True"
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditDialog(false)} className="cursor-pointer">
              Cancel
            </Button>
            <Button onClick={handleSubmit}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }
);

function AddGrn({ docData }) {
  const { docNo } = useParams();
  const navigate = useNavigate();
  const urlDocNo = docNo || null;
  const [searchParams] = useSearchParams();
  // Raw ?status= from the URL. Only a fallback for a NEW document, which has no
  // database status yet — see urlStatus below.
  const urlStatusParam = searchParams.get("status");
  console.log(urlDocNo, "urlDocNo");
  console.log(urlStatusParam, "urlStatusParam (raw URL)");

  // State management
  const statusOptions = [
    { value: 0, label: "Open" },
    { value: 7, label: "Posted" },
    { value: 4, label: "Void" },
  ];
  console.log(getConfigValue('BATCH_SNO'), "bnoooo");
  const [activeTab, setActiveTab] = useState("detail");
  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [postLoading, setPostLoading] = useState(false);
  const [itemTotal, setItemTotal] = useState(0);
  const [filteredItemTotal, setFilteredItemTotal] = useState(0);
  const [cartItems, setCartItems] = useState([]);
  const [searchValue, setSearchValue] = useState("");
  const debouncedSearchValue = useDebounce(searchValue, 1000);
  const [supplyOptions, setSupplyOptions] = useState([]);
  const [addSupplierOpen, setAddSupplierOpen] = useState(false);
  const [stockList, setStockList] = useState([]);
  const [originalStockList, setOriginalStockList] = useState([]);
  const linkCodeLookup = useMemo(
    () =>
      buildLinkCodeLookup(
        originalStockList.length > 0 ? originalStockList : stockList,
      ),
    [originalStockList, stockList],
  );
  const userDetails = JSON.parse(localStorage.getItem("userDetails"));
  const [batchOptions, setBatchOptions] = useState([]);
  const [batches, setBatches] = useState([]);

  const [editData, setEditData] = useState(null);
  const [editingIndex, setEditingIndex] = useState(null);
  const [showEditDialog, setShowEditDialog] = useState(false);

  // Debug: Monitor editData changes
  useEffect(() => {
    if (editData) {
      console.log("editData changed:", editData);
      console.log("editData.docExpdate:", editData.docExpdate);
    }
  }, [editData]);

  const [filter, setFilter] = useState({
    movCode: "GRN",
    splyCode: "",
    docNo: "",
  });

  const [pagination, setPagination] = useState({
    page: 1,
    limit: 6,
  });

  const [itemFilter, setItemFilter] = useState({
    // where: {
    //   movCode: "GRN",
    // },
    whereArray: {
      department: ["RETAIL PRODUCT", "SALON PRODUCT"],
      brand: [],
      range: [],
    },
    like: {
      stockCode: "",
      itemUom: "",
      stockName: "",
      brandCode: "",
    },
    splyCode: "",
    docNo: "",
    skip: 0,
    limit: 6,
  });

  const [dropDownFilter, setDropDownFilter] = useState({
    // like: {
    //   range: "",
    //   brand: "",
    // },
    // skip: 0,
    // limit: 6,
  });
  const [stockHdrs, setStockHdrs] = useState({
    docNo: "",
    docDate: moment().format("YYYY-MM-DD"),
    // docDate: new Date().toISOString(),
    docLines: "",
    docStatus: 0,
    supplyNo: "",
    docRef1: "",
    docRef2: "",
    docTerm: "",
    storeNo: userDetails?.siteCode,
    docRemk1: "",
    postDate: "",
    deliveryDate: moment().format("YYYY-MM-DD"),
    createUser: userDetails?.username || userDetails?.usercode || "",
    staffNo: userDetails?.usercode,
  });
  // The status this screen must act on. For an existing document it is the value
  // loaded from the database (stockHdrs.docStatus); the raw ?status= from the URL
  // is only a fallback for a NEW document, which has no database status yet. The
  // posting route and every field lock read this, so a stale link can neither
  // unlock a posted document nor lock an open one.
  const isPostedDoc = stockHdrs.docStatus === 7 || stockHdrs.docStatus === "7";
  const urlStatus = urlDocNo ? (isPostedDoc ? "7" : "0") : urlStatusParam;

  const [cartData, setCartData] = useState([]);
  const [supplierInfo, setSupplierInfo] = useState({
    Attn: "",
    line1: "",
    line2: "",
    line3: "",
    sline1: "",
    sline2: "",
    sline3: "",
    pcode: "",
    spcode: "",
  });
  const [controlData, setControlData] = useState({
    docNo: "",
    RunningNo: "",
  });

  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [pendingCartItem, setPendingCartItem] = useState(null);
  const [validationErrors, setValidationErrors] = useState([]);
  const [showValidationDialog, setShowValidationDialog] = useState(false);
  const [brandOption, setBrandOption] = useState([]);
  const [rangeOptions, setRangeOptions] = useState([]);
  const [initial, setInitial] = useState(true);

  // Add new state for temporary filter values
  const [tempFilters, setTempFilters] = useState({
    brand: [],
    range: [],
  });

  // Add these state declarations near other states
  const [filters, setFilters] = useState({
    brand: [],
    range: [],
    department: ["RETAIL PRODUCT", "SALON PRODUCT"],
  });

  // Add apply filters function
  const handleApplyFilters = () => {
    setLoading(true);

    // Store original data if not already stored
    if (!originalStockList.length && stockList.length) {
      setOriginalStockList(stockList);
    }

    // If no filters are active, restore original data
    if (
      !filters.brand.length &&
      !filters.range.length &&
      filters.department.length === 2
    ) {
      setStockList(originalStockList);
      setFilteredItemTotal(originalStockList.length);
      setLoading(false);
      return;
    }

    const filteredList = originalStockList.filter((item) => {
      // Brand filter
      if (filters.brand.length > 0) {
        const brandMatch = filters.brand.some(
          (brand) =>
            brand.value === item.BrandCode || brand.label === item.Brand
        );
        if (!brandMatch) return false;
      }

      // Range filter
      if (filters.range.length > 0) {
        const rangeMatch = filters.range.some(
          (range) =>
            range.value === item.RangeCode || range.label === item.Range
        );
        if (!rangeMatch) return false;
      }

      // Department filter
      if (filters.department.length > 0) {
        const departmentMatch = filters.department.includes(item.Department);
        if (!departmentMatch) return false;
      }

      return true;
    });

    setStockList(filteredList);
    setFilteredItemTotal(filteredList.length);
    setPagination((prev) => ({ ...prev, page: 1 })); // Reset to first page
    setLoading(false);
  };

  // Add this function to help with debugging
  const logFilterState = () => {
    console.log("Current Filters:", {
      brand: filters.brand,
      range: filters.range,
      department: filters.department,
    });
    console.log("Original List Length:", originalStockList.length);
    console.log("Filtered List Length:", stockList.length);
  };

  // Update the filter handlers to include logging
  const handleBrandChange = (selected) => {
    setFilters((prev) => ({
      ...prev,
      brand: selected,
    }));
  };

  const handleRangeChange = (selected) => {
    setFilters((prev) => ({
      ...prev,
      range: selected,
    }));
  };

  const handleDepartmentChange = (department) => {
    setLoading(true);

    // Update filters state
    const newFilters = {
      ...filters,
      department: filters.department.includes(department)
        ? filters.department.filter((d) => d !== department)
        : [...filters.department, department],
    };
    setFilters(newFilters);

    // Store original data if not already stored
    if (!originalStockList.length && stockList.length) {
      setOriginalStockList(stockList);
    }

    console.log(newFilters, "fil0");

    // If no filters are active, restore original data
    if (
      !newFilters.brand.length &&
      !newFilters.range.length &&
      newFilters.department.length === 2
    ) {
      setStockList(originalStockList);
      setItemTotal(originalStockList.length);
      setLoading(false);
      return;
    }

    // Apply filters immediately
    const filteredList = originalStockList.filter((item) => {
      console.log(item, "item");

      // Brand filter
      if (newFilters.brand.length > 0) {
        const brandMatch = newFilters.brand.some(
          (brand) =>
            brand.value === item.BrandCode || brand.label === item.Brand
        );
        if (!brandMatch) return false;
      }

      // Range filter
      if (newFilters.range.length > 0) {
        const rangeMatch = newFilters.range.some(
          (range) =>
            range.value === item.RangeCode || range.label === item.Range
        );
        if (!rangeMatch) return false;
      }

      // Department filter
      if (newFilters.department.length > 0) {
        const departmentMatch = newFilters.department.includes(item.Department);
        if (!departmentMatch) return false;
      }

      return true;
    });

    setStockList(filteredList);
    setFilteredItemTotal(filteredList.length);
    setPagination((prev) => ({ ...prev, page: 1 })); // Reset to first page
    setLoading(false);
  };

  // Add this effect to help with debugging
  // useEffect(() => {
  //   if (originalStockList.length > 0) {
  //     console.log("Sample Item Structure:", originalStockList[0]);
  //   }
  // }, [originalStockList]);

  // Add this near other state declarations
  const [searchTimer, setSearchTimer] = useState(null);

  // Add sorting state for ItemTable
  const [sortConfig, setSortConfig] = useState({ key: null, direction: "asc" });

  const handleSearch = (e) => {
    const searchValue = e.target.value.trim().toLowerCase();

    console.log(searchValue, "sv");

    // Clear any existing timer
    if (searchTimer) {
      clearTimeout(searchTimer);
    }

    // Store original data if not already stored
    if (!originalStockList.length && stockList.length) {
      console.log(searchValue, "sv0");

      setOriginalStockList(stockList);
    }

    if (!searchValue) {
      // If search is empty, restore original data
      console.log(searchValue, "sv1");

      setStockList(originalStockList);
      setFilteredItemTotal(originalStockList.length);
      setLoading(false);
      // Reset pagination to first page when clearing search
      setPagination((prev) => ({ ...prev, page: 1 }));

      return;
    }

    setLoading(true);

    // Set new timer
    const timer = setTimeout(() => {
      const filteredList = originalStockList.filter((item) => {
        console.log(searchValue, "sv2");

        return (
          item.stockCode?.toLowerCase().includes(searchValue) ||
          item.stockName?.toLowerCase().includes(searchValue) ||
          item.uomDescription?.toLowerCase().includes(searchValue) ||
          item.brandCode?.toLowerCase().includes(searchValue) ||
          item.rangeCode?.toLowerCase().includes(searchValue) ||
          item.linkCode?.toLowerCase().includes(searchValue)
        );
      });

      setStockList(filteredList);
      setFilteredItemTotal(filteredList.length);
      setLoading(false);
      // Reset pagination to first page when filtering
      setPagination((prev) => ({ ...prev, page: 1 }));
    }, 500); // Reduced to 500ms for better responsiveness

    setSearchTimer(timer);
  };

  // Add cleanup on component unmount
  useEffect(() => {
    return () => {
      if (searchTimer) {
        clearTimeout(searchTimer);
      }
    };
  }, [searchTimer]);

  // Update filtered count whenever stockList changes
  useEffect(() => {
    setFilteredItemTotal(stockList.length);
  }, [stockList]);

  // Add sorting function for ItemTable
  const handleSort = (key) => {
    let direction = "asc";
    if (sortConfig.key === key && sortConfig.direction === "asc") {
      direction = "desc";
    }
    setSortConfig({ key, direction });

    const sortedList = [...stockList].sort((a, b) => {
      if (a[key] < b[key]) return direction === "asc" ? -1 : 1;
      if (a[key] > b[key]) return direction === "asc" ? 1 : -1;
      return 0;
    });

    setStockList(sortedList);
    // Reset pagination to first page when sorting
    setPagination((prev) => ({ ...prev, page: 1 }));
  };

  useEffect(() => {
    const initializeData = async () => {
      setLoading(true);
      setPageLoading(true);

      try {
        if (urlDocNo) {
          // If editing existing document
          const filter = {
            where: {
              movCode: "GRN",
              docNo: urlDocNo,
            },
          };
          await getStockHdr(filter);
          console.log(urlStatus, urlStatus === 7);

          if (urlStatus != 7) {
            await getOptions();
            await getStockDetails();
          }

          await getStockHdrDetails(filter);
          await getSupplyList(stockHdrs.supplyNo);
          setPageLoading(false);
          setInitial(false);
        } else {
          // If creating new document
          // await getDocNo();
          await getSupplyList();
          await getStockDetails();
          await getOptions();

          setPageLoading(false);
          setInitial(false);
        }
      } catch (error) {
        console.error("Error initializing data:", error);
        toast({
          variant: "destructive",
          title: "Error",
          description: "Failed to load initial data",
        });
      } finally {
        // setLoading(false);
        setPageLoading(false);
      }
    };

    initializeData();
  }, []);

  useEffect(() => {
    console.log(itemFilter.whereArray, "wherearray");
    console.log(
      stockList.length > 0,
      itemFilter.whereArray.department.length >= 1,
      "koikkk"
    );
    console.log(initial);

    // if (stockList.length > 0 && itemFilter.whereArray.department.length >= 1) {
    //   setLoading(true);
    //   getStockDetails();
    // }
    if (!initial) {
      setLoading(true);
      getStockDetails();
    }
  }, [
    itemFilter.skip,
    debouncedSearchValue,
    itemFilter.whereArray.department.length,
    itemFilter.whereArray.brand,
    itemFilter.whereArray.range,
  ]);

  const getStockHdr = async (filter) => {
    try {
      const response = await apiService.get(
        `StkMovdocHdrs${buildFilterQuery(filter)}`
      );
      const data = response[0];
      console.log(response, "data for stock header");
      setStockHdrs((prev) => ({
        ...prev,
        docNo: data.docNo,
        docDate: moment(data.docDate).format("YYYY-MM-DD"),
        // docDate: data.docDate,

        docStatus: data.docStatus,
        supplyNo: data.supplyNo,
        docRef1: data.docRef1,
        docRef2: data.docRef2,
        docTerm: data.docTerm,
        storeNo: data.storeNo,
        docRemk1: data.docRemk1,
        deliveryDate: moment(data.recExpect).format("YYYY-MM-DD"),
        postDate: data.postDate,
        docLines: data.docLines,
        createUser: data.createUser,
        staffNo: data.staffNo,
        createDate: data.createDate,
        // postDate: data.postDate
      }));
      setSupplierInfo({
        Attn: data?.docAttn,
        line1: data?.baddr1,
        line2: data?.baddr2,
        line3: data?.baddr3,
        pcode: data?.bpostcode,
        sline1: data?.daddr1,
        sline2: data?.daddr2,
        sline3: data?.daddr3,
        spcode: data?.dpostcode,
      });

      console.log(supplierInfo, "ddd2");
    } catch (error) {
      console.error("Error fetching stock header data:", error);
      showError("Failed to fetch stock header data.");
    }
  };

  const getOptions = async () => {
    Promise.all([
      apiService.get(`ItemBrands${buildFilterQuery(dropDownFilter)}`),
      apiService.get(`ItemRanges${buildCountQuery(dropDownFilter)}`),
    ]).then(([brands, ranges]) => {
      console.log(brands);
      console.log(ranges);
      const brandOp = brands.map((item) => ({
        value: item.itmCode,
        label: item.itmDesc,
      }));
      // Remove duplicates from ranges based on itmCode
      const uniqueRanges = ranges.reduce((acc, current) => {
        const x = acc.find((item) => item.itmCode === current.itmCode);
        if (!x) {
          acc.push(current);
        }
        return acc;
      }, []);

      const rangeOp = uniqueRanges.map((item) => ({
        value: item.itmCode,
        label: item.itmDesc,
      }));

      setBrandOption(brandOp);
      setRangeOptions(rangeOp);
    });
  };

  const getBatches = async (filter) => {
    try {
      const [batches] = await Promise.all([
        apiService.get(`ItemBatches${buildFilterQuery(filter)}`),
      ]);

      // Filter out items with empty or null batchNo
      const validBatches = batches.filter(
        (item) => item.batchNo && item.batchNo.trim() !== ""
      );

      // Remove duplicates based on batchNo
      const uniqueBatches = validBatches.reduce((acc, current) => {
        const exists = acc.find((item) => item.batchNo === current.batchNo);
        if (!exists) acc.push(current);
        return acc;
      }, []);

      setBatches(uniqueBatches);

      const formattedOptions = uniqueBatches.map((item) => ({
        value: item.batchNo,
        label: item.expDate,
      }));

      setBatchOptions(formattedOptions);
    } catch (error) {
      console.error("Error fetching batch options:", error);
    }
  };

  const getStockDetails = async () => {
    // const filter = buildFilterObject(itemFilter);
    // const countFilter = buildCountObject(itemFilter);
    // console.log(countFilter, "filial");
    // // const query = `?${qs.stringify({ filter }, { encode: false })}`;
    // const query = `?filter=${encodeURIComponent(JSON.stringify(filter))}`;
    // const countQuery = `?where=${encodeURIComponent(
    //   JSON.stringify(countFilter.where)
    // )}`;
    // const fil={
    //   site:'MC01'
    // }
    //     const query = `?site=${encodeURIComponent(JSON.stringify(filt))}`;

    const query = `?Site=${userDetails.siteCode}`;

    // apiService.get(`PackageItemDetails${query}`),
    // apiService.get(`PackageItemDetails/count${countQuery}`),

    apiService1
      .get(`api/GetInvitems${query}`)
      // apiService1.get(`api/GetInvitems/count${countQuery}`),
      // apiService.get(`GetInvItems${query}`),

      .then(async (res) => {
        const stockDetails = Array.isArray(res?.result) ? res.result : [];
        const count = stockDetails.length;
        setLoading(false);
        const baseRes = stockDetails.map((item) => ({
          ...item,
          Qty: "",
          expiryDate: null,
          Price:
            roundMoney(
              Number(item?.item_Price) ||
                Number(item?.Price) ||
                Number(item?.Cost) ||
                0
            ),
          docAmt: null,
        }));
        const updatedRes = await enrichStockItemsWithDecimalFlag(baseRes);

        // Debug logging to see what price fields are available
        console.log("Sample item from API:", stockDetails[0]);
        console.log("Updated items with Price field:", updatedRes[0]);
        console.log("Total items:", count);

        setStockList(updatedRes);
        setOriginalStockList(updatedRes);
        setItemTotal(count);
        setFilteredItemTotal(count); // Initially, filtered count equals total count
      })
      .catch((err) => {
        setLoading(false);
        console.error("Error fetching stock details:", err);
        toast.error("Failed to fetch stock details");
      });
  };

  const getSupplyList = async (supplycode, { selectAlways } = {}) => {
    try {
      const res = await apiService.get("ItemSupplies");
      const list = Array.isArray(res) ? res : [];

      const supplyOption = list
        .filter((item) => item.splyCode)
        .map((item) => ({
          label: item.supplydesc,
          value: item.splyCode,
        }));

      setSupplyOptions(supplyOption);

      if (selectAlways || !urlDocNo) {
        setStockHdrs((prev) => ({
          ...prev,
          supplyNo: supplycode ? supplycode : supplyOption[0]?.value || null,
        }));
      }
    } catch (err) {
      console.error("Error fetching supply list:", err);
      toast.error("Failed to fetch supply list");
    }
  };

  const handleSupplierCreated = async (created) => {
    await getSupplyList(created?.splyCode, { selectAlways: true });
  };

  const getDocNo = async () => {
    try {
      const codeDesc = "Goods Receive Note";
      const siteCode = userDetails?.siteCode;
      const res = await apiService.get(
        `ControlNos?filter={"where":{"and":[{"controlDescription":"${codeDesc}"},{"siteCode":"${siteCode}"}]}}`
      );

      if (!res?.[0]) return null;

      const docNo = res[0].controlPrefix + res[0].siteCode + res[0].controlNo;

      const controlData = {
        docNo: docNo,
        RunningNo: res[0].controlNo,
      };

      return { docNo, controlData };

      setStockHdrs((prev) => ({
        ...prev,
        docNo: docNo,
      }));

      setControlData(controlData);

      const docNoAdd = cartData.map((item) => ({
        ...item,
        docNo: docNo,
      }));
      setCartData(docNoAdd);
    } catch (err) {
      console.error("Error fetching doc number:", err);
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to generate document number",
      });
    }
  };

  // Claims (and verifies) the next GRN number BEFORE the document is created.
  // Throws if the number could not be claimed, so nothing is written on failure.
  // Returns the number actually owned - which differs from the one the form was
  // showing only if another user claimed it first.
  const addNewControlNumber = async (controlData, expectedDocNo) => {
    const claim = await claimControlNumber({
      controlDescription: "Goods Receive Note",
      siteCode: userDetails?.siteCode,
    });

    console.log(
      `[controlNo] GRN claimed ${claim.docNo} ` +
        `(form showed ${expectedDocNo || controlData?.docNo || "-"}, ` +
        `strategy=${claim.strategy}, attempt=${claim.attempts}, ` +
        `counter now ${claim.nextControlNo})`
    );

    return claim.docNo;
  };

  // Helper function to reconstruct batch state from stored database fields
  const reconstructBatchState = async (cartItem) => {
    if (cartItem.ordMemo1 === "specific" && cartItem.ordMemo2) {
      try {
        // Parse batch breakdown from ordMemo2 with validation
        const batchBreakdown = cartItem.ordMemo2.split(",").map((batch) => {
          const [batchNo, quantity] = batch.split(":");
          const parsedQuantity = Number(quantity);
          
          // Validate batch data
          if (!batchNo || isNaN(parsedQuantity) || parsedQuantity <= 0) {
            console.warn(`Invalid batch data: ${batch}`, { batchNo, quantity: parsedQuantity });
            return null;
          }
          
          return { batchNo, quantity: parsedQuantity };
        }).filter(Boolean); // Remove invalid entries

        // Check if we have valid batch data
        if (batchBreakdown.length === 0) {
          console.warn("No valid batch data found in ordMemo2:", cartItem.ordMemo2);
          return null;
        }

        // Fetch ItemBatches data to get fresh expiry dates
        const itemBatchesFilter = {
          where: {
            and: [
              { itemCode: cartItem.itemcode },
              { siteCode: userDetails.siteCode },
              { uom: cartItem.docUom },
              { or: batchBreakdown.map((b) => ({ batchNo: b.batchNo })) },
            ],
          },
        };

        const itemBatchesResponse = await apiService.get(
          `ItemBatches?filter=${encodeURIComponent(
            JSON.stringify(itemBatchesFilter)
          )}`
        ).catch((error) => {
          console.error("Failed to fetch ItemBatches during reconstruction:", error);
          // Return empty array to continue with available data
          return [];
        });

        // Map batch data with fresh expiry dates from API
        const enrichedBatchDetails = batchBreakdown.map((batch) => {
          const apiBatch = itemBatchesResponse.find(
            (api) => api.batchNo === batch.batchNo
          );
          return {
            batchNo: batch.batchNo,
            quantity: batch.quantity,
            expDate: apiBatch?.expDate || null,
            batchCost: apiBatch?.batchCost || 0,
          };
        });

        // Return reconstructed batch details
        return {
          batchNo: enrichedBatchDetails.map((b) => b.batchNo).join(", "),
          expDate: enrichedBatchDetails
            .map((b) => b.expDate)
            .filter(Boolean)
            .join(", "),
          totalQty: enrichedBatchDetails.reduce((sum, b) => sum + b.quantity, 0),
          batchDetails: enrichedBatchDetails,
        };
      } catch (error) {
        console.error("Error reconstructing batch state:", error);
        toast.error("Failed to load batch information.");
        return null;
      }
    }

    return null; // No batch data stored
  };

  const getStockHdrDetails = async (filter) => {
    try {
      const response = await apiService.get(
        `StkMovdocDtls${buildFilterQuery(filter ?? filter)}`
      );

      // Reconstruct batch state for each item
      const reconstructedItems = await Promise.all(
        response.map(async (item) => {
          const batchState = await reconstructBatchState(item);
          if (batchState) {
            return {
              ...item,
              batchDetails: {
                individualBatches: batchState.batchDetails,
              },
            };
          }
          return item;
        })
      );

      let enrichedItems = (
        await enrichStockItemsWithDecimalFlag(reconstructedItems)
      ).map(roundStockLineMoney);

      if (
        getConfigValue("BATCH_NO") !== "Yes" &&
        getConfigValue("EXPIRY_DATE") === "Yes"
      ) {
        enrichedItems = await Promise.all(
          enrichedItems.map(async (item) => {
            const stored = await storedNoBatchExpiry(
              item.itemcode,
              userDetails?.siteCode,
              item.docUom
            ).catch(() => "");
            if (!stored) return { ...item, expiryFromStock: false };
            return { ...item, docExpdate: stored, expiryFromStock: true };
          })
        );
      }

      setCartItems(enrichedItems);
      setCartData(enrichedItems);
      setLoading(false);
    } catch (err) {
      console.error("Error fetching stock header details:", err);
    }
  };

  const postStockDetails = async (cart) => {
    try {
      console.log(cart, "cart");

      // First, find items to be deleted
      const itemsToDelete = cartItems.filter(
        (cartItem) => !cart.some((item) => item.docId === cartItem.docId)
      );

      // Group items by operation type
      const itemsToUpdate = cart.filter((item) => item.docId);
      const itemsToCreate = cart.filter((item) => !item.docId);
      console.log(itemsToDelete, "itemsToDelete");

      // Execute deletions first (in parallel)
      if (itemsToDelete.length > 0) {
        await Promise.all(
          itemsToDelete.map((item) =>
            apiService
              .delete(`StkMovdocDtls/${item.docId}`)
              .then(() => console.log(`Deleted item with docId: ${item.docId}`))
              .catch((error) => {
                console.error(`Failed to delete item ${item.docId}:`, error);
                throw error;
              })
          )
        );
      }

      // Execute updates (in parallel)
      if (itemsToUpdate.length > 0) {
        await Promise.all(
          itemsToUpdate.map((item) =>
            apiService
              .patch(`StkMovdocDtls/${item.docId}`, item)
              .then(() => console.log(`Updated item with docId: ${item.docId}`))
              .catch((error) => {
                console.error(`Failed to update item ${item.docId}:`, error);
                throw error;
              })
          )
        );
      }

      // Execute creates (in parallel)
      if (itemsToCreate.length > 0) {
        await Promise.all(
          itemsToCreate.map((item) =>
            apiService
              .post("StkMovdocDtls", item)
              .then(() => console.log("Created new item"))
              .catch((error) => {
                console.error("Failed to create item:", error);
                throw error;
              })
          )
        );
      }

      // toast.success("All items processed successfully");
      return true;
    } catch (error) {
      console.error("Error during stock details processing:", error);
      toast.error("Failed to process some items");
      throw error; // Re-throw to handle in calling function
    }
  };

  const postStockHdr = async (data, type) => {
    console.log(data, "data stock h det post");
    if (type === "create") {
      try {
        const res = await apiService.post("StkMovdocHdrs", data);
        console.log(res, "post");
        return res;
      } catch (err) {
        // Do NOT swallow: a failed header write must abort the posting,
        // otherwise the lines and stock rows get written with no header.
        console.error("postStockHdr create failed:", err);
        throw err;
      }
    } else {
      try {
        let docNo = data.docNo;
        const res = await apiService.post(
          `StkMovdocHdrs/update?[where][docNo]=${docNo}`,
          data
        );
        return res;
      } catch (err) {
        console.error("postStockHdr update failed:", err);
        throw err;
      }
    }
  };

  const handleCalc = (e, index, field) => {
    const value = e.target.value;
    setStockList((prev) =>
      prev.map((item, i) =>
        i === index
          ? {
              ...item,
              [field]: coerceStockListFieldValue(field, value),
              docAmt:
                field === "Qty"
                  ? calcDocAmtFromQtyPrice(value, item.Price)
                  : calcDocAmtFromQtyPrice(item.Qty, value),
            }
          : item
      )
    );
  };

  const showError = (message) => {
    toast.error(message, {
      duration: 3000,
      position: "top-right",
    });
  };

  const showSuccess = (message) => {
    toast.success(message, {
      duration: 3000,
      position: "top-right",
    });
  };

  const handleSupplierChange = (e, field) => {
    setSupplierInfo((prev) => ({
      ...prev,
      [field]: e.target.value,
    }));
  };

  const validateForm = (
    hdrs = stockHdrs,
    cart = cartData,
    supplier = supplierInfo,
    type = "save"
  ) => {
    const errors = [];

    // Document Header Validations
    if (!hdrs.docNo) errors.push("Document number is required");
    if (!hdrs.docDate) errors.push("Document date is required");
    if (!hdrs.supplyNo) errors.push("Supply number is required");
    // if (!hdrs.docTerm) errors.push("Document term is required");

    // Cart Validation
    if (cart.length === 0) errors.push("Cart shouldn't be empty");

    // Batch and Expiry Date Validation - For both save and post when batch functionality is enabled
    if (getConfigValue('BATCH_NO') === "Yes") {
      cart.forEach((item, index) => {
        const itemDesc = item.itemdesc || item.itemcode;
        const itemNumber = index + 1;
        
        // Check for batch number - can be in docBatchNo or batchDetails.individualBatches
        const hasBatchNo = item.docBatchNo || 
                          (item.batchDetails?.individualBatches?.length > 0) ||
                          (item.selectedBatches?.batchDetails?.length > 0);
        
        if (!hasBatchNo) {
          errors.push(
            `Batch number is required for item ${itemNumber}: ${itemDesc}. Please click the edit icon to add batch number.`
          );
        }
      });
    }

    if (getConfigValue("EXPIRY_DATE") === "Yes") {
      cart.forEach((item, index) => {
        const itemDesc = item.itemdesc || item.itemcode;
        const itemNumber = index + 1;
        const hasExpiryDate = item.docExpdate ||
                             (item.batchDetails?.individualBatches?.some(b => b.expDate)) ||
                             (item.selectedBatches?.batchDetails?.some(b => b.expDate));

        if (!hasExpiryDate) {
          errors.push(
            `Expiry date is required for item ${itemNumber}: ${itemDesc}. Please click the edit icon to add expiry date.`
          );
        }
      });
    }

    if (errors.length > 0) {
      setValidationErrors(errors);
      setShowValidationDialog(true);
      return false;
    }

    return true;
  };

  // const handleDateChange = (e, type) => {
  //   const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  //   if (type === "deliveryDate") {
  //     let deliveryDate = moment.tz(e.target.value, tz).valueOf();
  //     let docDate = moment.tz(stockHdrs.docDate, tz).valueOf();
  //     if (docDate > deliveryDate) {
  //       showError("DeliveryDate date should be greater than doc date");
  //       return;
  //     }
  //     console.log(deliveryDate, docDate, "date");
  //   }
  //   setStockHdrs((prev) => ({
  //     ...prev,
  //     [type]: e.target.value,
  //   }));
  // };
  const handleDateChange = (e, type) => {
    // const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

    // if (type === "deliveryDate") {
    //   let deliveryDate = moment.tz(e.target.value, tz).valueOf();
    //   let docDate = moment.tz(stockHdrs.docDate, tz).valueOf();
    //   if (deliveryDate > docDate) {
    //     showError(
    //       "Delivery Date should be less than or equal to Doc Create Date"
    //     );
    //     return;
    //   }
    //   console.log(deliveryDate, docDate, "date");
    // }
    setStockHdrs((prev) => ({
      ...prev,
      [type]: e.target.value,
    }));
  };

  const handleEditCart = useCallback((e, type) => {
    const value = e.target.value;
    setEditData((prev) => ({
      ...prev,
      [type]: value,
    }));
  }, []);

  const handleEditSubmit = useCallback(
    (updatedEditData) => {
      if (!updatedEditData.docQty || !updatedEditData.docPrice) {
        toast.error("Quantity and Price are required");
        return;
      }

      if (!validateQtyForItemOrToast(updatedEditData.docQty, updatedEditData, { toast })) {
        return;
      }

      console.log(updatedEditData, "updatedEditData");

      // Prepare ordMemo fields if batch is set
      let ordMemoFields = {
        ordMemo1: "",
        ordMemo2: "",
        ordMemo3: "0",
        ordMemo4: "",
      };

      if (getConfigValue('BATCH_NO') === "Yes" && updatedEditData.docBatchNo) {
        // Store batch info in ordMemo fields for persistence
        ordMemoFields.ordMemo1 = "specific";
        ordMemoFields.ordMemo2 = `${updatedEditData.docBatchNo}:${updatedEditData.docQty}`;
        ordMemoFields.ordMemo3 = "0"; // No "No Batch" qty in GRN
        ordMemoFields.ordMemo4 =
          formatOrdMemo4Pair(updatedEditData.docExpdate, updatedEditData.docQty) ||
          "";
      }

      const updatedItem = {
        ...updatedEditData,
        docQty: Number(updatedEditData.docQty),
        docPrice: roundMoney(updatedEditData.docPrice),
        docAmt: roundMoney(
          Number(updatedEditData.docQty) * Number(updatedEditData.docPrice)
        ),
        // Add ordMemo fields for batch persistence
        ...ordMemoFields,
      };

      setCartData((prev) =>
        prev.map((item, index) => (index === editingIndex ? updatedItem : item))
      );

      setShowEditDialog(false);
      setEditData(null);
      setEditingIndex(null);
      toast.success("Item updated successfully");
    },
    [editingIndex]
  );

  const editPopup = async (item, index) => {
    setIsBatchEdit(false);
    console.log(item, "item");

    // Handle expiry date - format properly for HTML date input
    let expiryDate = "";
    if (item.docExpdate) {
      try {
        // Handle ISO date format (e.g., "2025-10-22T00:00:00.000Z")
        if (item.docExpdate.includes("T") || item.docExpdate.includes("Z")) {
          // Convert ISO date to YYYY-MM-DD format for HTML date input
          const date = new Date(item.docExpdate);
          if (!isNaN(date.getTime())) {
            expiryDate = date.toISOString().split("T")[0];
          }
        }
        // Handle DD/MM/YYYY format (e.g., "25/08/2025 7:43:32 PM")
        else if (item.docExpdate.includes("/")) {
          const parts = item.docExpdate.split(" ")[0].split("/");
          if (parts.length === 3) {
            const day = parts[0].padStart(2, "0");
            const month = parts[1].padStart(2, "0");
            const year = parts[2];
            expiryDate = `${year}-${month}-${day}`;
          }
        }
        // If it's already in YYYY-MM-DD format, extract just the date part
        else if (item.docExpdate.includes("-")) {
          // Extract just the date part (YYYY-MM-DD) from YYYY-MM-DD HH:MM:SS
          expiryDate = item.docExpdate.split(" ")[0];
        }
        // Handle other date formats by trying to parse them
        else {
          const date = new Date(item.docExpdate);
          if (!isNaN(date.getTime())) {
            expiryDate = date.toISOString().split("T")[0];
          }
        }
      } catch (error) {
        console.error("Error parsing expiry date:", error);
        expiryDate = "";
      }
    } else {
      // If no expiry date exists, set default to 365 days from today
      expiryDate = calculateDefaultExpiryDate();
    }

    let expiryFromStock = !!item.expiryFromStock;
    if (
      getConfigValue("BATCH_NO") !== "Yes" &&
      getConfigValue("EXPIRY_DATE") === "Yes"
    ) {
      const stored = await storedNoBatchExpiry(
        item.itemcode,
        userDetails?.siteCode,
        item.docUom
      ).catch(() => "");
      if (stored) {
        expiryDate = stored;
        expiryFromStock = true;
      }
    }

    console.log("Original docExpdate:", item.docExpdate);
    console.log("Processed expiryDate:", expiryDate);

    const newEditData = {
      ...item,
      docQty: Number(item.docQty) || 0,
      docPrice: Number(item.docPrice) || 0,
      docExpdate: expiryDate,
      expiryFromStock,
      itemRemark: item.itemRemark || "",
      docBatchNo: item.docBatchNo || "",
    };

    console.log("New editData:", newEditData);
    setEditData(newEditData);
    setEditingIndex(index);
    setShowEditDialog(true);
  };

  const onDeleteCart = (item, index) => {
    setCartData((prev) => prev.filter((_, i) => i !== index));
    toast.success("Item removed from cart");
  };

  const addItemToCart = (newCartItem, index) => {
    setCartData((prev) => [...prev, newCartItem]);
    toast.success("Item added to cart");

    setStockList((prev) =>
      prev.map((stockItem, i) =>
        i === index ? { 
          ...stockItem, 
          Qty: "",
          selectedBatches: null // Clear batch selection when added to cart
        } : stockItem
      )
    );
  };

  const addToCart = async (index, item) => {
    if (isEmptyOrInvalidQty(item.Qty)) {
      toast.error("Please enter a valid quantity");
      return;
    }

    if (!validateQtyForItemOrToast(item.Qty, item, { toast })) {
      return;
    }

    // Ensure we have a valid price, fallback to 0 if undefined/null
    const price = roundMoney(item.Price);
    const amount = roundMoney(parseQtyNumber(item.Qty) * price);

    // Debug logging
    console.log("Adding item to cart:", {
      item,
      Qty: item.Qty,
      Price: item.Price,
      calculatedPrice: price,
      amount,
    });

    let docExpdate =
      getConfigValue("EXPIRY_DATE") === "Yes" ? calculateDefaultExpiryDate() : "";
    let expiryFromStock = false;
    if (
      getConfigValue("BATCH_NO") !== "Yes" &&
      getConfigValue("EXPIRY_DATE") === "Yes"
    ) {
      const stored = await storedNoBatchExpiry(
        item.stockCode,
        userDetails?.siteCode,
        item.uom || ""
      ).catch(() => "");
      if (stored) {
        docExpdate = stored;
        expiryFromStock = true;
      }
    }

    const newCartItem = {
      id: cartData.length + 1,
      // docId: cartData.length + 1,
      docAmt: amount,
      docNo: stockHdrs?.docNo || "",
      movCode: "GRN",
      movType: "GRN",
      docLineno: cartData.length + 1,
      docDate: stockHdrs.docDate,
      itemcode: item.stockCode,
      itemdesc: item.stockName,
      docQty: parseQtyNumber(item.Qty),
      docFocqty: 0,
      docTtlqty: parseQtyNumber(item.Qty),
      docPrice: price,
      docPdisc: 0,
      docDisc: 0,
      recQty1: 0,
      postedQty: 0,
      cancelQty: 0,
      createUser: userDetails?.username || "SYSTEM",
      createDate: stockHdrs.docDate,
      docUom: item.uom || "",
      docExpdate,
      expiryFromStock,

      itmBrand: item.brandCode,
      itmRange: item.rangeCode,
      itmBrandDesc: item.brand,
      itmRangeDesc: item.range || "",
      DOCUOMDesc: item.uomDescription,
      allowDecimalQty: item.allowDecimalQty ?? false,
      itemRemark: item?.itemRemark || null,
      itemprice: Number(item.Cost) || 0,
      // Only set docBatchNo if batch functionality is enabled
      // docBatchNo: getConfigValue('BATCH_NO') === "Yes" ? (item.batchno || null) : null,
      docBatchNo: "",
      // Set useExistingBatch to true if item already has a batch number
      useExistingBatch:
        getConfigValue('BATCH_NO') === "Yes" ? !!item.batchno : false,

      docMdisc: 0,
      recTtl: parseQtyNumber(item.Qty),
      // Initialize ordMemo fields (will be populated when batch is edited)
      ordMemo1: "",
      ordMemo2: "",
      ordMemo3: "0",
      ordMemo4: "",
    };

    // Modified duplicate detection logic to allow same item with different batches
    const existingItemIndex = cartData.findIndex(
      (cartItem) =>
        cartItem.itemcode === item.stockCode && 
        cartItem.docUom === item.itemUom &&
        cartItem.docBatchNo === newCartItem.docBatchNo // Add batch comparison
    );

    if (existingItemIndex !== -1) {
      setPendingCartItem({ newCartItem, index });
      setShowConfirmDialog(true);
      return;
    }

    addItemToCart(newCartItem, index);
  };

  // Helper function to group cart items by itemcode+uom and combine multiple batches
  const groupCartItemsByItem = (cartItems) => {
    const grouped = new Map();

    cartItems.forEach((item) => {
      const key = `${item.itemcode}-${item.docUom}`;

      if (!grouped.has(key)) {
        grouped.set(key, {
          ...item,
          docQty: Number(item.docQty) || 0,
          docAmt: roundMoney(item.docAmt),
          batchDetails: { individualBatches: [] },
        });
      } else {
        const existing = grouped.get(key);
        existing.docQty += Number(item.docQty) || 0;
        existing.docAmt = roundMoney(
          existing.docAmt + (Number(item.docAmt) || 0)
        );
      }

      const g = grouped.get(key);

      // Capture batch info if present and enabled
      if (getConfigValue('BATCH_NO') === "Yes" && item.docBatchNo) {
        g.batchDetails.individualBatches.push({
          batchNo: item.docBatchNo,
          quantity: Number(item.docQty) || 0,
          expDate: item.docExpdate,
          batchCost: item.itemprice,
        });
      }
    });

    // Consolidate duplicate batch numbers and sync totals
    return Array.from(grouped.values()).map((g) => {
      if (getConfigValue('BATCH_NO') === "Yes" && g.batchDetails?.individualBatches?.length) {
        const consolidated = new Map();
        g.batchDetails.individualBatches.forEach((b) => {
          const k = b.batchNo || "No Batch";
          const prev = consolidated.get(k);
          if (prev) {
            prev.quantity += Number(b.quantity) || 0;
            if (!prev.expDate && b.expDate) prev.expDate = b.expDate;
          } else {
            consolidated.set(k, {
              batchNo: b.batchNo,
              quantity: Number(b.quantity) || 0,
              expDate: b.expDate,
              batchCost: b.batchCost,
            });
          }
        });
        g.batchDetails.individualBatches = Array.from(consolidated.values());
      }

      g.docTtlqty = g.docQty;
      return g;
    });
  };

  // Helper function to update ItemBatches for multiple batches
  const updateItemBatchesForMultipleBatches = async (stktrnsRecords, groupedDetails, docNo) => {
    for (let i = 0; i < stktrnsRecords.length; i++) {
      const d = stktrnsRecords[i];
      const processedItem = groupedDetails[i];
      const trimmedItemCode = d.itemcode.replace(/0000$/, "");

      if (getConfigValue('BATCH_NO') === "Yes") {
        // Get batch details from the grouped item
        let batchDetails = [];
        if (processedItem?.batchDetails?.individualBatches?.length > 0) {
          batchDetails = processedItem.batchDetails.individualBatches;
        } else if (processedItem?.docBatchNo) {
          batchDetails = [{
            batchNo: processedItem.docBatchNo,
            quantity: processedItem.docQty,
            expDate: processedItem.docExpdate,
            batchCost: processedItem.itemprice
          }];
        }

        // Process each batch separately
        for (const batch of batchDetails) {
          // One batch number has one expiry. Match the existing row by batch number
          // and add quantity there. Do not create a second row for a different date.
          const batchCheckFilter = {
            where: {
              and: [
                { itemCode: trimmedItemCode },
                { siteCode: userDetails.siteCode },
                { uom: d.itemUom },
                { batchNo: batch.batchNo },
              ],
            },
          };

          try {
            const existingBatchCheck = await apiService.get(
              `ItemBatches?filter=${encodeURIComponent(
                JSON.stringify(batchCheckFilter)
              )}`
            );

            const existingBatch = pickItemBatch(existingBatchCheck, {
              batchNo: batch.batchNo,
              expDate: batch.expDate,
            });

            if (existingBatch) {
              // Keep the stored expiry. batchcost 0 tells updateqty not to replace it.
              const storedExpDate = storedExpiryDay(existingBatch);
              const batchUpdate = {
                itemcode: trimmedItemCode,
                sitecode: userDetails.siteCode,
                uom: d.itemUom,
                qty: Number(batch.quantity),
                batchcost: 0,
                batchno: existingBatch.batchNo || batch.batchNo,
                ...(getConfigValue('EXPIRY_DATE') === "Yes" && storedExpDate
                  ? { expDate: storedExpDate }
                  : {}),
              };

              await apiService
                .post("ItemBatches/updateqty", batchUpdate)
                .then(async (updated) => {
                  await writeInventoryLog({
                    trnDocNo: docNo,
                    itemCode: d.itemcode,
                    loginUser: userDetails.username,
                    siteCode: userDetails.siteCode,
                    logMsg: batchExchangeMessage(batchUpdate, updated, null),
                  });
                })
                .catch(async (err) => {
                  await writeInventoryLog({
                    trnDocNo: docNo,
                    itemCode: d.itemcode,
                    loginUser: userDetails.username,
                    siteCode: userDetails.siteCode,
                    logMsg: batchExchangeMessage(batchUpdate, null, err),
                  });
                  console.error(`Error updating batch ${batch.batchNo}:`, err);
                });
            } else {
              // For new batches, create a new batch record
              const batchUpdate = {
                itemCode: trimmedItemCode,
                siteCode: userDetails.siteCode,
                uom: d.itemUom,
                qty: Number(batch.quantity),
                batchCost: roundMoney(batch.batchCost),
                batchNo: batch.batchNo,
                ...(getConfigValue('EXPIRY_DATE') === "Yes" && {
                  expDate: batch.expDate || calculateDefaultExpiryDate(),
                }),
              };

              await apiService
                .post(`ItemBatches`, batchUpdate)
                .catch(async (err) => {
                  console.error(`Error creating batch ${batch.batchNo}:`, err);
                });
            }
          } catch (err) {
            console.error(`Error processing batch ${batch.batchNo}:`, err);
          }
        }
      } else {
        await applyNoBatchQtyChange({
          itemCode: trimmedItemCode,
          siteCode: userDetails.siteCode,
          uom: d.itemUom,
          qtyDelta: Number(d.trnQty),
          expDate: getConfigValue("EXPIRY_DATE") === "Yes" ? d.docExpdate : null,
          audit: {
            trnDocNo: d.trnDocno,
            itemCode: d.itemcode,
            loginUser: userDetails.username,
            siteCode: userDetails.siteCode,
          },
        }).catch(async (err) => {
          console.error(`Error updating item without batch:`, err);
        });
      }
    }
  };

  // Helper function to create Stktrnbatches records
  const createStktrnbatchesRecords = async (stktrnsRecords, processedDetails, type) => {
    if (getConfigValue('BATCH_NO') !== "Yes") {
      return; // Skip if batch functionality is disabled
    }

    try {
      for (let i = 0; i < stktrnsRecords.length; i++) {
        const stktrnRecord = stktrnsRecords[i];
        const processedItem = processedDetails[i];
        
        if (!stktrnRecord.id) {
          console.warn(`No Stktrns ID found for item ${stktrnRecord.itemcode}, skipping Stktrnbatches creation`);
          continue;
        }

        let batchDetails = [];

        // Get batch details based on item structure
        if (processedItem?.batchDetails?.individualBatches?.length > 0) {
          // Multiple batches (GRN with multiple batches)
          batchDetails = processedItem.batchDetails.individualBatches;
        } else if (processedItem?.docBatchNo) {
          // Single batch (GRN specific)
          batchDetails = [{
            batchNo: processedItem.docBatchNo,
            quantity: processedItem.docQty,
            expDate: processedItem.docExpdate,
            batchCost: processedItem.itemprice
          }];
        }

        // Create Stktrnbatches records for each batch
        for (const batch of batchDetails) {
          const stktrnbatchesPayload = {
            batchNo: batch.batchNo || "No Batch", // Use "No Batch" string for Stktrnbatches API
            stkTrnId: stktrnRecord.id,
            batchQty: batch.quantity // Positive for GRN (receiving stock)
          };

          try {
            await apiService.post("Stktrnbatches", stktrnbatchesPayload);
            console.log(`✅ Created Stktrnbatches for ${type}: ${batch.batchNo || "No Batch"} - ${batch.quantity} qty`);
          } catch (error) {
            console.error(`❌ Error creating Stktrnbatches for ${batch.batchNo || "No Batch"}:`, error);
          }
        }
      }
    } catch (error) {
      console.error("Error in createStktrnbatchesRecords:", error);
    }
  };

  const createTransactionObject = (item, docNo, storeNo) => {
    console.log(item, "trafr object");
    console.log(item.itemprice, "trafr object itemprice");

    const today = new Date();
    const timeStr =
      ("0" + today.getHours()).slice(-2) +
      ("0" + today.getMinutes()).slice(-2) +
      ("0" + today.getSeconds()).slice(-2);

    return {
      id: null,
      trnPost: moment().format("YYYY-MM-DD"),
      trnDate: stockHdrs.docDate,
      postTime: timeStr,
      aperiod: null,
      itemcode: item.itemcode + "0000",
      storeNo: storeNo,
      tstoreNo: null,
      fstoreNo: null,
      trnDocno: docNo,
      trnType: "GRN",
      trnDbQty: null,
      trnCrQty: null,
      trnQty: Number(item.docQty),
      trnBalqty: Number(item.docQty),
      trnBalcst: item.docAmt,
      trnAmt: item.docAmt,
      trnCost: item.docAmt,
      trnRef: null,
      hqUpdate: false,
      lineNo: item.docLineno,
      itemUom: item.docUom,
      movType: "GRN",
      // Only set itemBatch if batch functionality is enabled
      // Store comma-separated batch numbers if multiple batches, otherwise single batch
      itemBatch:
        getConfigValue("BATCH_NO") === "Yes"
          ? item?.batchDetails?.individualBatches?.length > 0
            ? item.batchDetails.individualBatches
                .map((batch) => batch.batchNo || "No Batch")
                .join(",")
            : item?.docBatchNo || "No Batch"
          : null,
      itemBatchCost: roundMoney(item.itemprice),
      stockIn: null,
      transPackageLineNo: null,
      // Only set docExpdate if batch functionality is enabled, use auto-calculated if needed
      docExpdate:
        getConfigValue('EXPIRY_DATE') === "Yes" 
          ? (item.docExpdate || calculateDefaultExpiryDate()) 
          : null,
      useExistingBatch: item.useExistingBatch,
    };
  };

  // Edit Posted Document Functions - START
  const editPostedStockHdrs = async (data) => {
    try {
      console.log("Editing posted stock header:", data);

      const res = await apiService.post(
        `StkMovdocHdrs/update?[where][docNo]=${data.docNo}`,
        data
      );
      console.log("Posted stock header updated successfully");
      return res;
    } catch (error) {
      console.error("Error updating posted stock header:", error);
      throw error;
    }
  };

  const editPostedStockDetails = async (details) => {
    try {
      console.log("Editing posted stock details:", details);

      // Filter items that have docId (existing items)
      const itemsToUpdate = details.filter(
        (item) => item.docId && item.docId !== "" && item.docId !== null
      );

      if (itemsToUpdate.length === 0) {
        console.log("No existing items to update");
        return true;
      }

      // Process each item for update
      await Promise.all(
        itemsToUpdate.map(async (item) => {
          try {
            // Update StkMovdocDtls - For posted docs, only allow editing price-related fields and remarks
            await apiService.post(
              `StkMovdocDtls/update?[where][docId]=${item.docId}`,
              {
                docPrice: item.docPrice, // ALLOW EDITING - This is the main field that can be changed
                docAmt: item.docAmt, // This will be recalculated based on new price
                itemRemark: item.itemRemark, // ALLOW EDITING - Remarks can be changed for posted docs
                // Keep all other fields as original values - they should not be changed for posted docs
              }
            );

            console.log(`Updated StkMovdocDtls for docId: ${item.docId}`);
          } catch (error) {
            console.error(
              `Failed to update StkMovdocDtls for docId ${item.docId}:`,
              error
            );
            throw error;
          }
        })
      );

      return true;
    } catch (error) {
      console.error("Error during posted stock details editing:", error);
      toast.error("Failed to update some posted document details");
      throw error;
    }
  };

  const editPostedStktrns = async (details, docNo) => {
    try {
      console.log("Editing posted Stktrns data:", details);

      await Promise.all(
        details.map(async (item) => {
          try {
            // 1. Get the ORIGINAL Stktrns record (what was posted before)
            const originalStktrnFilter = {
              where: {
                and: [
                  { trnDocno: docNo },
                  { storeNo: userDetails.siteCode },
                  { itemcode: item.itemcode + "0000" },
                ],
              },
            };

            const originalStktrn = await apiService.get(
              `Stktrns?filter=${encodeURIComponent(
                JSON.stringify(originalStktrnFilter)
              )}`
            );

            // 2. Get CURRENT balance from ItemOnQties
            const currentBalanceFilter = {
              where: {
                and: [
                  { itemcode: item.itemcode + "0000" },
                  { uom: item.docUom },
                  { sitecode: userDetails.siteCode },
                ],
              },
            };

            console.log(`🔍 ItemOnQties filter:`, currentBalanceFilter);

            let newBalQty, newBalCost, itemBatchCost;

            try {
              const url = `Itemonqties?filter=${encodeURIComponent(
                JSON.stringify(currentBalanceFilter)
              )}`;
              console.log(`🔍 ItemOnQties URL:`, url);

              const resp = await apiService.get(url);
              console.log(`🔍 ItemOnQties response:`, resp);

              if (resp && resp.length > 0) {
                const currentBalance = resp[0];
                console.log(`🔍 Current balance found:`, currentBalance);

                if (originalStktrn && originalStktrn.length > 0) {
                  const original = originalStktrn[0];
                  console.log(`🔍 Original Stktrns found:`, original);

                  // 3. Calculate NEW balance: Current - Original + New
                  // This is the key difference from regular posting!
                  newBalQty =
                    Number(currentBalance.trnBalqty) -
                    Number(original.trnQty) +
                    Number(item.docQty);
                  newBalCost =
                    Number(currentBalance.trnBalcst) -
                    Number(original.trnAmt) +
                    Number(item.docAmt);

                  console.log(`🔍 Balance calculation:`, {
                    currentQty: currentBalance.trnBalqty,
                    currentCost: currentBalance.trnBalcst,
                    originalQty: original.trnQty,
                    originalCost: original.trnAmt,
                    newQty: item.docQty,
                    newCost: item.docAmt,
                    newBalQty: newBalQty,
                    newBalCost: newBalCost,
                  });
                } else {
                  console.log(
                    `🔍 No original Stktrns found, using current balance + new values`
                  );
                  newBalQty =
                    Number(currentBalance.trnBalqty) + Number(item.docQty);
                  newBalCost =
                    Number(currentBalance.trnBalcst) + Number(item.docAmt);
                }

                itemBatchCost = (item.Cost || item.docPrice).toString();
              } else {
                console.log(
                  `🔍 No ItemOnQties records found for item ${item.itemcode}`
                );
                // Fallback: use new values directly
                newBalQty = Number(item.docQty);
                newBalCost = Number(item.docAmt);
                itemBatchCost = item.Cost;
              }
            } catch (error) {
              console.error(
                `Error fetching Itemonqties for ${item.itemcode}:`,
                error
              );
              // Fallback: use new values directly
              newBalQty = Number(item.docQty);
              newBalCost = Number(item.docAmt);
              itemBatchCost = item.Cost;
            }

            if (originalStktrn && originalStktrn.length > 0) {
              console.log(
                `🔄 Found existing Stktrns for item ${item.itemcode}, updating...`
              );

              // Update existing Stktrns record with corrected balance calculations
              const stktrnsUpdate = {
                trnQty: item.docQty, // New quantity
                trnAmt: item.docAmt, // New amount
                trnCost: item.docAmt, // New cost
                trnBalqty: newBalQty, // ✅ Corrected balance quantity
                trnBalcst: newBalCost, // ✅ Corrected balance cost
              };

              const whereClause = {
                trnDocno: docNo,
                storeNo: userDetails.siteCode,
                itemcode: item.itemcode + "0000",
              };

              await apiService.post(
                `Stktrns/update?where=${encodeURIComponent(
                  JSON.stringify(whereClause)
                )}`,
                stktrnsUpdate
              );

              console.log(
                `Updated Stktrns for item: ${item.itemcode} with corrected balances`
              );
            } else {
              console.log(
                `🆕 No existing Stktrns found for item ${item.itemcode}, creating new...`
              );

              // Insert new Stktrns record if doesn't exist
              const today = new Date();
              const timeStr =
                ("0" + today.getHours()).slice(-2) +
                ("0" + today.getMinutes()).slice(-2) +
                ("0" + today.getSeconds()).slice(-2);

              const newStktrns = {
                id: null,
                trnPost: moment().format("YYYY-MM-DD"),
                trnNo: null,
                trnDate: stockHdrs.docDate,
                postTime: timeStr,
                aperiod: null,
                itemcode: item.itemcode + "0000",
                storeNo: userDetails.siteCode,
                tstoreNo: null,
                fstoreNo: null,
                trnDocno: docNo,
                trnType: "GRN",
                trnDbQty: null,
                trnCrQty: null,
                trnQty: item.docQty,
                trnBalqty: newBalQty, // ✅ Corrected balance quantity
                trnBalcst: newBalCost, // ✅ Corrected balance cost
                trnAmt: item.docAmt,
                trnCost: item.docAmt,
                trnRef: null,
                hqUpdate: false,
                lineNo: item.docLineno,
                itemUom: item.docUom,
                movType: "GRN",
                itemBatch: item.docBatchNo,
                itemBatchCost: itemBatchCost,
                stockIn: null,
                transPackageLineNo: null,
                docExpdate: item.docExpdate,
              };

              let insertedStktrn;
              try {
                insertedStktrn = await apiService.post("Stktrns", newStktrns);
              } catch (err) {
                await logStktrnPost({
                  trnDocNo: docNo,
                  loginUser: userDetails.username,
                  siteCode: userDetails.siteCode,
                  sent: newStktrns,
                  error: err,
                });
                throw err;
              }
              await logStktrnPost({
                trnDocNo: docNo,
                loginUser: userDetails.username,
                siteCode: userDetails.siteCode,
                sent: newStktrns,
                response: insertedStktrn,
              });
              console.log(
                `Inserted new Stktrns for item: ${item.itemcode} with corrected balances`
              );
            }

            // ItemBatches update will be handled separately in editPostedItemBatches function
          } catch (error) {
            console.error(
              `Failed to process Stktrns for item ${item.itemcode}:`,
              error
            );
            throw error;
          }
        })
      );

      return true;
    } catch (error) {
      console.error("Error during posted Stktrns editing:", error);
      toast.error("Failed to update stock transaction records");
      throw error;
    }
  };

  const editPostedItemBatches = async (details) => {
    try {
      console.log("Editing posted ItemBatches data:", details);

      await Promise.all(
        details.map(async (item) => {
          try {
            // Update ItemBatches - batchCost is static, no weighted average needed
            const trimmedItemCode = item.itemcode.replace(/0000$/, "");

            if (getConfigValue('BATCH_NO') === "Yes") {
              // WITH BATCH NUMBERS: Find and update specific batch record
              console.log(
                `Processing ItemBatch update with BATCH_NO=Yes for ${item.itemcode}`
              );

              const specificBatchFilter = {
                where: {
                  and: [
                    { itemCode: trimmedItemCode },
                    { siteCode: userDetails.siteCode },
                    { uom: item.docUom },
                    item.docBatchNo
                      ? { batchNo: item.docBatchNo }
                      : { or: [{ batchNo: "" }, { batchNo: null }] },
                  ],
                },
              };

              try {
                const existingBatch = await apiService.get(
                  `ItemBatches?filter=${encodeURIComponent(
                    JSON.stringify(specificBatchFilter)
                  )}`
                );

                if (existingBatch && existingBatch.length > 0) {
                  const batchRecord = existingBatch[0];

                  // Update the existing batch record - batchCost remains static
                  const batchUpdate = {
                    itemCode: batchRecord.itemCode,
                    siteCode: batchRecord.siteCode,
                    batchNo: batchRecord.batchNo,
                    uom: batchRecord.uom,
                    qty: batchRecord.qty, // Keep original total quantity
                    expDate: batchRecord.expDate, // Keep original expiry date
                    batchCost: batchRecord.batchCost, // Keep original batch cost (static)
                  };

                  await apiService.patch(
                    `ItemBatches/${batchRecord.id}`,
                    batchUpdate
                  );
                  console.log(
                    `Updated ItemBatches for ${item.itemcode}, batch ${item.docBatchNo}: batchCost remains static at ${batchRecord.batchCost}`
                  );
                } else {
                  console.log(
                    `No existing batch found for item ${item.itemcode} with batch number ${item.docBatchNo}`
                  );
                }
              } catch (error) {
                console.error(
                  `Error updating ItemBatches for item ${item.itemcode}:`,
                  error
                );
                // Don't throw error here - batch cost update is not critical for the main operation
              }
            } else {
              // WITHOUT BATCH NUMBERS: Update single batch record
              console.log(
                `Processing ItemBatch update with BATCH_NO=No for ${item.itemcode}`
              );

              const singleBatchFilter = noBatchRowFilter(
                trimmedItemCode,
                userDetails.siteCode,
                item.docUom
              );

              try {
                const existingBatch = await apiService.get(
                  `ItemBatches?filter=${encodeURIComponent(
                    JSON.stringify(singleBatchFilter)
                  )}`
                );

                if (existingBatch && existingBatch.length > 0) {
                  const batchRecord = existingBatch[0];

                  // Update the batch record - batchCost remains static
                  const batchUpdate = {
                    itemCode: batchRecord.itemCode,
                    siteCode: batchRecord.siteCode,
                    batchNo: batchRecord.batchNo,
                    uom: batchRecord.uom,
                    qty: batchRecord.qty, // Keep original total quantity
                    expDate: batchRecord.expDate, // Keep original expiry date
                    batchCost: batchRecord.batchCost, // Keep original batch cost (static)
                  };

                  await apiService.patch(
                    `ItemBatches/${batchRecord.id}`,
                    batchUpdate
                  );
                  console.log(
                    `Updated ItemBatches for ${item.itemcode}: batchCost remains static at ${batchRecord.batchCost}`
                  );
                } else {
                  console.log(
                    `No existing batch found for item: ${item.itemcode}, skipping batch cost update`
                  );
                }
              } catch (error) {
                console.error(
                  `Error updating ItemBatches for item ${item.itemcode}:`,
                  error
                );
                // Don't throw error here - batch cost update is not critical for the main operation
              }
            }
          } catch (error) {
            console.error(
              `Failed to process ItemBatches for item ${item.itemcode}:`,
              error
            );
            // Don't throw error here - batch cost update is not critical for the main operation
          }
        })
      );

      return true;
    } catch (error) {
      console.error("Error during posted ItemBatches editing:", error);
      toast.error("Failed to update some ItemBatches records");
      throw error;
    }
  };

  // Edit Posted Document Functions - END

  const onSubmit = async (e, type) => {
    e?.preventDefault();

    // Debug: Log the values to understand what's happening
    console.log("🔍 onSubmit debug:", {
      docStatus: stockHdrs.docStatus,
      docStatusType: typeof stockHdrs.docStatus,
      isSettingPostedChangePrice: userDetails?.isSettingPostedChangePrice,
      isSettingPostedChangePriceType:
        typeof userDetails?.isSettingPostedChangePrice,
      userDetails: userDetails,
      type: type,
      urlStatus: urlStatus,
      urlStatusType: typeof urlStatus,
    });

    // NEW: Handle posted document editing - Check at the very beginning
    // Decide from the DATABASE status only. urlStatus is derived from the loaded
    // document, not from ?status=, so a stale link cannot route the write path.
    const isPostedDocument =
      stockHdrs.docStatus === "7" ||
      stockHdrs.docStatus === 7;

    if (
      isPostedDocument &&
      userDetails?.isSettingPostedChangePrice === "True"
    ) {
      console.log("✅ Taking EDIT POSTED DOCUMENT path");

      // Set loading state
      if (type === "save") {
        setSaveLoading(true);
      } else if (type === "post") {
        setPostLoading(true);
      }

      try {
        // Validate
        if (!validateForm(stockHdrs, cartData, supplierInfo, type)) {
          setSaveLoading(false);
          setPostLoading(false);
          return;
        }

        const docNo = urlDocNo || stockHdrs.docNo;
        const details = cartData;

        // Calculate new totals based on updated details for posted docs
        const newTotals = calculateTotals(details);

        // Create header data - for posted docs, only allow editing ref, remarks, term, supplier, and delivery date
        const headerData = {
          docNo: stockHdrs.docNo,
          movCode: stockHdrs.movCode, // Keep original
          movType: stockHdrs.movType, // Keep original
          storeNo: stockHdrs.storeNo, // Keep original
          supplyNo: stockHdrs.supplyNo, // ALLOW EDITING - Supplier can be changed
          docRef1: stockHdrs.docRef1, // ALLOW EDITING
          docRef2: stockHdrs.docRef2, // ALLOW EDITING
          docLines: stockHdrs.docLines, // Keep original
          docDate: stockHdrs.docDate, // Keep original
          recExpect: stockHdrs.deliveryDate || moment().format("YYYY-MM-DD"), // ALLOW EDITING - Delivery date can be changed
          postDate: stockHdrs.postDate, // Keep original post date
          docStatus: "7", // Keep as posted
          docTerm: stockHdrs.docTerm, // ALLOW EDITING
          docQty: newTotals.totalQty, // ✅ RECALCULATE - Update with new total quantity
          docAmt: newTotals.totalAmt, // ✅ RECALCULATE - Update with new total amount
          docAttn: supplierInfo.Attn, // ALLOW EDITING - Supplier attention can be changed
          docRemk1: stockHdrs.docRemk1, // ALLOW EDITING
          staffNo: stockHdrs.staffNo, // Keep original
          bname: supplierInfo.Attn, // ALLOW EDITING - Supplier name can be changed
          baddr1: supplierInfo.line1, // ALLOW EDITING - Supplier address can be changed
          baddr2: supplierInfo.line2, // ALLOW EDITING - Supplier address can be changed
          baddr3: supplierInfo.line3, // ALLOW EDITING - Supplier address can be changed
          bpostcode: supplierInfo.pcode, // ALLOW EDITING - Supplier postcode can be changed
          daddr1: supplierInfo.sline1, // ALLOW EDITING - Ship to address can be changed
          daddr2: supplierInfo.sline2, // ALLOW EDITING - Ship to address can be changed
          daddr3: supplierInfo.sline3, // ALLOW EDITING - Ship to address can be changed
          dpostcode: supplierInfo.spcode, // ALLOW EDITING - Ship to postcode can be changed
          createUser: stockHdrs.createUser, // Keep original
          createDate: stockHdrs.createDate, // Keep original
        };

        console.log("x1");
        // Update header
        await editPostedStockHdrs(headerData);

        // Update details
        await editPostedStockDetails(details);

        // Update Stktrns
        await editPostedStktrns(details, docNo);

        // Only update ItemBatches if quantities have changed
        const hasQuantityChanges = details.some((item) => {
          // Check if this item has a docId (existing item) and if quantities differ
          if (item.docId) {
            const originalItem = cartData.find(
              (original) => original.docId === item.docId
            );
            return (
              originalItem &&
              Number(originalItem.docQty) !== Number(item.docQty)
            );
          }
          return false; // New items don't need batch updates
        });

        if (hasQuantityChanges) {
          console.log("🔄 Quantities changed, updating ItemBatches...");
          await editPostedItemBatches(details);
        } else {
          console.log(
            "✅ No quantity changes detected, skipping ItemBatches update"
          );
        }

        toast.success("Posted document updated successfully");
        navigate("/goods-receive-note?tab=all");
        return; // Exit early, don't continue with normal flow
      } catch (error) {
        console.error("Error updating posted document:", error);
        toast.error("Failed to update posted document");
        return;
      } finally {
        setSaveLoading(false);
        setPostLoading(false);
      }
    }

    // EXISTING CODE CONTINUES UNCHANGED FROM HERE...
    console.log("🔄 Taking REGULAR DOCUMENT path");

    // Set loading state based on action type
    if (type === "save") {
      setSaveLoading(true);
    } else if (type === "post") {
      setPostLoading(true);
    }

    try {
      let docNo;
      let controlData;
      let hdr = stockHdrs;
      let details = cartData;

      // Get new docNo for both new creations and direct posts
      if ((type === "save" || type === "post") && !urlDocNo) {
        const result = await getDocNo();
        if (!result) return;
        docNo = result.docNo;
        controlData = result.controlData;

        // Update states with new docNo
        hdr = { ...stockHdrs, docNo }; // Create new hdr with docNo
        details = cartData.map((item, index) => ({
          ...item,
          docNo,

          id: index + 1, // Use sequential index + 1 for new items
        }));
        setStockHdrs(hdr);
        setCartData(details);
        setControlData(controlData);

        // Move validation here after docNo is set
        if (!validateForm(hdr, details, supplierInfo, type)) {
          setSaveLoading(false);
          setPostLoading(false);
          return;
        }
      } else {
        // Use existing docNo for updates and posts
        docNo = urlDocNo || stockHdrs.docNo;

        // Validate for updates and posts
        if (!validateForm(stockHdrs, cartData, supplierInfo, type)) {
          setSaveLoading(false);
          setPostLoading(false);
          return;
        }
      }

      // Create data object using hdr instead of stockHdrs
      let data = {
        docNo: hdr.docNo,
        movCode: "GRN",
        movType: "GRN",
        storeNo: hdr.storeNo,
        supplyNo: hdr.supplyNo,
        docRef1: hdr.docRef1,
        docRef2: hdr.docRef2,
        docLines: urlDocNo ? hdr.docLines : cartData.length,
        docDate: hdr.docDate,
        recExpect: hdr.deliveryDate || moment().format("YYYY-MM-DD"),
        postDate: type === "post" ? new Date().toISOString() : "",
        docStatus: hdr.docStatus, // Keep original status until final update
        docTerm: hdr.docTerm,
        docQty: calculateTotals(details).totalQty,
        docAmt: calculateTotals(details).totalAmt,
        docAttn: supplierInfo.Attn,
        docRemk1: hdr.docRemk1,
        staffNo: userDetails.usercode || userDetails.username,
        bname: supplierInfo.Attn,
        baddr1: supplierInfo.line1,
        baddr2: supplierInfo.line2,
        baddr3: supplierInfo.line3,
        bpostcode: supplierInfo.pcode,
        daddr1: supplierInfo.sline1,
        daddr2: supplierInfo.sline2,
        daddr3: supplierInfo.sline3,
        dpostcode: supplierInfo.spcode,
        // Only the user who creates the row is stored. Updating an existing
        // document must not replace a blank creator with whoever has it open.
        createUser: urlDocNo
          ? hdr.createUser
          : (userDetails?.username || userDetails?.usercode || ""),
        createDate: urlDocNo
          ? hdr.createDate
          : new Date().toISOString(),
      };

      // ── Claim the running number BEFORE the document is created ───────────
      // Only a NEW document needs a number; a document that already exists owns
      // its own, so the counter is never touched on those paths.
      if (!urlDocNo && (type === "save" || type === "post")) {
        const claimedDocNo = await addNewControlNumber(controlData, docNo);

        // Another user may have taken the number the form was showing.
        if (claimedDocNo && claimedDocNo !== docNo) {
          console.warn(
            `[controlNo] GRN number changed from ${docNo} to ${claimedDocNo}`
          );
          docNo = claimedDocNo;
          hdr = { ...hdr, docNo };
          data.docNo = docNo;
          details = details.map((item) => ({ ...item, docNo }));
          setCartData(details);
          setStockHdrs(hdr);
        }
      }

      // Handle header operations based on type and urlDocNo
      if (type === "save" && !urlDocNo) {
        await postStockHdr(data, "create");
      } else if (type === "save" && urlDocNo) {
        await postStockHdr(data, "update");
      } else if (type === "post") {
        // For direct post without saving, create header first if needed

        console.log("x2");

        if (!urlDocNo) {
          await postStockHdr(data, "create");
        } else {
          await postStockHdr(data, "updateStatus");
        }
      }

      // A no-batch row that already has a date keeps that date on the document too.
      if (
        getConfigValue("BATCH_NO") !== "Yes" &&
        getConfigValue("EXPIRY_DATE") === "Yes"
      ) {
        details = await Promise.all(
          details.map(async (item) => {
            const stored = await storedNoBatchExpiry(
              item.itemcode,
              userDetails?.siteCode,
              item.docUom
            ).catch(() => "");
            if (!stored) return item;
            return { ...item, docExpdate: stored, expiryFromStock: true };
          })
        );
      }

      // Auto-calculate expiry dates for items that don't have them before posting
      if (type === "post" && getConfigValue('BATCH_NO') === "Yes") {
        details = details.map(item => ({
          ...item,
          docExpdate: item.docExpdate || calculateDefaultExpiryDate()
        }));
      }

      // Handle details operations
      await postStockDetails(details);

      // Rest of the posting logic remains the same
      if (type === "post") {
        // 5) Initial Inventory Log ("Post Started on ...")
        const inventoryLog = {
          trnDocNo: docNo,
          loginUser: userDetails.username,
          siteCode: userDetails.siteCode,
          logMsg: `Post Started on ${new Date().toISOString()}`,
          createdDate: new Date().toISOString().split("T")[0],
        };
        await writeInventoryLog(inventoryLog);

        let batchId;
        console.log(details, "details");

        // Group cart items by itemcode+uom to combine multiple batches
        const groupedDetails = groupCartItemsByItem(details);
        console.log("Grouped details:", groupedDetails);

        // Create STKTRN records - one per unique item (not per batch)
        // Batch details are tracked in Stktrnbatches table
        const stktrns = groupedDetails.map((item) =>
          createTransactionObject(item, docNo, userDetails.siteCode)
        );
        console.log(stktrns, "stktrns");

        // 6) Loop through each line to fetch ItemOnQties and update trnBal* fields in Details
        // Group by itemcode+uom to fetch balance only once per unique item
        const uniqueItems = new Map();
        stktrns.forEach((d) => {
          const key = `${d.itemcode}-${d.itemUom}`;
          if (!uniqueItems.has(key)) {
            uniqueItems.set(key, d);
          }
        });

        const itemRequests = Array.from(uniqueItems.values()).map((d) => {
          const filter = {
            where: {
              and: [
                { itemcode: d.itemcode },
                { uom: d.itemUom },
                { sitecode: userDetails.siteCode },
              ],
            },
          };

          const url = `Itemonqties?filter=${encodeURIComponent(
            JSON.stringify(filter)
          )}`;
          return apiService
            .get(url)
            .then((resp) => ({ resp, d }))
            .catch((error) => ({ error, d }));
        });

        const results = await Promise.all(itemRequests);

        // Build a map of current balances by itemcode+uom
        const balanceMap = new Map();
        for (const { resp, d, error } of results) {
          const key = `${d.itemcode}-${d.itemUom}`;
          
          if (error) {
            const errorLog = {
              trnDocNo: docNo,
              loginUser: userDetails.username,
              siteCode: userDetails.siteCode,
              logMsg: `Itemonqties API failed for ${d.itemcode}: ${error.message}`,
              createdDate: new Date().toISOString().split("T")[0],
            };
            await writeInventoryLog(errorLog);
            balanceMap.set(key, { qty: 0, cost: 0 });
            continue;
          }

          if (resp.length) {
            const on = resp[0];
            balanceMap.set(key, {
              qty: Number(on.trnBalqty || 0),
              cost: Number(on.trnBalcst || 0),
              batchCost: Number(on.batchCost || 0)
            });
          } else {
            const errorLog = {
              trnDocNo: docNo,
              loginUser: userDetails.username,
              siteCode: userDetails.siteCode,
              logMsg: `No data found in Itemonqties for ${d.itemcode}`,
              createdDate: new Date().toISOString().split("T")[0],
            };
            await writeInventoryLog(errorLog);
            balanceMap.set(key, { qty: 0, cost: 0 });
          }
        }

        // Update each STKTRN record with running balance
        // Simple calculation: current balance + transaction quantity
        for (let i = 0; i < stktrns.length; i++) {
          const d = stktrns[i];
          const key = `${d.itemcode}-${d.itemUom}`;
          const balance = balanceMap.get(key) || { qty: 0, cost: 0, batchCost: 0 };
          
          d.trnBalqty = (Number(d.trnQty) + Number(balance.qty)).toString();
          d.trnBalcst = (Number(d.trnAmt) + Number(balance.cost)).toString();
          d.itemBatchCost = String(
            roundMoney(d.itemBatchCost || balance.batchCost || 0)
          );
          
          console.log(`✅ Balance calculated for ${d.itemcode}: Qty ${d.trnQty} + Current ${balance.qty} = Running Balance: ${d.trnBalqty}`);
        }
        // 7) Check existing stktrns
        const chkFilter = {
          where: {
            and: [{ trnDocno: docNo }, { storeNo: userDetails.siteCode }],
          },
        };
        const stkResp = await apiService.get(
          `Stktrns?filter=${encodeURIComponent(JSON.stringify(chkFilter))}`
        );

        if (stkResp.length === 0) {
          // 8) Create and insert new Stktrns

          // const data=

          let stktrnsResponse;
          try {
            stktrnsResponse = await apiService.post("Stktrns", stktrns);
          } catch (err) {
            await logStktrnPost({
              trnDocNo: docNo,
              loginUser: userDetails.username,
              siteCode: userDetails.siteCode,
              sent: stktrns,
              error: err,
            });
            throw err;
          }
          
          // Update stktrns records with response IDs
          if (stktrnsResponse && Array.isArray(stktrnsResponse)) {
            stktrns.forEach((record, index) => {
              if (stktrnsResponse[index] && stktrnsResponse[index].id) {
                record.id = stktrnsResponse[index].id;
              }
            });
          }

          // Create Stktrnbatches records for each batch (AFTER Stktrns are posted)
          // Pass grouped details - createStktrnbatchesRecords handles batch extraction
          await createStktrnbatchesRecords(stktrns, groupedDetails, "grn");

          // 9) Per-item log and (optional) BatchSNO GET
          await logStktrnPost({
            trnDocNo: docNo,
            loginUser: userDetails.username,
            siteCode: userDetails.siteCode,
            sent: stktrns,
            response: stktrnsResponse,
          });

          // 10) Update ItemBatches quantity - Handle multiple batches separately
          await updateItemBatchesForMultipleBatches(stktrns, groupedDetails, docNo);
        } else {
          // Existing stktrns → log
          const existsLog = {
            trnDocNo: docNo,
            loginUser: userDetails.username,
            siteCode: userDetails.siteCode,
            logMsg: "stktrn already exists",
            createdDate: new Date().toISOString().split("T")[0],
          };
          await writeInventoryLog(existsLog);
        }

        // 11) Final header status update to 7 - Only after all operations are complete
        await apiService.post(`StkMovdocHdrs/update?[where][docNo]=${docNo}`, {
          docStatus: "7",
        });
      }

      toast.success(
        type === "post"
          ? "Posted successfully"
          : urlDocNo
          ? "Updated successfully"
          : "Created successfully"
      );
      navigate("/goods-receive-note?tab=all");
    } catch (err) {
      console.error("onSubmit error:", err);
      toast.error(
        type === "post"
          ? "Failed to post"
          : urlDocNo
          ? "Failed to update"
          : "Failed to create"
      );
    } finally {
      // Reset loading states
      setSaveLoading(false);
      setPostLoading(false);
    }
  };

  const handlePageChange = (newPage) => {
    // console.log(newPage, "newPage");
    // const newLimit = itemFilter.limit;
    // const newSkip = (newPage - 1) * newLimit;
    // setItemFilter({
    //   ...itemFilter,
    //   skip: newSkip,
    // });

    setPagination((prev) => ({
      ...prev,
      page: newPage,
    }));
  };

  const navigateTo = (path) => {
    navigate(path);
  };

  // 1. Add state at the top of the component
  const [selectedRows, setSelectedRows] = useState([]);
  const [isBatchEdit, setIsBatchEdit] = useState(false);

  // 2. Add handleBatchEditClick and handleBatchEditSubmit
  const handleBatchEditClick = () => {
    setIsBatchEdit(true);
    setEditData({ docBatchNo: "", docExpdate: calculateDefaultExpiryDate(), itemRemark: "" });
    setShowEditDialog(true);
  };

  // Place this in the main AddGrn component, after other handler functions and before return
  const handleBatchEditSubmit = (fields) => {
    setCartData((prev) =>
      prev.map((item, idx) => {
        if (!selectedRows.includes(idx)) return item;

        // Prepare ordMemo fields for batch persistence
        let ordMemoFields = {
          ordMemo1: "",
          ordMemo2: "",
          ordMemo3: "0",
          ordMemo4: "",
        };

        if (getConfigValue('BATCH_NO') === "Yes" && fields.docBatchNo) {
          ordMemoFields.ordMemo1 = "specific";
          ordMemoFields.ordMemo2 = `${fields.docBatchNo}:${item.docQty}`;
          ordMemoFields.ordMemo3 = "0";
          ordMemoFields.ordMemo4 =
            formatOrdMemo4Pair(fields.docExpdate, item.docQty) || "";
        }

        const next = {
          ...item,
          ...fields,
          ...ordMemoFields,
        };
        if (getConfigValue("BATCH_NO") !== "Yes" && item.expiryFromStock) {
          next.docExpdate = item.docExpdate;
          next.expiryFromStock = true;
        }
        return next;
      })
    );
    setShowEditDialog(false);
    setIsBatchEdit(false);
    setSelectedRows([]);
    toast.success("Batch update successful!");
  };

  return (
    <>
      <Toaster richColors />
      {pageLoading ? (
        <div className="flex flex-col items-center justify-center h-screen">
          <Loader2 className="w-8 h-8 text-gray-500 animate-spin" />
          <span className="text-gray-600 ml-4 text-sm">Loading...</span>
        </div>
      ) : (
        <div className="container mx-auto p-6 space-y-6">
          {/* Header Section */}
          <div className="flex flex-row-reverse justify-between items-center gap-4 mb-6">
            <h1 className="text-2xl font-semibold text-gray-800">
              {urlStatus == 7
                ? "View Goods Receive Note"
                : urlStatus == 0
                ? "Update Goods Receive Note"
                : "Add Goods Receive Note"}
            </h1>
            <div className="flex gap-4">
              <Button
                variant="outline"
                className="cursor-pointer hover:bg-gray-50 transition-colors duration-150 px-6"
                onClick={() => navigateTo("/goods-receive-note?tab=all")}
                disabled={saveLoading || postLoading}
              >
                Cancel
              </Button>
              <ReverseDocumentButton
                header={stockHdrs}
                listPath="/goods-receive-note?tab=all"
              />
              <Button
                disabled={stockHdrs.docStatus === 7 || isVoidDocStatus(stockHdrs.docStatus) || saveLoading}
                onClick={(e) => {
                  onSubmit(e, "save");
                }}
                className="cursor-pointer hover:bg-blue-600 transition-colors duration-150"
              >
                {saveLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save"
                )}
              </Button>
              <Button
                variant="secondary"
                onClick={(e) => {
                  onSubmit(e, "post");
                }}
                className="cursor-pointer hover:bg-gray-200 transition-colors duration-150"
                disabled={
                  isVoidDocStatus(stockHdrs.docStatus) ||
                  (stockHdrs.docStatus === 7 &&
                    userDetails?.isSettingPostedChangePrice !== "True") ||
                  postLoading
                }
              >
                {postLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Posting...
                  </>
                ) : (
                  "Post"
                )}
              </Button>
            </div>
          </div>

          {/* Header Card */}
          <Card>
            <CardContent className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* First Column */}
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>
                      Doc No
                    </Label>
                    <Input
                      value={stockHdrs.docNo}
                      disabled
                      className="bg-gray-50"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>
                      Doc Date
                    </Label>
                    <Input
                      type="date"
                      value={stockHdrs.docDate}
                      disabled
                      className="bg-gray-50"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>GR Ref 1</Label>
                    <Input
                      placeholder="Enter GR Ref 1"
                      disabled={
                        urlStatus == 7 &&
                        userDetails?.isSettingPostedChangePrice !== "True"
                      }
                      value={stockHdrs.docRef1}
                      onChange={(e) =>
                        setStockHdrs((prev) => ({
                          ...prev,
                          docRef1: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>

                {/* Second Column */}
                <div className="space-y-4">
                  <div className="space-y-2 w-full">
                    <Label>
                      Supply No<span className="text-red-500">*</span>
                    </Label>
                    <div className="flex gap-2 items-center">
                      <div className="flex-1 min-w-0">
                        <Select
                          disabled={
                            urlStatus == 7 &&
                            userDetails?.isSettingPostedChangePrice !== "True"
                          }
                          value={stockHdrs.supplyNo}
                          onValueChange={(value) =>
                            setStockHdrs((prev) => ({ ...prev, supplyNo: value }))
                          }
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Select supplier" />
                          </SelectTrigger>
                          <SelectContent>
                            {supplyOptions.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-9 w-9 shrink-0"
                        title="Create supplier"
                        disabled={
                          urlStatus == 7 &&
                          userDetails?.isSettingPostedChangePrice !== "True"
                        }
                        onClick={() => setAddSupplierOpen(true)}
                      >
                        <Plus className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>
                      Delivery Date
                    </Label>
                    <Input
                      disabled={
                        urlStatus == 7 &&
                        userDetails?.isSettingPostedChangePrice !== "True"
                      }
                      type="date"
                      // value={stockHdrs.postDate}
                      value={stockHdrs.deliveryDate}
                      onChange={(e) => handleDateChange(e, "deliveryDate")}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>GR Ref 2</Label>
                    <Input
                      disabled={
                        urlStatus == 7 &&
                        userDetails?.isSettingPostedChangePrice !== "True"
                      }
                      placeholder="Enter GR Ref 2"
                      value={stockHdrs.docRef2}
                      onChange={(e) =>
                        setStockHdrs((prev) => ({
                          ...prev,
                          docRef2: e.target.value,
                        }))
                      }
                    />
                  </div>
                </div>

                {/* Third Column */}
                <div className="space-y-4">
                  <div className="space-y-2 w-full">
                    <Label>
                      Status
                    </Label>
                    <Select value={stockHdrs.docStatus} disabled>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select status" />
                      </SelectTrigger>
                      <SelectContent>
                        {statusOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>
                      Term
                    </Label>
                    <Input
                      type="text"
                      maxLength={5}
                      disabled={
                        urlStatus == 7 &&
                        userDetails?.isSettingPostedChangePrice !== "True"
                      }
                      placeholder="Enter term"
                      value={stockHdrs.docTerm}
                      onChange={(e) =>
                        setStockHdrs((prev) => ({
                          ...prev,
                          docTerm: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>
                      Store Code
                    </Label>
                    <Input
                      value={userDetails.siteName}
                      disabled
                      className="bg-gray-50"
                    />
                  </div>
                </div>
              </div>

              {/* Additional Row for Created By and Remarks */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                <div className="space-y-2">
                  <Label>
                    Created By
                  </Label>
                  <Input
                    value={stockHdrs.createUser || stockHdrs.staffNo || ""}
                    disabled
                    className="bg-gray-50"
                  />
                </div>
                <div className="space-y-2">
                  <Label>Remarks</Label>
                  <Input
                    placeholder="Enter remarks"
                    disabled={
                      urlStatus == 7 &&
                      userDetails?.isSettingPostedChangePrice !== "True"
                    }
                    value={stockHdrs.docRemk1}
                    onChange={(e) =>
                      setStockHdrs((prev) => ({
                        ...prev,
                        docRemk1: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Tabs Section */}
          <Tabs
            defaultValue={activeTab}
            className="w-full"
            onValueChange={setActiveTab}
          >
            <TabsList className="grid w-full grid-cols-2 lg:w-[400px]">
              <TabsTrigger value="detail">Details</TabsTrigger>
              <TabsTrigger value="supplier">Supplier Info</TabsTrigger>
            </TabsList>

            <TabsContent value="detail" className="space-y-4">
              {urlStatus != 7 && (
                <Card className={"p-0 gap-0"}>
                  <CardTitle className={"ml-4 pt-4 text-xl"}>
                    Select Items{" "}
                  </CardTitle>
                  <SelectItemsSiteHint
                    siteName={resolveSiteName(
                      userDetails?.siteCode,
                      [],
                      userDetails?.siteName
                    )}
                  />
                  <CardContent className="p-4 ">
                    {/* Search and Filter Section */}
                    <div className="flex items-center gap-4 mb-6">
                      <div className="flex-1 max-w-[430px]">
                        <Input
                          placeholder="Search items..."
                          onChange={handleSearch}
                        />
                      </div>

                      <div className="flex-1 mt-2">
                        <MultiSelect
                          options={brandOption}
                          selected={filters.brand}
                          onChange={handleBrandChange}
                          placeholder="Filter by brand..."
                        />
                      </div>

                      <div className="flex-1 mt-2">
                        <MultiSelect
                          options={rangeOptions}
                          selected={filters.range}
                          onChange={handleRangeChange}
                          placeholder="Filter by range..."
                        />
                      </div>

                      <Button
                        variant="secondary"
                        onClick={handleApplyFilters}
                        className="whitespace-nowrap"
                      >
                        Apply Filters
                      </Button>

                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id="retail"
                          className="w-5 h-5"
                          checked={filters.department.includes(
                            "RETAIL PRODUCT"
                          )}
                          onCheckedChange={() =>
                            handleDepartmentChange("RETAIL PRODUCT")
                          }
                        />
                        <label htmlFor="retail" className="text-sm">
                          Retail Product
                        </label>
                      </div>

                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id="salon"
                          className="w-5 h-5"
                          checked={filters.department.includes("SALON PRODUCT")}
                          onCheckedChange={() =>
                            handleDepartmentChange("SALON PRODUCT")
                          }
                        />
                        <label htmlFor="salon" className="text-sm">
                          Salon Product
                        </label>
                      </div>
                    </div>

                    {/* Items Table */}
                    <ItemTable
                      data={stockList}
                      loading={loading}
                      onQtyChange={(e, index) => handleCalc(e, index, "Qty")}
                      onPriceChange={(e, index) =>
                        handleCalc(e, index, "Price")
                      }
                      onExpiryDateChange={(e, index) =>
                        handleCalc(e, index, "expiryDate")
                      }
                      onAddToCart={(index, item) => addToCart(index, item)}
                      currentPage={pagination.page}
                      itemsPerPage={6}
                      totalPages={Math.ceil(
                        filteredItemTotal / pagination.limit
                      )}
                      onPageChange={handlePageChange}
                      showBatchColumns={getConfigValue('BATCH_NO') === "Yes"}
                      // Add sorting functionality
                      enableSorting={true}
                      onSort={handleSort}
                      sortConfig={sortConfig}
                    />
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="supplier" className="space-y-6">
              <Card>
                <CardContent className="p-6">
                  {/* Attention To */}
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>Attn To</Label>
                      <Input
                        value={supplierInfo.Attn}
                        onChange={(e) => handleSupplierChange(e, "Attn")}
                        placeholder="Enter attention to"
                      />
                    </div>
                  </div>

                  {/* Address and Ship To Address */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
                    <div className="space-y-4">
                      <Label>Address</Label>
                      <div className="space-y-2">
                        <Input
                          value={supplierInfo.line1}
                          onChange={(e) => handleSupplierChange(e, "line1")}
                          placeholder="Address Line 1"
                        />
                        <Input
                          value={supplierInfo.line2}
                          onChange={(e) => handleSupplierChange(e, "line2")}
                          placeholder="Address Line 2"
                        />
                        <Input
                          value={supplierInfo.line3}
                          onChange={(e) => handleSupplierChange(e, "line3")}
                          placeholder="Address Line 3"
                        />
                        <Input
                          value={supplierInfo.pcode}
                          onChange={(e) => handleSupplierChange(e, "pcode")}
                          placeholder="Post Code"
                        />
                      </div>
                    </div>

                    <div className="space-y-4">
                      <Label>Ship To Address</Label>
                      <div className="space-y-2">
                        <Input
                          value={supplierInfo.sline1}
                          onChange={(e) => handleSupplierChange(e, "sline1")}
                          placeholder="Ship To Address Line 1"
                        />
                        <Input
                          value={supplierInfo.sline2}
                          onChange={(e) => handleSupplierChange(e, "sline2")}
                          placeholder="Ship To Address Line 2"
                        />
                        <Input
                          value={supplierInfo.sline3}
                          onChange={(e) => handleSupplierChange(e, "sline3")}
                          placeholder="Ship To Address Line 3"
                        />
                        <Input
                          value={supplierInfo.spcode}
                          onChange={(e) => handleSupplierChange(e, "spcode")}
                          placeholder="Ship To Post Code"
                        />
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>

          {/* Move the Add Item Details button to the top right above the table */}
          {cartData.length > 0 && (
            <div className="space-y-4">
              {/* Batch Number Status */}
              {getConfigValue('BATCH_NO') === "Yes" && (
                (() => {
                  const itemsWithoutBatch = cartData.filter(item => !item.docBatchNo);
                  return itemsWithoutBatch.length > 0 ? (
                    <div className="bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="text-amber-600">⚠</span>
                        <span className="text-amber-800">
                          {itemsWithoutBatch.length} item(s) need batch numbers. Click edit icon to add.
                        </span>
                      </div>
                    </div>
                  ) : null;
                })()
              )}
              
              <div className="flex justify-end">
                {selectedRows.length > 0 &&
                  (urlStatus != 7 ||
                    (urlStatus == 7 &&
                      userDetails?.isSettingPostedChangePrice === "True")) && (
                    <Button
                      onClick={handleBatchEditClick}
                      className="cursor-pointer hover:bg-blue-600 transition-colors duration-150"
                    >
                      Update Selected
                    </Button>
                  )}
              </div>
            </div>
          )}
          {cartData.length > 0 && (
            <div className="rounded-md border border-slate-200 bg-slate-50/50 shadow-sm hover:shadow-md transition-shadow duration-200 mb-15">
              <CardTitle className="text-xl px-2 py-3">
                Selected Items
              </CardTitle>
              <Table>
                <TableHeader className="bg-slate-100">
                  <TableRow className="border-b border-slate-200">
                    {urlStatus != 7 ||
                    (urlStatus == 7 &&
                      userDetails?.isSettingPostedChangePrice === "True") ? (
                      <TableHead>
                        <input
                          type="checkbox"
                          className="w-5 h-5"
                          checked={
                            selectedRows.length === cartData.length &&
                            cartData.length > 0
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedRows(cartData.map((_, idx) => idx));
                            } else {
                              setSelectedRows([]);
                            }
                          }}
                        />
                      </TableHead>
                    ) : null}
                    <TableHead className="font-semibold text-slate-700">
                      NO
                    </TableHead>
                    <TableHead className="font-semibold text-slate-700">
                      Item Code
                    </TableHead>
                    <TableHead>Item Description</TableHead>
                    <TableHead>Link Code</TableHead>
                    <TableHead>UOM</TableHead>
                    <TableHead>Quantity</TableHead>
                    {userDetails?.isSettingViewPrice === "True" && (
                      <TableHead>Price</TableHead>
                    )}
                    {userDetails?.isSettingViewPrice === "True" && (
                      <TableHead className="font-semibold text-slate-700">
                        Amount
                      </TableHead>
                    )}
                    {getConfigValue("EXPIRY_DATE") === "Yes" && (
                      <TableHead>Expiry Date</TableHead>
                    )}
                    {getConfigValue('BATCH_NO') === "Yes" && (
                      <TableHead>Batch No</TableHead>
                    )}
                    <TableHead>Remarks</TableHead>
                    {urlStatus != 7 ||
                    (urlStatus == 7 &&
                      userDetails?.isSettingPostedChangePrice === "True") ? (
                      <TableHead>Action</TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableSpinner colSpan={10} />
                  ) : cartData.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={10} className="text-center py-10">
                        <div className="flex flex-col items-center gap-2 text-gray-500">
                          <FileText size={40} />
                          <p>No items added</p>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    <>
                      {cartData.map((item, index) => (
                        <TableRow
                          key={index}
                          className="hover:bg-slate-100/50 transition-colors duration-150 border-b border-slate-200"
                        >
                          {urlStatus != 7 ||
                          (urlStatus == 7 &&
                            userDetails?.isSettingPostedChangePrice ===
                              "True") ? (
                            <TableCell>
                              <input
                                type="checkbox"
                                className="w-5 h-5"
                                checked={selectedRows.includes(index)}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedRows([...selectedRows, index]);
                                  } else {
                                    setSelectedRows(
                                      selectedRows.filter((i) => i !== index)
                                    );
                                  }
                                }}
                              />
                            </TableCell>
                          ) : null}
                          <TableCell className="font-medium">
                            {index + 1}
                          </TableCell>
                          <TableCell>{item.itemcode}</TableCell>
                          <TableCell>{item.itemdesc}</TableCell>
                          <TableCell>{lookupLinkCode(linkCodeLookup, item) || "-"}</TableCell>
                          <TableCell>{item.docUom}</TableCell>
                          <TableCell className="font-medium">
                            {item.docQty}
                          </TableCell>
                          {userDetails?.isSettingViewPrice === "True" && (
                            <TableCell>
                              {isNaN(item.docPrice) ? "0.00" : roundMoney(item.docPrice).toFixed(2)}
                            </TableCell>
                          )}
                          {userDetails?.isSettingViewPrice === "True" && (
                            <TableCell className="font-semibold text-slate-700">
                              {isNaN(item.docAmt) ? "0.00" : roundMoney(item.docAmt).toFixed(2)}
                            </TableCell>
                          )}
                          {getConfigValue("EXPIRY_DATE") === "Yes" && (
                            <TableCell>
                              {format_Date(item.docExpdate)}
                            </TableCell>
                          )}
                          {getConfigValue('BATCH_NO') === "Yes" && (
                            <TableCell>{item?.docBatchNo ?? "-"}</TableCell>
                          )}
                          <TableCell>{item.itemRemark ?? "-"}</TableCell>

                          {urlStatus != 7 ||
                          (urlStatus == 7 &&
                            userDetails?.isSettingPostedChangePrice ===
                              "True") ? (
                            <TableCell>
                              <div className="flex gap-2">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => editPopup(item, index)}
                                  className={`cursor-pointer transition-colors duration-150 ${
                                    getConfigValue('BATCH_NO') === "Yes" && !item.docBatchNo
                                      ? "animate-pulse bg-amber-100 hover:bg-amber-200 text-amber-700 border border-amber-300"
                                      : "hover:bg-slate-200 hover:text-blue-600"
                                  }`}
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                {urlStatus != 7 && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => onDeleteCart(item, index)}
                                    className="cursor-pointer hover:bg-red-50 hover:text-red-600 transition-colors duration-150"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          ) : null}
                        </TableRow>
                      ))}
                      {/* Totals Row */}
                      <TableRow className="bg-slate-100 font-medium">
                        <TableCell
                          colSpan={6}
                          className="text-right text-slate-700"
                        >
                          Totals:
                        </TableCell>
                        <TableCell className="text-slate-700">
                          {calculateTotals(cartData).totalQty}
                        </TableCell>
                        {userDetails?.isSettingViewPrice === "True" && (
                          <TableCell />
                        )}
                        {userDetails?.isSettingViewPrice === "True" && (
                          <TableCell className="font-semibold text-slate-700">
                            {calculateTotals(cartData).totalAmt.toFixed(2)}
                          </TableCell>
                        )}
                        {getConfigValue("EXPIRY_DATE") === "Yes" &&
                          getConfigValue("BATCH_NO") !== "Yes" && <TableCell />}
                        {getConfigValue('BATCH_NO') === "Yes" ? (
                          <TableCell
                            colSpan={
                              2 +
                              (userDetails?.isSettingViewPrice === "True"
                                ? 1
                                : 0)
                            }
                          />
                        ) : (
                          <TableCell
                            colSpan={
                              2 +
                              (userDetails?.isSettingViewPrice === "True"
                                ? 1
                                : 0)
                            }
                          />
                        )}
                      </TableRow>
                    </>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}
      <AddSupplierModal
        open={addSupplierOpen}
        onOpenChange={setAddSupplierOpen}
        onSuccess={handleSupplierCreated}
      />
      <EditDialog
        showEditDialog={showEditDialog}
        setShowEditDialog={setShowEditDialog}
        editData={editData}
        onEditCart={handleEditCart}
        onSubmit={isBatchEdit ? handleBatchEditSubmit : handleEditSubmit}
        isBatchEdit={isBatchEdit}
        urlStatus={urlStatus}
        userDetails={userDetails}
      />
      <AlertDialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Duplicate Item</AlertDialogTitle>
            <AlertDialogDescription>
              This item already exists in the cart. Would you like to add it
              again?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowConfirmDialog(false)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingCartItem) {
                  addItemToCart(
                    pendingCartItem.newCartItem,
                    pendingCartItem.index
                  );
                  setPendingCartItem(null);
                }
                setShowConfirmDialog(false);
              }}
            >
              Add Again
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={showValidationDialog}
        onOpenChange={setShowValidationDialog}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Validation Errors</AlertDialogTitle>
            <AlertDialogDescription>
              <ul className="list-disc pl-5">
                {validationErrors.map((error, index) => (
                  <li key={index}>{error}</li>
                ))}
              </ul>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setShowValidationDialog(false)} className="cursor-pointer">
              Close
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export default AddGrn;
