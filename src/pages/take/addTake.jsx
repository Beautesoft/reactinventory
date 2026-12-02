import React, { useState, useEffect, use, memo, useCallback, useMemo, useRef } from "react";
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
  Package,
  Info,
  Printer,
  Download,
  Upload,
} from "lucide-react";
import { toast, Toaster } from "sonner";
import moment from "moment";
import apiService from "@/services/apiService";
import { batchExchangeMessage, logStktrnPost, writeInventoryLog } from "@/services/inventoryLog";
import { applyNoBatchQtyChange } from "@/services/noBatchStock";
import { claimControlNumber } from "@/utils/controlNo";
import ReverseDocumentButton from "@/components/ReverseDocumentButton";
import apiService1 from "@/services/apiService1";
import {
  buildCountObject,
  buildCountQuery,
  buildFilterObject,
  buildFilterQuery,
  format_Date,
  queryParamsGenerate,
  getConfigValue,
  isVoidDocStatus,
  resolveSiteName,
  formatOrdMemo4Pair,
} from "@/utils/utils";
import { pickItemBatch, storedExpiryDay } from "@/utils/itemBatchMatch";
import {
  enrichStockItemsWithDecimalFlag,
  validateQtyForItemOrToast,
  isValidQtyForItem,
  qtyValidationMessageForItem,
  coerceStockListFieldValue,
  parseQtyNumber,
  roundMoney,
  roundStockLineMoney,
  isEmptyOrInvalidQty,
  getStockLineKey,
  findStockLineIndex,
  matchesCartStockLine,
} from "@/utils/uomDecimalQty";
import QtyInput from "@/components/QtyInput";
import { useParams } from "react-router-dom";
import { useSearchParams } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import Pagination from "@/components/pagination";
import ItemTable from "@/components/itemTable";
import SelectItemsSiteHint from "@/components/SelectItemsSiteHint";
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
import { printStockTakeList } from "./printStockTakeList";
import {
  collectStockTakeItemCodes,
  downloadStockTakeTemplate,
  matchStockTakeImport,
} from "./stockTakeExcel";
import * as XLSX from "xlsx";
import {
  STOCK_TAKE_RESUME_KEY,
  isBlankCountedQty,
  isPendingSavedLine,
  displayCountedQty,
  buildPendingDetailFields,
  sheetRowFromDocumentLine,
} from "./stockTakeDraft";
import {
  buildConfirmedStockTakeBatches,
  reconcileStockTakePost,
  stockTakeCountedMemo,
  stockTakeQty,
  stockTakeQtyIsZero,
  stockTakeSystemQty,
} from "./stockTakeBatchCount";

const calculateTotals = (cartData) => {
  return cartData.reduce(
    (acc, item) => ({
      totalQty: acc.totalQty + Number(item.docQty),
      totalAmt: roundMoney(acc.totalAmt + Number(item.docAmt)),
      systemQty: acc.systemQty + Number(item.docTtlqty || 0),
      variance: acc.variance + ((Number(item.docQty) || 0) - (Number(item.docTtlqty) || 0)),
    }),
    { totalQty: 0, totalAmt: 0, systemQty: 0, variance: 0 }
  );
};

const getBatchDetailsForDisplay = (item) => {
  if (!item) return [];

  if (item.batchBreakdown && item.batchBreakdown.length > 0) {
    return item.batchBreakdown.map((batch) => ({
      batchNo: batch.batchNo || "",
      expDate: batch.expDate || null,
      qty: Number(batch.countedQty ?? batch.quantity ?? 0),
    }));
  }

  if (item.ordMemo1 === "specific" && item.ordMemo2) {
    const batchParts = item.ordMemo2.split(",").filter(Boolean);
    const expDateParts = item.ordMemo4 ? item.ordMemo4.split(",") : [];

    const batchDetails = batchParts.map((batch, index) => {
      const [batchNo, qty] = batch.split(":");
      let expDate = null;

      if (expDateParts[index]) {
        const parts = expDateParts[index].split(":");
        if (parts.length > 1) {
          const expDateStr = parts.slice(0, -1).join(":");
          if (expDateStr && expDateStr !== "null" && expDateStr !== "undefined") {
            expDate = expDateStr;
          }
        }
      }

      return {
        batchNo: batchNo || "",
        expDate,
        qty: Number(qty) || 0,
      };
    });

    const noBatchQty = Number(item.ordMemo3 || 0);
    if (noBatchQty) {
      batchDetails.push({
        batchNo: "",
        expDate: null,
        qty: noBatchQty,
      });
    }

    return batchDetails;
  }

  if (item.docBatchNo) {
    return [{
      batchNo: item.docBatchNo || "",
      expDate: item.docExpdate || null,
      qty: Number(item.docQty) || 0,
    }];
  }

  return [];
};

// Calculate display variance: if onHandQty is negative, treat as 0 (ignore negative)
// If onHandQty is negative: variance = countedQty (display what user entered)
// If onHandQty is positive or zero: variance = countedQty - onHandQty
const calculateDisplayVariance = (countedQty, onHandQty) => {
  const counted = parseFloat(countedQty) || 0;
  const onHand = parseFloat(onHandQty) || 0;
  // If onHand is negative, ignore it and show countedQty as difference
  // If onHand is positive or zero, show countedQty - onHandQty
  return onHand < 0 ? counted : counted - onHand;
};

// Step 1 shows one row per link code (retail AVDR-0047 and salon R-AVD000036).
// Selection and the table key must include that code. Saved lines and posting
// still match item + UOM only, so those paths keep getStockLineKey.
function getStockTakeListKey(item) {
  const linkCode = String(item?.linkCode || item?.LinkCode || "").trim();
  return `${getStockLineKey(item)}|${linkCode}`;
}

function oneRowPerStockLine(rows) {
  const seen = new Set();
  const unique = [];
  for (const item of rows) {
    const lineKey = getStockLineKey(item);
    if (seen.has(lineKey)) continue;
    seen.add(lineKey);
    unique.push(item);
  }
  return unique;
}

function withoutStockLineSelection(selected, item) {
  const lineKey = getStockLineKey(item);
  const next = new Set(selected);
  for (const key of selected) {
    if (key === lineKey || key.startsWith(`${lineKey}|`)) next.delete(key);
  }
  return next;
}

const getStockTakeBatchKey = (batch) =>
  `${batch.batchNo || ""}_${batch.expDate || ""}`;

/** Map each batch's available qty into counted qty (user may edit before confirm). */
const buildStockTakeAutoFillState = (batchBreakdown, fallbackNoBatchQty) => {
  const batchQuantities = {};
  (batchBreakdown || [])
    .filter((b) => b.batchNo !== "")
    .forEach((b) => {
      batchQuantities[getStockTakeBatchKey(b)] = Number(b.availableQty) || 0;
    });

  const noBatchEntry = (batchBreakdown || []).find((b) => b.batchNo === "");
  const noBatchFromBreakdown =
    noBatchEntry != null ? Number(noBatchEntry.availableQty) || 0 : null;
  const noBatchQuantity =
    noBatchFromBreakdown != null
      ? noBatchFromBreakdown
      : Number(fallbackNoBatchQty) || 0;

  return {
    batchQuantities,
    noBatchQuantity,
    includeNoBatch:
      noBatchEntry !== undefined || fallbackNoBatchQty !== undefined,
  };
};

/** Keep what the user typed. Confirm checks the batch total. */
const keepBatchCountedInput = (quantity) => {
  if (quantity === "" || quantity == null) return "";
  const qty = parseFloat(quantity);
  if (!Number.isFinite(qty) || qty < 0) return "";
  return String(quantity);
};

const batchCountedNumber = (value) => {
  const qty = parseFloat(value);
  return Number.isFinite(qty) && qty >= 0 ? qty : 0;
};

// Batch Selection Dialog Component for Stock Take
const StockTakeBatchSelectionDialog = memo(
  ({
    showBatchDialog,
    setShowBatchDialog,
    batchBreakdown,
    countedQty,
    totalBatchQty,
    noBatchQty,
    onBatchSelectionSubmit,
    itemcode,
    itemdesc,
    allowDecimalQty = false,
  }) => {
    const getBatchKey = getStockTakeBatchKey;

    const [selectedBatches, setSelectedBatches] = useState([]);
    const [batchQuantities, setBatchQuantities] = useState({});
    const [noBatchSelected, setNoBatchSelected] = useState(false);
    const [noBatchQuantity, setNoBatchQuantity] = useState(0);
    const [autoFillChecked, setAutoFillChecked] = useState(false);

    // Reset dialog state when dialog closes
    useEffect(() => {
      if (!showBatchDialog) {
        setSelectedBatches([]);
        setBatchQuantities({});
        setNoBatchSelected(false);
        setNoBatchQuantity(0);
        setAutoFillChecked(false);
      }
    }, [showBatchDialog]);

    // Initialize with existing batch breakdown if available
    useEffect(() => {
      if (showBatchDialog && batchBreakdown && batchBreakdown.length > 0) {
        // Mandatory: pre-select ALL batches and require quantity (can be 0)
        const allBatches = batchBreakdown.filter((b) => b.batchNo !== "");
        const noBatchEntry = batchBreakdown.find((b) => b.batchNo === "");
          
        if (allBatches.length > 0) {
            // Map to ensure we have all required fields from batchBreakdown
          setSelectedBatches(allBatches.map((b) => ({
                batchNo: b.batchNo,
                expDate: b.expDate || null,
                availableQty: b.availableQty || 0,
          })));

            const quantities = {};
          allBatches.forEach((b) => {
              const batchKey = getBatchKey(b);
            // Preserve existing countedQty if present; otherwise default to 0
              quantities[batchKey] = b.countedQty || 0;
            });
            setBatchQuantities(quantities);
          }
          
        if (noBatchEntry !== undefined) {
            setNoBatchSelected(true);
          setNoBatchQuantity(noBatchEntry.countedQty || 0);
        }
      }
    }, [showBatchDialog, batchBreakdown]);

    // Calculate total selected quantity (including No Batch)
    const totalSelectedQty =
      selectedBatches.reduce(
        (sum, batch) => {
          const batchKey = getBatchKey(batch);
          return sum + batchCountedNumber(batchQuantities[batchKey]);
        },
        0
      ) + (noBatchSelected ? batchCountedNumber(noBatchQuantity) : 0);
    const remainingQty = Math.abs(countedQty || 0) - totalSelectedQty;

    const applyAutoFill = useCallback(() => {
      if (!batchBreakdown?.length) return;

      const { batchQuantities: filled, noBatchQuantity: filledNoBatch, includeNoBatch } =
        buildStockTakeAutoFillState(batchBreakdown, noBatchQty);

      setBatchQuantities(filled);
      if (includeNoBatch) {
        setNoBatchSelected(true);
        setNoBatchQuantity(filledNoBatch);
      }
    }, [batchBreakdown, noBatchQty]);

    const handleAutoFillChange = (checked) => {
      setAutoFillChecked(checked);
      if (checked) {
        applyAutoFill();
      }
    };

    const handleBatchSelection = (batch, isSelected) => {
      const batchKey = getBatchKey(batch);
      
      if (isSelected) {
        setSelectedBatches((prev) => [...prev, batch]);
        // Mandatory mode: do NOT auto-fill from availableQty; default to 0 if unset
        setBatchQuantities((prev) => ({
          ...prev,
          [batchKey]: prev[batchKey] ?? 0,
        }));
      } else {
        // Mandatory mode: do not allow unselecting batches
        return;
      }
    };

    const handleQuantityChange = (batch, quantity) => {
      if (!batch) return;

      const batchKey = getBatchKey(batch);
      setAutoFillChecked(false);
      setBatchQuantities((prev) => ({
        ...prev,
        [batchKey]: keepBatchCountedInput(quantity),
      }));
    };

    const handleNoBatchSelection = (isSelected) => {
      setNoBatchSelected(isSelected);
      if (!isSelected) {
        setNoBatchQuantity(0);
      } else {
        // Auto-set counted quantity to available quantity when checkbox is checked
        // User can then adjust it if needed
        setNoBatchQuantity(noBatchQty || 0);
      }
    };

    const handleNoBatchQuantityChange = (quantity) => {
      setAutoFillChecked(false);
      setNoBatchQuantity(keepBatchCountedInput(quantity));
    };

    const handleSubmit = () => {
      if (isBlankCountedQty(countedQty)) {
        toast.error("Please enter counted quantity first");
        setShowBatchDialog(false);
        return;
      }

      const itemCounted = batchCountedNumber(countedQty);
      // A count of 0 is a real count: every batch the dialog loaded is empty.
      if (Math.abs(totalSelectedQty - itemCounted) > 0.01) {
        toast.error(`Selected quantity (${totalSelectedQty.toFixed(2)}) must match counted quantity (${itemCounted.toFixed(2)}). Please adjust your selection.`);
        return;
      }

      const namedBatches = (batchBreakdown || [])
        .filter((batch) => batch.batchNo)
        .map((batch) => {
          const batchKey = getBatchKey(batch);
          const isSelected = selectedBatches.some(
            (selected) => getBatchKey(selected) === batchKey
          );
          return {
            batchNo: batch.batchNo,
            availableQty: batch.availableQty || 0,
            expDate: batch.expDate || null,
            countedQty: isSelected
              ? batchCountedNumber(batchQuantities[batchKey])
              : 0,
          };
        });

      // Keep a counted 0 when that batch still has stock. Drop only 0 on 0.
      const batchBreakdownData = buildConfirmedStockTakeBatches(namedBatches, {
        availableQty: noBatchQty || 0,
        countedQty: noBatchSelected ? batchCountedNumber(noBatchQuantity) : 0,
      });

      onBatchSelectionSubmit(batchBreakdownData);
      setShowBatchDialog(false);
    };

    return (
      <Dialog open={showBatchDialog} onOpenChange={setShowBatchDialog}>
        <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Select Batches for Stock Take</DialogTitle>
            <div className="text-sm text-muted-foreground">
              Distribute counted quantity across batches for item:{" "}
              <strong>{itemcode}</strong> - {itemdesc}
            </div>
          </DialogHeader>

          {/* Loading State */}
          {(!batchBreakdown || batchBreakdown.length === 0) && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 text-gray-500 animate-spin mr-2" />
              <span className="text-gray-600">Loading batches...</span>
            </div>
          )}

          {/* Summary */}
          <div className="bg-blue-50 border border-blue-200 rounded-md p-3">
            <div className="flex items-start space-x-2">
              <Info className="h-4 w-4 text-blue-600 mt-0.5" />
              <div className="text-sm text-blue-800">
                <p className="font-medium">Stock Take Summary</p>
                <div className="mt-2 text-xs space-y-1">
                  <p>
                    <strong>Counted Qty:</strong> {countedQty || 0}
                  </p>
                  <p>
                    <strong>Total Batch Qty:</strong> {totalBatchQty || 0}
                  </p>
                  <p>
                    <strong>"No Batch" Qty:</strong> {noBatchQty || 0}
                  </p>
                  <p>
                    <strong>Selected Qty:</strong> {totalSelectedQty.toFixed(2)} /{" "}
                    {countedQty || 0}
                  </p>
                  {remainingQty > 0.01 && (
                    <p className="text-orange-600">
                      <strong>Remaining:</strong> {remainingQty.toFixed(2)}
                    </p>
                  )}
                  {remainingQty < -0.01 && (
                    <p className="text-red-600">
                      <strong>Over by:</strong> {Math.abs(remainingQty).toFixed(2)}
                    </p>
                  )}
                  {autoFillChecked &&
                    (remainingQty > 0.01 || remainingQty < -0.01) && (
                      <p className="text-blue-700 mt-1">
                        Adjust counted qty on batches until selected qty matches
                        counted qty.
                      </p>
                    )}
                </div>
              </div>
            </div>
          </div>

          {/* Available Batches Table */}
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>Available Batches</Label>
                {batchBreakdown && batchBreakdown.length > 0 && (
                  <div className="flex items-center gap-2 rounded-md border border-gray-200 bg-gray-50 px-3 py-1.5">
                    <Checkbox
                      id="stock-take-batch-auto-fill"
                      checked={autoFillChecked}
                      onCheckedChange={(checked) =>
                        handleAutoFillChange(Boolean(checked))
                      }
                    />
                    <Label
                      htmlFor="stock-take-batch-auto-fill"
                      className="text-sm font-medium cursor-pointer leading-none"
                    >
                      Auto Fill
                    </Label>
                    <span className="text-xs text-muted-foreground hidden sm:inline">
                      Copy available qty into counted qty
                    </span>
                  </div>
                )}
              </div>
              {batchBreakdown && batchBreakdown.length > 0 ? (
                <div className="max-h-60 overflow-y-auto border rounded-md">
                  <Table>
                    <TableHeader className="bg-gray-50 sticky top-0">
                      <TableRow>
                        <TableHead className="w-12">Select</TableHead>
                        <TableHead>Batch No</TableHead>
                        <TableHead className="text-right">Available Qty</TableHead>
                        <TableHead className="text-right w-28">Counted Qty</TableHead>
                        <TableHead>Expiry Date</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {/* Batches with batch numbers */}
                      {batchBreakdown
                        .filter((b) => b.batchNo !== "")
                        .map((batch, index) => {
                          const batchKey = getBatchKey(batch);
                          const isSelected = selectedBatches.some(
                            (b) => getBatchKey(b) === batchKey
                          );
                          const selectedQty = batchQuantities[batchKey] || 0;

                          return (
                            <TableRow key={batchKey}>
                              <TableCell>
                                <Checkbox
                                  checked={isSelected}
                                  onCheckedChange={(checked) =>
                                    handleBatchSelection(batch, checked)
                                  }
                                  disabled
                                />
                              </TableCell>
                              <TableCell className="font-medium">
                                {batch.batchNo || "N/A"}
                              </TableCell>
                              <TableCell className="text-right">
                                {batch.availableQty || 0}
                              </TableCell>
                              <TableCell className="text-right">
                                {isSelected ? (
                                  <QtyInput
                                    item={{ allowDecimalQty }}
                                    className="w-24 ml-auto text-right"
                                    value={selectedQty}
                                    onChange={(e) =>
                                      handleQuantityChange(
                                        batch,
                                        e.target.value
                                      )
                                    }
                                    min="0"
                                  />
                                ) : (
                                  <span className="text-gray-400">-</span>
                                )}
                              </TableCell>
                              <TableCell>
                                {batch.expDate
                                  ? format_Date(batch.expDate)
                                  : "-"}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      
                      {/* No Batch row - always show if noBatchQty exists */}
                      {noBatchQty !== undefined && (
                        <TableRow>
                          <TableCell>
                            <Checkbox
                              checked={noBatchSelected}
                              onCheckedChange={handleNoBatchSelection}
                              disabled
                            />
                          </TableCell>
                          <TableCell className="font-medium">No Batch</TableCell>
                          <TableCell className="text-right">
                            {noBatchQty || 0}
                          </TableCell>
                          <TableCell className="text-right">
                            {noBatchSelected ? (
                              <QtyInput
                                item={{ allowDecimalQty }}
                                className="w-24 ml-auto text-right"
                                value={noBatchQuantity}
                                onChange={(e) =>
                                  handleNoBatchQuantityChange(e.target.value)
                                }
                                min="0"
                              />
                            ) : (
                              <span className="text-gray-400">-</span>
                            )}
                          </TableCell>
                          <TableCell>-</TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="text-sm text-gray-500 text-center py-4">
                  No batches found for this item
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowBatchDialog(false)}
            >
              Cancel
            </Button>
            <Button onClick={handleSubmit}>Confirm</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }
);

StockTakeBatchSelectionDialog.displayName = "StockTakeBatchSelectionDialog";

const StockTakeBatchPreviewModal = memo(
  ({ showPreviewModal, setShowPreviewModal, previewItem }) => {
    if (!previewItem) return null;

    const batchDetails = getBatchDetailsForDisplay(previewItem);
    const itemCode = previewItem.itemcode || previewItem.stockCode || "";
    const itemDesc = previewItem.itemdesc || previewItem.stockName || "";

    return (
      <Dialog open={showPreviewModal} onOpenChange={setShowPreviewModal}>
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Batch Details</DialogTitle>
            <div className="text-sm text-muted-foreground">
              Item: {itemCode} {itemDesc ? `- ${itemDesc}` : ""}
            </div>
          </DialogHeader>

          <div className="space-y-3">
            {batchDetails.length > 0 ? (
              <div className="border rounded-md overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="text-left p-2 font-medium">Batch No</th>
                      <th className="text-right p-2 font-medium">Qty</th>
                      <th className="text-left p-2 font-medium">Expiry Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchDetails.map((batch, index) => (
                      <tr key={index} className="border-t">
                        <td className="p-2 font-medium">
                          {batch.batchNo || "No Batch"}
                        </td>
                        <td className="p-2 text-right">{batch.qty || 0}</td>
                        <td className="p-2 text-xs">
                          {batch.expDate ? format_Date(batch.expDate) : "No Expiry"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="text-sm text-gray-500 text-center py-4">
                No batch information found.
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPreviewModal(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }
);

StockTakeBatchPreviewModal.displayName = "StockTakeBatchPreviewModal";

const EditDialog = memo(
  ({ showEditDialog, setShowEditDialog, editData, onEditCart, onSubmit }) => (
    <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
      <DialogContent
        className="sm:max-w-[425px]"
        aria-describedby="edit-item-description"
      >
        <DialogHeader>
          <DialogTitle>Edit Item Details</DialogTitle>
          <div
            id="edit-item-description"
            className="text-sm text-muted-foreground"
          >
            Modify item details
          </div>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="qty">Quantity</Label>
            <QtyInput
              id="qty"
              item={editData}
              min="0"
              value={editData?.docQty || ""}
              onChange={(e) => onEditCart(e, "docQty")}
              className="w-full"
            />
          </div>
                     {/* Price field removed as it's not displayed in the cart table */}
          {getConfigValue('BATCH_NO') === "Yes" && (
            <>
              <div className="space-y-2">
                <Label htmlFor="batchNo">Batch No</Label>
                <Input
                  id="batchNo"
                  value={editData?.docBatchNo || ""}
                  onChange={(e) => onEditCart(e, "docBatchNo")}
                  placeholder="Enter batch number"
                  className="w-full"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="expiry">Expiry Date</Label>
                <Input
                  id="expiry"
                  type="date"
                  value={editData?.docExpdate || ""}
                  onChange={(e) => onEditCart(e, "docExpdate")}
                  className="w-full"
                />
              </div>
            </>
          )}
          <div className="space-y-2">
            <Label htmlFor="remarks">Remarks</Label>
            <Input
              id="remarks"
              value={editData?.itemRemark || ""}
              onChange={(e) => onEditCart(e, "itemRemark")}
              placeholder="Enter remarks"
              className="w-full"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setShowEditDialog(false)}>
            Cancel
          </Button>
          <Button onClick={onSubmit}>Save Changes</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
);

function AddTake({ docData }) {
  const { docNo } = useParams();
  const navigate = useNavigate();
  const urlDocNo = docNo || null;
  const persistedDocNoRef = useRef(urlDocNo || null);
  const didRestoreSheet = useRef(false);

  // A reload of /stock-take/add, after the header was created, opens that document.
  // A normal visit to Add clears the marker so a new count is not pulled into an old one.
  useEffect(() => {
    if (urlDocNo) {
      sessionStorage.removeItem(STOCK_TAKE_RESUME_KEY);
      persistedDocNoRef.current = urlDocNo;
      return;
    }
    const resumeDocNo = sessionStorage.getItem(STOCK_TAKE_RESUME_KEY);
    if (!resumeDocNo) return;
    const navEntry = performance.getEntriesByType("navigation")[0];
    const reloadedAddPage =
      navEntry?.type === "reload" &&
      typeof navEntry.name === "string" &&
      navEntry.name.includes("/stock-take/add");
    if (reloadedAddPage) {
      persistedDocNoRef.current = resumeDocNo;
      navigate(`/stock-take/edit/${encodeURIComponent(resumeDocNo)}`, {
        replace: true,
      });
      return;
    }
    sessionStorage.removeItem(STOCK_TAKE_RESUME_KEY);
  }, [urlDocNo, navigate]);
  const [searchParams] = useSearchParams();
  // Raw ?status= from the URL. Only a fallback for a NEW document, which has no
  // database status yet — see urlStatus below.
  const urlStatusParam = searchParams.get("status");
  console.log(urlDocNo, "urlDocNo");
  console.log(urlStatusParam, "urlStatusParam (raw URL)");

  // State management - Stock Take workflow states
  const statusOptions = [
    { value: 0, label: "Open" },
    { value: 1, label: "Posted" },
    { value: 4, label: "Void" },
  ];

  const [activeTab, setActiveTab] = useState("detail");
  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);
  const [itemTotal, setItemTotal] = useState(0);
  const [cartItems, setCartItems] = useState([]);
  const [searchValue, setSearchValue] = useState("");
  const debouncedSearchValue = useDebounce(searchValue, 1000);
  const [supplyOptions, setSupplyOptions] = useState([]);
  const [stockList, setStockList] = useState([]);
  const [originalStockList, setOriginalStockList] = useState([]); // Store unfiltered data
  const userDetails = JSON.parse(localStorage.getItem("userDetails"));
  const [saveLoading, setSaveLoading] = useState(false);
  const [postLoading, setPostLoading] = useState(false);
  const [editData, setEditData] = useState(null);
  const [editingIndex, setEditingIndex] = useState(null);
  const [showEditDialog, setShowEditDialog] = useState(false);

  const [filter, setFilter] = useState({
    movCode: "TKE",
    splyCode: "",
    docNo: "",
  });

  const [itemFilter, setItemFilter] = useState({
    // where: {
    //   movCode: "TKE",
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
    docStatus: null,
    storeNo: userDetails?.siteCode,
    docRemk1: "",
    createUser: userDetails?.username || userDetails?.usercode || "",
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

  // Add Stock Take specific state
  const [sortConfig, setSortConfig] = useState({ key: null, direction: "asc" });

  // Workflow state management for 2-step process
  const [workflowStep, setWorkflowStep] = useState(1); // 1=view & select, 2=enter qty & confirm
  const excelInputRef = useRef(null);
  const [excelBusy, setExcelBusy] = useState(false);
  const [pendingExcel, setPendingExcel] = useState(null);
  const [excelReport, setExcelReport] = useState(null);
  const [stockTakeItems, setStockTakeItems] = useState([]); // Items for Step 2
  const [selectedItems, setSelectedItems] = useState(new Set()); // Selected items in Step 1
  const [originalItemOrder, setOriginalItemOrder] = useState([]); // Preserve order
  
  // Batch selection state
  const [batchSelectionDialog, setBatchSelectionDialog] = useState({
    open: false,
    item: null,
    itemIndex: null,
    batches: [],
    loading: false,
  });

  // Batch preview modal state (Selected Items)
  const [showBatchPreviewModal, setShowBatchPreviewModal] = useState(false);
  const [previewBatchItem, setPreviewBatchItem] = useState(null);

  const openBatchPreview = (item) => {
    setPreviewBatchItem(item);
    setShowBatchPreviewModal(true);
  };

  // Function to check if user can edit based on status and permissions
  const canEdit = () => {
    if (!stockHdrs.docNo) {
      return true; // New document - can edit
    }
    if (stockHdrs.docStatus === 0 || stockHdrs.docStatus === "0") {
      return true; // Open - can edit
    }
    return false; // Posted - no one can edit
  };

  // Add sorting function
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
  };

  const activeStockItems = stockList.filter((item) => item.isActive === "True");
  const currentPageStockItems = activeStockItems.slice(
    itemFilter.skip,
    itemFilter.skip + itemFilter.limit
  );
  const pageAllSelected =
    currentPageStockItems.length > 0 &&
    currentPageStockItems.every((item) =>
      selectedItems.has(getStockTakeListKey(item))
    );
  const allItemsSelected =
    activeStockItems.length > 0 &&
    activeStockItems.every((item) => selectedItems.has(getStockTakeListKey(item)));

  const setStockKeysSelected = (keys, checked) => {
    setSelectedItems((prev) => {
      const next = new Set(prev);
      keys.forEach((key) => {
        if (checked) next.add(key);
        else next.delete(key);
      });
      return next;
    });
  };

  // Header checkbox: this page only. Other pages stay as they are.
  const handleSelectPage = (checked) => {
    setStockKeysSelected(
      currentPageStockItems.map((item) => getStockTakeListKey(item)),
      checked === true
    );
  };

  // Selects every active item in the current filtered list, on every page.
  const handleSelectAllItems = (checked) => {
    setStockKeysSelected(
      activeStockItems.map((item) => getStockTakeListKey(item)),
      checked === true
    );
  };

  // Handle item selection in Step 1
  const handleItemSelection = (item, checked) => {
    const key = getStockTakeListKey(item);
    setSelectedItems((prev) => {
      const newSet = new Set(prev);
      if (checked) {
        newSet.add(key);
      } else {
        newSet.delete(key);
      }
      return newSet;
    });
  };

  // Handle transition from Step 1 to Step 2
  const handleNextToQuantityEntry = () => {
    if (selectedItems.size === 0) {
      toast.error("Please select at least one item to proceed");
      return;
    }
    setSearchValue("");

    // Set loading state to show loader
    setLoading(true);
console.log(selectedItems, "selectedItems1");
console.log(filteredStockTakeItems , "filteredStockTakeItems1");

    // Use setTimeout to allow UI to update and show loader before processing
    setTimeout(() => {
      console.log(selectedItems, "selectedItems2");
      console.log(filteredStockTakeItems , "filteredStockTakeItems2");

      // Filter originalStockList to only include selected items (not filtered stockList)
      // This ensures all selected items are included even if they're filtered out by search/filters
      // Both link-code rows can be selected. Step 2 still counts one line per item + UOM.
      const selectedStockList = oneRowPerStockLine(
        originalStockList.filter(
          (item) =>
            item.isActive === "True" && selectedItems.has(getStockTakeListKey(item))
        )
      );
      console.log(selectedStockList, "selectedStockList1");

      if (selectedStockList.length === 0) {
        setLoading(false);
        toast.error("Selected items not found in current stock list");
        return;
      }

      // Preserve original item order
      setOriginalItemOrder([...selectedStockList]);

      // Reset pagination for Step 2
      setItemFilter((prev) => ({
        ...prev,
        skip: 0,
      }));

      // Clear search value when transitioning to Step 2
      // This ensures all selected items are shown initially, not filtered by Step 1 search
      

      // Convert selected items to stockTakeItems format
      const itemsForEntry = selectedStockList.map((item) => {
        // Check if this item exists in cartData (for editing existing documents)
        // Handle both new format (ONE entry per item with ordMemo) and old format (multiple entries per item)
        const existingItems = cartData.filter((cartItem) =>
          matchesCartStockLine(cartItem, item)
        );

      if (!existingItems || existingItems.length === 0) {
        return {
          ...item,
          onHandQty: parseFloat(item.quantity) || 0,
          countedQty: "",
          variance: null,
          batchBreakdown: null,
          hasBatchBreakdown: false,
          batchNo: "",
          expiryDate: null,
          remarks: item.remarks || "",
        };
      }

      // Check if this is old format (multiple entries per item) or new format (one entry with ordMemo)
      const firstItem = existingItems[0];
      if (isPendingSavedLine(firstItem)) {
        return {
          ...item,
          onHandQty: parseFloat(item.quantity) || 0,
          countedQty: "",
          variance: null,
          batchBreakdown: null,
          hasBatchBreakdown: false,
          batchNo: "",
          expiryDate: null,
          remarks: firstItem.itemRemark || item.remarks || "",
          docId: firstItem.docId || null,
        };
      }
      const isNewFormat = firstItem.ordMemo1 === "specific" && firstItem.ordMemo2;
      const isOldFormat = existingItems.length > 1 || (!isNewFormat && firstItem.docBatchNo);

      let batchBreakdown = null;
      let hasBatchBreakdown = false;
      let totalCountedQty = 0;
      let totalSystemQty = 0;

      if (isNewFormat && firstItem.batchState && firstItem.batchState.batchDetails) {
        // New format: batch breakdown stored in ordMemo fields (reconstructed in batchState)
        hasBatchBreakdown = true;
        batchBreakdown = firstItem.batchState.batchDetails.map((batch) => ({
          batchNo: batch.batchNo || "",
          availableQty: batch.availableQty || 0,
          countedQty: batch.countedQty || 0,
          expDate: batch.expDate || null,
        }));
        totalCountedQty = parseFloat(firstItem.docQty) || 0;
        totalSystemQty = parseFloat(firstItem.docTtlqty) || 0;
      } 
      else if (isOldFormat && existingItems.length > 1) {
        // Old format: multiple entries per item (backward compatibility)
        hasBatchBreakdown = true;
        batchBreakdown = existingItems.map((cartItem) => ({
          batchNo: cartItem.docBatchNo || "",
          availableQty: parseFloat(cartItem.docTtlqty) || 0,
          countedQty: parseFloat(cartItem.docQty) || 0,
          expDate: cartItem.docExpdate || null,
        }));
        totalCountedQty = existingItems.reduce(
          (sum, cartItem) => sum + (parseFloat(cartItem.docQty) || 0),
          0
        );
        totalSystemQty = existingItems.reduce(
          (sum, cartItem) => sum + (parseFloat(cartItem.docTtlqty) || 0),
          0
        );
      }
      // Single batch entry (backward compatibility)
      else if (firstItem.docBatchNo) {
        hasBatchBreakdown = true;
        batchBreakdown = [{
          batchNo: firstItem.docBatchNo || "",
          availableQty: parseFloat(firstItem.docTtlqty) || 0,
          countedQty: parseFloat(firstItem.docQty) || 0,
          expDate: firstItem.docExpdate || null,
        }];
        totalCountedQty = parseFloat(firstItem.docQty) || 0;
        totalSystemQty = parseFloat(firstItem.docTtlqty) || 0;
      }
      // No batch
      else {
        totalCountedQty = parseFloat(firstItem.docQty) || 0;
        totalSystemQty = parseFloat(firstItem.docTtlqty) || 0;
      }

        return {
          ...item,
          onHandQty: parseFloat(item.quantity) || 0,
          countedQty: totalCountedQty,
          variance: calculateDisplayVariance(totalCountedQty, totalSystemQty),
          batchBreakdown: batchBreakdown,
          hasBatchBreakdown: hasBatchBreakdown,
          batchNo: firstItem.docBatchNo || "",
          expiryDate: firstItem.docExpdate || null,
          remarks: firstItem.itemRemark || item.remarks || "",
          docId: existingItems.length === 1 ? firstItem.docId || null : null,
        };
      });

      setStockTakeItems(itemsForEntry);
      setLoading(false); // Ensure loading is false after setting items
      setWorkflowStep(2);
    }, 50); // Small delay to allow UI to update and show loader
  };

  const applyExcelImport = (result) => {
    const items = result.items.map((item) => {
      const existing = cartData.find((cartItem) => matchesCartStockLine(cartItem, item));
      return existing?.docId ? { ...item, docId: existing.docId } : item;
    });
    setSelectedItems(new Set(items.map((item) => getStockTakeListKey(item))));
    setOriginalItemOrder(items);
    setStockTakeItems(items);
    setItemFilter((prev) => ({ ...prev, skip: 0 }));
    setSearchValue("");
    setWorkflowStep(2);
    setExcelReport({
      imported: result.importedCount,
      skipped: result.skipped,
    });
  };

  const fetchStockTakeBatches = async (itemCodes) => {
    const rows = [];
    for (let index = 0; index < itemCodes.length; index += 40) {
      const chunk = itemCodes.slice(index, index + 40);
      const filter = {
        where: {
          and: [
            { siteCode: userDetails.siteCode },
            { itemCode: { inq: chunk } },
          ],
        },
      };
      const response = await apiService.get(
        `ItemBatches?filter=${encodeURIComponent(JSON.stringify(filter))}`
      );
      if (Array.isArray(response)) rows.push(...response);
    }
    return rows;
  };

  const runExcelImport = async (file) => {
    const catalog = originalStockList.length > 0 ? originalStockList : stockList;
    if (!catalog.length) {
      toast.error("Stock items are still loading. Try the import again in a moment.");
      return;
    }
    setExcelBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) {
        toast.error("The Excel file has no sheet.");
        return;
      }
      const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
        header: 1,
        raw: false,
        defval: "",
      });
      const batchOn = getConfigValue("BATCH_NO") === "Yes";
      const planned = collectStockTakeItemCodes(matrix, catalog);
      if (planned.error) {
        toast.error(planned.error);
        return;
      }
      const batches = batchOn && planned.itemCodes.length
        ? await fetchStockTakeBatches(planned.itemCodes)
        : [];
      const result = matchStockTakeImport(matrix, { catalog, batches, batchOn });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      if (result.items.length === 0) {
        setExcelReport({ imported: 0, skipped: result.skipped });
        return;
      }
      if (stockTakeItems.length > 0) {
        setPendingExcel(result);
        return;
      }
      applyExcelImport(result);
    } catch (error) {
      console.error("Stock take Excel import failed:", error);
      toast.error("Could not read the Excel file.");
    } finally {
      setExcelBusy(false);
      if (excelInputRef.current) excelInputRef.current.value = "";
    }
  };

  // Handle quantity change in Step 2
  const handleCountedQtyChange = (index, value) => {
    setStockTakeItems((prev) => {
      const item = prev[index];
      if (
        value !== "" &&
        value !== "-" &&
        !isValidQtyForItem(value, item)
      ) {
        toast.error(qtyValidationMessageForItem(item));
        return prev;
      }

      const updated = [...prev];
      const onHandQty = parseFloat(updated[index].onHandQty) || 0;
      const oldQty = parseFloat(updated[index].countedQty) || 0;
      const newQty = value === "" ? "" : parseFloat(value) || 0;
      
      updated[index] = {
        ...updated[index],
        countedQty: newQty,
        variance: value === "" ? null : calculateDisplayVariance(newQty, onHandQty),
      };
      
      // If quantity changed significantly, clear batch breakdown (user needs to re-select)
      if (
        getConfigValue("BATCH_NO") === "Yes" &&
        newQty !== "" &&
        Math.abs(Number(newQty) - oldQty) > 0.01
      ) {
        const existingBatchTotal = updated[index].batchBreakdown?.reduce(
          (sum, b) => sum + (b.countedQty || 0),
          0
        ) || 0;
        
        // Clear batch breakdown if new quantity doesn't match existing batch total
        if (Math.abs(existingBatchTotal - Number(newQty)) > 0.01) {
          updated[index].batchBreakdown = undefined;
          updated[index].hasBatchBreakdown = false;
        }
      }
      
      return updated;
    });
  };

  // Handle removal of item from Step 2
  const handleRemoveItem = (index) => {
    // Get the stockCode of the item being removed
    const itemToRemove = stockTakeItems[index];
    if (itemToRemove && itemToRemove.stockCode) {
      // Remove from selectedItems Set in Step 1
      setSelectedItems((prev) => withoutStockLineSelection(prev, itemToRemove));
    }
    
    // Remove from stockTakeItems
    setStockTakeItems((prev) => {
      const updated = prev.filter((_, i) => i !== index);
      return updated;
    });
    toast.success("Item removed");
  };

  // Convert every selected row to a detail line. Blank counts are stored as pending.
  // enforceBatch is used by Post. Save keeps a partial batch and does not block.
  const prepareCartDataFromConfirmedItems = (enforceBatch = false) => {
    const confirmedItems = stockTakeItems;
    
    if (confirmedItems.length === 0) {
      toast.error("Select at least one item");
      return null;
    }

    for (const item of confirmedItems) {
      if (
        !isBlankCountedQty(item.countedQty) &&
        !validateQtyForItemOrToast(item.countedQty, item, { toast })
      ) {
        return null;
      }
    }

    if (enforceBatch) {
      const uncounted = confirmedItems.find((item) => isBlankCountedQty(item.countedQty));
      if (uncounted) {
        toast.error(
          `Enter a counted quantity for ${uncounted.stockCode || uncounted.itemcode}. Use 0 if the shelf is empty.`
        );
        return null;
      }
    }

    // Validate batch breakdown for items with batch functionality
    if (enforceBatch && getConfigValue("BATCH_NO") === "Yes") {
      for (const item of confirmedItems) {
        if (item.countedQty > 0) {
          // If batch functionality is enabled and item has counted quantity,
          // enforce that batch selection has been completed and is consistent.
          const hasValidBatchBreakdown =
            item.hasBatchBreakdown &&
            item.batchBreakdown &&
            item.batchBreakdown.length > 0;

          // Mandatory: user must complete batch selection for any counted item
          if (!hasValidBatchBreakdown) {
            toast.error(
              `Batch selection is mandatory for item ${item.stockCode}. Please click "Select Batch" and assign quantities (or confirm 'No Batch').`
            );
            return null;
          }

          const totalBatchQty = item.batchBreakdown.reduce(
            (sum, batch) => sum + (batch.countedQty || 0),
            0
          );

          // Allow small floating point differences (0.01)
          if (Math.abs(totalBatchQty - item.countedQty) > 0.01) {
            toast.error(
              `Batch breakdown total (${totalBatchQty.toFixed(
                2
              )}) does not match counted quantity (${item.countedQty.toFixed(
                2
              )}) for item ${item.stockCode}. Please adjust batch quantities.`
            );
            return null;
          }
        }
      }
    }

    const newCartData = [];
    let cartItemIndex = 1;

    confirmedItems.forEach((item) => {
      const baseItem = {
        docAmt: 0, // Will be calculated
        docNo: stockHdrs.docNo,
        movCode: "TKE",
        movType: "TKE",
        docLineno: null,
        itemcode: item.stockCode,
        itemdesc: item.stockName,
        docFocqty: 0,
        docPrice: roundMoney(item.Price || 0),
        docPdisc: 0,
        docDisc: 0,
        recQty1: 0,
        postedQty: 0,
        cancelQty: 0,
        createUser: userDetails?.username || "SYSTEM",
        docUom: item.uom || "",
        allowDecimalQty: item.allowDecimalQty ?? false,
        itmBrand: item.brandCode,
        itmRange: item.rangeCode,
        itmBrandDesc: item.brand,
        itmRangeDesc: item.range || "",
        DOCUOMDesc: item.uomDescription,
        itemRemark: item.remarks || "",
        docMdisc: 0,
        recTtl: 0,
        // Initialize ordMemo fields for batch breakdown storage
        ordMemo1: "",
        ordMemo2: "",
        ordMemo3: "0",
        ordMemo4: "",
      };

      if (isBlankCountedQty(item.countedQty)) {
        const existingPending = cartData.find((cartItem) =>
          matchesCartStockLine(cartItem, item)
        );
        newCartData.push({
          ...baseItem,
          id: cartItemIndex++,
          ...buildPendingDetailFields(item, existingPending),
          itemRemark: item.remarks || "",
        });
        return;
      }

      // Create ONE entry per item (following Stock Adjustment pattern)
      // Batch breakdown is stored in ordMemo fields, not as separate entries
      // This matches the pattern used in Stock Adjustment for consistency
      const totalAmount = roundMoney(Number(item.countedQty) * Number(item.Price || 0));
      
      // Check if this item already exists in cartData (for updating existing documents)
      // If it exists, preserve the docId so we update instead of create+delete
      const existingItem = cartData.find((cartItem) =>
        matchesCartStockLine(cartItem, item)
      );
      const docId = item.docId || existingItem?.docId || null; // Preserve docId if updating

      // System quantity is the on-hand figure on the sheet, and at least the
      // available qty of every batch being posted (including a batch counted as 0).
      // An update keeps the snapshot stored on the document.
      let totalSystemQty = stockTakeSystemQty(item.onHandQty, item.batchBreakdown);
      if (existingItem && existingItem.docTtlqty !== undefined && existingItem.docTtlqty !== null) {
        totalSystemQty = Number(existingItem.docTtlqty);
      }

      // Prepare ordMemo fields for batch breakdown storage (similar to stock adjustment)
      let ordMemoFields = {
        ordMemo1: "",
        ordMemo2: "",
        ordMemo3: "0",
        ordMemo4: "",
      };
      
      let docBatchNo = ""; // Primary batch number for reference
      let docExpdate = ""; // Primary expiry date for reference

      // If batch breakdown exists, store in ordMemo fields
      if (getConfigValue("BATCH_NO") === "Yes" && item.batchBreakdown && item.batchBreakdown.length > 0) {
        // Separate batches with batch numbers and "No Batch"
        const batchesWithBatchNo = item.batchBreakdown.filter((b) => b.batchNo && b.batchNo !== "");
        const noBatchItem = item.batchBreakdown.find((b) => !b.batchNo || b.batchNo === "");

        if (batchesWithBatchNo.length > 0 || noBatchItem) {
          ordMemoFields.ordMemo1 = "specific";
        }

        if (batchesWithBatchNo.length > 0) {
          // Store batch breakdown, including an explicit 0 for a batch that was emptied.
          ordMemoFields.ordMemo2 = stockTakeCountedMemo(batchesWithBatchNo);

          // Keep one expiry slot per batch so a later 0-qty batch does not shift dates.
          if (getConfigValue("EXPIRY_DATE") === "Yes") {
            ordMemoFields.ordMemo4 = batchesWithBatchNo
              .map(
                (batch) =>
                  formatOrdMemo4Pair(batch.expDate, stockTakeQty(batch.countedQty)) || ""
              )
              .join(",");
          }

          docBatchNo = batchesWithBatchNo[0].batchNo || "";
          docExpdate = getConfigValue("EXPIRY_DATE") === "Yes"
            ? (batchesWithBatchNo[0].expDate || "")
            : "";
        }

        // No Batch counted as 0 is still a count when that row had stock.
        if (noBatchItem) {
          ordMemoFields.ordMemo3 = String(stockTakeQty(noBatchItem.countedQty));
        }
      } else if (getConfigValue("BATCH_NO") === "Yes" && item.batchNo) {
        // Single batch (backward compatibility)
        docBatchNo = item.batchNo || "";
        docExpdate = getConfigValue("EXPIRY_DATE") === "Yes" 
          ? (item.expiryDate || "") 
          : "";
        ordMemoFields.ordMemo1 = "specific";
        ordMemoFields.ordMemo2 = `${docBatchNo}:${item.countedQty || 0}`;
        if (getConfigValue("EXPIRY_DATE") === "Yes" && docExpdate) {
          ordMemoFields.ordMemo4 =
            formatOrdMemo4Pair(docExpdate, item.countedQty || 0) || "";
        }
      }

      // Create single entry for this item
      newCartData.push({
        ...baseItem,
        id: cartItemIndex++,
        docId: docId, // Preserve docId if updating existing item
        docAmt: totalAmount,
        docQty: Number(item.countedQty), // Total counted quantity (can change)
        docTtlqty: totalSystemQty, // Total system quantity (preserved from saved doc if updating)
        docBatchNo: docBatchNo, // Primary batch number (for reference/backward compatibility)
        docExpdate: docExpdate, // Primary expiry date (for reference/backward compatibility)
        // Store batch breakdown in ordMemo fields
        ordMemo1: ordMemoFields.ordMemo1,
        ordMemo2: ordMemoFields.ordMemo2,
        ordMemo3: ordMemoFields.ordMemo3,
        ordMemo4: ordMemoFields.ordMemo4,
      });
    });

    setCartData(newCartData);
    return newCartData;
  };

  // Handle going back to previous step
  const handleBackToPreviousStep = () => {
    if (workflowStep === 2) {
      setWorkflowStep(1);
    }
  };

  // Handle opening batch selection dialog
  const handleOpenBatchDialog = async (item, index) => {
    if (getConfigValue("BATCH_NO") !== "Yes") {
      toast.error("Batch functionality is not enabled");
      return;
    }

    if (isBlankCountedQty(item.countedQty)) {
      toast.error("Please enter counted quantity first");
      return;
    }

    setBatchSelectionDialog((prev) => ({
      ...prev,
      open: true,
      item: item,
      itemIndex: index,
      batches: [],
      loading: true,
    }));

    try {
      // Fetch ItemBatches for this item from the current store
      const filter = {
        where: {
          and: [
            { itemCode: item.stockCode || item.itemcode },
            { siteCode: userDetails.siteCode },
            { uom: item.uom || item.itemUom || item.uomDescription },
          ],
        },
      };

      const response = await apiService.get(
        `ItemBatches?filter=${encodeURIComponent(JSON.stringify(filter))}`
      );

      if (!response || response.length === 0) {
        toast.warning(
          "No batch information found for this item. Proceeding with 'No Batch' using the counted quantity."
        );

        // Mark batch selection as completed using a single 'No Batch' entry
        setStockTakeItems((prev) => {
          const updated = [...prev];
          const existing = updated[index];
          if (!existing) return prev;

          const noBatchEntry = {
            batchNo: "",
            availableQty: Number(existing.onHandQty || 0),
            countedQty: Number(existing.countedQty || 0),
            expDate: null,
          };

          updated[index] = {
            ...existing,
            hasBatchBreakdown: true,
            batchBreakdown: [noBatchEntry],
          };

          return updated;
        });

        setBatchSelectionDialog((prev) => ({
          ...prev,
          batches: [],
          totalBatchQty: 0,
          noBatchQty: 0,
          loading: false,
        }));
        return;
      }

      // Process batch data for the dialog
      // If item has existing batch breakdown, merge with fetched batches
      const existingBreakdown = item.batchBreakdown || [];
      
      // Group batches by batchNo AND expDate (composite key)
      // Only group entries that have the same batchNo AND expDate
      // All batchNo values (including "", "No Batch", or any string) are treated the same
      const batchMap = new Map();
      
      response.forEach((batch) => {
        // Keep batchNo as-is (treat all values including "", "No Batch", etc. as regular batchNo)
        const batchNo = batch.batchNo || "";
        
        // Normalize expDate: convert to ISO date string for comparison, or null
        const normalizedExpDate = batch.expDate 
          ? (new Date(batch.expDate).toISOString().split('T')[0]) 
          : null;
        
        // Create composite key: batchNo + expDate
        const compositeKey = `${batchNo}|${normalizedExpDate || 'null'}`;
        
        // Find existing counted quantity for this batch (match by batchNo and expDate)
        const existingBatch = existingBreakdown.find(
          (b) => {
            const existingBatchNo = b.batchNo || "";
            const existingExpDate = b.expDate 
              ? (new Date(b.expDate).toISOString().split('T')[0]) 
              : null;
            return existingBatchNo === batchNo && 
                   (existingExpDate === normalizedExpDate || (!existingExpDate && !normalizedExpDate));
          }
        );
        
        if (batchMap.has(compositeKey)) {
          // Sum quantities for existing batch (same batchNo AND expDate)
          const existing = batchMap.get(compositeKey);
          batchMap.set(compositeKey, {
            batchNo: batchNo,
            availableQty: existing.availableQty + (Number(batch.qty) || 0),
            expDate: batch.expDate || null,
            countedQty: existingBatch ? existingBatch.countedQty : existing.countedQty, // Preserve existing countedQty
          });
        } else {
          // Create new batch entry
          batchMap.set(compositeKey, {
            batchNo: batchNo,
            availableQty: Number(batch.qty) || 0,
            expDate: batch.expDate || null,
            countedQty: existingBatch ? existingBatch.countedQty : 0,
          });
        }
      });
      
      // Convert map to array
      const batchBreakdown = Array.from(batchMap.values());

      // Calculate totals
      // Total batch qty: all entries with non-empty batchNo
      const totalBatchQty = batchBreakdown
        .filter((b) => b.batchNo !== "")
        .reduce((sum, b) => sum + b.availableQty, 0);
      // No batch qty: sum all entries with empty batchNo ("")
      const noBatchQty = batchBreakdown
        .filter((b) => b.batchNo === "")
        .reduce((sum, b) => sum + b.availableQty, 0);

      setBatchSelectionDialog((prev) => ({
        ...prev,
        batches: batchBreakdown,
        totalBatchQty: totalBatchQty,
        noBatchQty: noBatchQty,
        loading: false,
      }));
    } catch (error) {
      console.error("Error fetching batches:", error);
      toast.error("Failed to fetch batch information");
      setBatchSelectionDialog((prev) => ({
        ...prev,
        open: false,
        loading: false,
      }));
    }
  };

  // Handle batch selection submit
  const handleBatchSelectionSubmit = (batchBreakdownData) => {
    const itemIndex = batchSelectionDialog.itemIndex;
    
    setStockTakeItems((prev) => {
      const updated = [...prev];
      if (updated[itemIndex]) {
        updated[itemIndex] = {
          ...updated[itemIndex],
          batchBreakdown: batchBreakdownData,
          hasBatchBreakdown: true,
        };
      }
      return updated;
    });

    toast.success("Batch selection saved");
  };

  // Enhanced handleCalc to include remarks
  const handleRemarksChange = (e, index) => {
    const value = e.target.value;
    setStockList((prev) =>
      prev.map((item, i) => (i === index ? { ...item, remarks: value } : item))
    );
  };

  // Apply filters to stock list using useMemo
  const filteredStockList = useMemo(() => {
    if (!originalStockList || originalStockList.length === 0) {
      return [];
    }

    let filtered = [...originalStockList];

    // Department filter
    if (itemFilter.whereArray.department.length > 0) {
      filtered = filtered.filter((item) => {
        const itemDepartment = item.Department || item.department;
        return itemFilter.whereArray.department.includes(itemDepartment);
      });
    }

    // Brand filter
    if (itemFilter.whereArray.brand.length > 0) {
      filtered = filtered.filter((item) => {
        const itemBrand = item.Brand || item.brand;
        const itemBrandCode = item.BrandCode || item.brandCode;
        return itemFilter.whereArray.brand.some(
          (brand) => brand === itemBrand || brand === itemBrandCode
        );
      });
    }

    // Range filter
    if (itemFilter.whereArray.range.length > 0) {
      filtered = filtered.filter((item) => {
        const itemRange = item.Range || item.range;
        const itemRangeCode = item.RangeCode || item.rangeCode;
        return itemFilter.whereArray.range.some(
          (range) => range === itemRange || range === itemRangeCode
        );
      });
    }

    // Search filter
    if (debouncedSearchValue && debouncedSearchValue.trim()) {
      const searchLower = debouncedSearchValue.toLowerCase().trim();
      filtered = filtered.filter((item) => {
        const stockCode = (item.stockCode || item.itemcode || "").toLowerCase();
        const stockName = (item.stockName || item.itemdesc || "").toLowerCase();
        const brandCode = (item.brandCode || item.BrandCode || "").toLowerCase();
        const brand = (item.brand || item.Brand || "").toLowerCase();
        const range = (item.range || item.Range || "").toLowerCase();
        const rangeCode = (item.rangeCode || item.RangeCode || "").toLowerCase();
        const barCode = (item.barCode || item.barcode || "").toLowerCase();
        const linkCode = (item.linkCode || "").toLowerCase();
        const uom = (item.uom || item.itemUom || item.uomDescription || "").toLowerCase();
        
        return (
          stockCode.includes(searchLower) ||
          stockName.includes(searchLower) ||
          brandCode.includes(searchLower) ||
          brand.includes(searchLower) ||
          range.includes(searchLower) ||
          rangeCode.includes(searchLower) ||
          barCode.includes(searchLower) ||
          linkCode.includes(searchLower) ||
          uom.includes(searchLower)
        );
      });
    }

    return filtered;
  }, [
    originalStockList,
    itemFilter.whereArray.department.length,
    itemFilter.whereArray.department.join(","),
    itemFilter.whereArray.brand.length,
    itemFilter.whereArray.brand.join(","),
    itemFilter.whereArray.range.length,
    itemFilter.whereArray.range.join(","),
    debouncedSearchValue,
  ]);

  // Step 2 shows the saved sheet. Department, brand, and range belong to Step 1.
  // A reopened line has no department, so those filters must not hide it.
  const filteredStockTakeItems = useMemo(() => {
    if (workflowStep !== 2 || !stockTakeItems || stockTakeItems.length === 0) {
      return stockTakeItems;
    }

    let filtered = [...stockTakeItems];

    if (searchValue && searchValue.trim()) {
      const searchLower = searchValue.toLowerCase().trim();
      filtered = filtered.filter((item) => {
        const stockCode = (item.stockCode || item.itemcode || "").toLowerCase();
        const stockName = (item.stockName || item.itemdesc || "").toLowerCase();
        const brandCode = (item.brandCode || item.BrandCode || "").toLowerCase();
        const brand = (item.brand || item.Brand || "").toLowerCase();
        const range = (item.range || item.Range || "").toLowerCase();
        const rangeCode = (item.rangeCode || item.RangeCode || "").toLowerCase();
        const barCode = (item.barCode || item.barcode || "").toLowerCase();
        const linkCode = (item.linkCode || "").toLowerCase();
        const uom = (item.uom || item.itemUom || item.uomDescription || "").toLowerCase();
        
        return (
          stockCode.includes(searchLower) ||
          stockName.includes(searchLower) ||
          brandCode.includes(searchLower) ||
          brand.includes(searchLower) ||
          range.includes(searchLower) ||
          rangeCode.includes(searchLower) ||
          barCode.includes(searchLower) ||
          linkCode.includes(searchLower) ||
          uom.includes(searchLower)
        );
      });
    }

    return filtered;
  }, [workflowStep, stockTakeItems, searchValue]);

  // Add apply filters function
  const handleApplyFilters = () => {
    setItemFilter((prev) => ({
      ...prev,
      whereArray: {
        ...prev.whereArray,
        brand: tempFilters.brand.map((item) => item.label) || [],
        range: tempFilters.range.map((item) => item.label) || [],
      },
      skip: 0,
    }));
    // Reset workflow to Step 1 when filters change
    if (workflowStep > 1) {
      setWorkflowStep(1);
      setStockTakeItems([]);
      setSelectedItems(new Set());
    }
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
              movCode: "TKE",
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
          await getSupplyList();
          setPageLoading(false);
          setInitial(false);
        } else {
          // If creating new document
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

  // Effect to fetch stock details initially
  useEffect(() => {
    if (!initial) {
      setLoading(true);
      getStockDetails();
    }
  }, [initial]);

  // Effect to update stockList when filters change
  useEffect(() => {
    if (originalStockList.length > 0) {
      setStockList(filteredStockList);
      setItemTotal(filteredStockList.length);
      // Reset pagination when filters change (but not when initializing)
      if (!initial) {
        setItemFilter((prev) => ({
          ...prev,
          skip: 0,
        }));
      }
    }
  }, [filteredStockList, originalStockList.length, initial]);

  // Load an Open document into Step 2 once. Back stays on step 1 so more items can be added.
  useEffect(() => {
    if (didRestoreSheet.current) return;
    const docIsOpen = stockHdrs.docStatus === 0 || stockHdrs.docStatus === "0";
    if (!urlDocNo || initial || !docIsOpen || cartData.length === 0) {
      return;
    }
    didRestoreSheet.current = true;
    {
      const stockPool = originalStockList.length > 0 ? originalStockList : stockList;
      // Saved lines have no link code. Check every catalog row for that item + UOM.
      const savedLineKeys = new Set(cartData.map((item) => getStockLineKey(item)));
      const existingItemKeys = new Set();
      stockPool.forEach((item) => {
        if (item.isActive === "True" && savedLineKeys.has(getStockLineKey(item))) {
          existingItemKeys.add(getStockTakeListKey(item));
        }
      });
      setSelectedItems(existingItemKeys);

      // Match saved lines to the full stock list, not the filtered page.
      // One sheet row per item + UOM, even when retail and salon link codes both match.
      const selectedStockList = oneRowPerStockLine(
        stockPool.filter((item) => savedLineKeys.has(getStockLineKey(item)))
      );

      // Convert selected items to stockTakeItems format with existing cartData
      // Handle both new format (ONE entry per item with ordMemo) and old format (multiple entries per item)
      const itemsForEntry = selectedStockList.map((item) => {
        // Find all entries for this item (for backward compatibility with old format)
        const existingItems = cartData.filter((cartItem) =>
          matchesCartStockLine(cartItem, item)
        );

        if (!existingItems || existingItems.length === 0) {
          return {
            ...item,
            onHandQty: parseFloat(item.quantity) || 0,
            countedQty: "",
            variance: null,
            batchBreakdown: null,
            hasBatchBreakdown: false,
            batchNo: "",
            expiryDate: null,
            remarks: item.remarks || "",
          };
        }

        // Check if this is old format (multiple entries per item) or new format (one entry with ordMemo)
        const firstItem = existingItems[0];
        if (isPendingSavedLine(firstItem)) {
          return {
            ...item,
            onHandQty: parseFloat(item.quantity) || 0,
            countedQty: "",
            variance: null,
            batchBreakdown: null,
            hasBatchBreakdown: false,
            batchNo: "",
            expiryDate: null,
            remarks: firstItem.itemRemark || item.remarks || "",
            docId: firstItem.docId || null,
          };
        }
        const isNewFormat = firstItem.ordMemo1 === "specific" && firstItem.ordMemo2;
        const isOldFormat = existingItems.length > 1 || (!isNewFormat && firstItem.docBatchNo);

        let batchBreakdown = null;
        let hasBatchBreakdown = false;
        let totalCountedQty = 0;
        let totalSystemQty = 0;

        if (isNewFormat && firstItem.batchState && firstItem.batchState.batchDetails) {
          // New format: batch breakdown stored in ordMemo fields (reconstructed in batchState)
          hasBatchBreakdown = true;
          batchBreakdown = firstItem.batchState.batchDetails.map((batch) => ({
            batchNo: batch.batchNo || "",
            availableQty: batch.availableQty || 0,
            countedQty: batch.countedQty || 0,
            expDate: batch.expDate || null,
          }));
          totalCountedQty = parseFloat(firstItem.docQty) || 0;
          totalSystemQty = parseFloat(firstItem.docTtlqty) || 0;
        } 
        else if (isOldFormat && existingItems.length > 1) {
          // Old format: multiple entries per item (backward compatibility)
          hasBatchBreakdown = true;
          batchBreakdown = existingItems.map((cartItem) => ({
            batchNo: cartItem.docBatchNo || "",
            availableQty: parseFloat(cartItem.docTtlqty) || 0,
            countedQty: parseFloat(cartItem.docQty) || 0,
            expDate: cartItem.docExpdate || null,
          }));
          totalCountedQty = existingItems.reduce(
            (sum, cartItem) => sum + (parseFloat(cartItem.docQty) || 0),
            0
          );
          totalSystemQty = existingItems.reduce(
            (sum, cartItem) => sum + (parseFloat(cartItem.docTtlqty) || 0),
            0
          );
        }
        // Single batch entry (backward compatibility)
        else if (firstItem.docBatchNo) {
          hasBatchBreakdown = true;
          batchBreakdown = [{
            batchNo: firstItem.docBatchNo || "",
            availableQty: parseFloat(firstItem.docTtlqty) || 0,
            countedQty: parseFloat(firstItem.docQty) || 0,
            expDate: firstItem.docExpdate || null,
          }];
          totalCountedQty = parseFloat(firstItem.docQty) || 0;
          totalSystemQty = parseFloat(firstItem.docTtlqty) || 0;
        }
        // No batch - or "No Batch only" saved in ordMemo3 (Phase 1: recognize as completed batch selection)
        else {
          totalCountedQty = parseFloat(firstItem.docQty) || 0;
          totalSystemQty = parseFloat(firstItem.docTtlqty) || 0;
          const noBatchQty = parseFloat(firstItem.ordMemo3) || 0;
          if (getConfigValue("BATCH_NO") === "Yes" && (noBatchQty > 0 || totalCountedQty > 0)) {
            const qty = noBatchQty > 0 ? noBatchQty : totalCountedQty;
            hasBatchBreakdown = true;
            batchBreakdown = [{
              batchNo: "",
              availableQty: parseFloat(firstItem.docTtlqty) || 0,
              countedQty: qty,
              expDate: null,
            }];
          }
        }

        return {
          ...item,
          onHandQty: parseFloat(item.quantity) || 0,
          countedQty: totalCountedQty,
          variance: calculateDisplayVariance(totalCountedQty, totalSystemQty),
          batchBreakdown: batchBreakdown,
          hasBatchBreakdown: hasBatchBreakdown,
          batchNo: firstItem.docBatchNo || "",
          expiryDate: firstItem.docExpdate || null,
          remarks: firstItem.itemRemark || item.remarks || "",
          docId: existingItems.length === 1 ? firstItem.docId || null : null,
        };
      });

      const coveredKeys = new Set(itemsForEntry.map((item) => getStockLineKey(item)));
      cartData.forEach((line) => {
        const key = getStockLineKey(line);
        if (!coveredKeys.has(key)) {
          itemsForEntry.push(sheetRowFromDocumentLine(line));
          coveredKeys.add(key);
        }
      });

      setStockTakeItems(itemsForEntry);
      setWorkflowStep(2);
    }
  }, [urlDocNo, cartData, stockList, originalStockList, stockHdrs.docStatus, initial]);

  // Adjust pagination when items are deleted in Step 2
  useEffect(() => {
    // Only adjust pagination in Step 2
    if (workflowStep !== 2 || !stockTakeItems || stockTakeItems.length === 0) {
      return;
    }

    const totalItems = filteredStockTakeItems.length;
    const limit = itemFilter.limit;
    const currentSkip = itemFilter.skip;
    const totalPages = Math.ceil(totalItems / limit);

    // If current skip is beyond available items, adjust to last page
    if (totalPages > 0 && currentSkip >= totalItems) {
      const lastPage = Math.max(1, totalPages);
      const newSkip = (lastPage - 1) * limit;
      setItemFilter((prev) => ({
        ...prev,
        skip: newSkip,
      }));
    }
  }, [filteredStockTakeItems.length, workflowStep, itemFilter.skip, itemFilter.limit]);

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
        docStatus: data.docStatus,
        storeNo: data.storeNo,
        docRemk1: data.docRemk1,
        createUser: data.createUser,
        staffNo: data.staffNo,
        createDate: data.createDate,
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

  const getStockDetails = async () => {
    // const filter = buildFilterObject(itemFilter);
    // const countFilter = buildCountObject(itemFilter);
    // console.log(countFilter, "filial");
    // // const query = `?${qs.stringify({ filter }, { encode: false })}`;
    // const query = `?filter=${encodeURIComponent(JSON.stringify(filter))}`;
    // const countQuery = `?where=${encodeURIComponent(
    //   JSON.stringify(countFilter.where)
    // )}`;
    // const filt={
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
        const baseRes = stockDetails.map((item) => ({
          ...item,
        Qty: "",
        expiryDate: null,
        batchNo: "",
        remarks: "",
        Price: roundMoney(
          Number(item?.item_Price) ||
            Number(item?.Price) ||
            Number(item?.Cost) ||
            0
        ),
        docAmt: null,
        }));
        const updatedRes = await enrichStockItemsWithDecimalFlag(baseRes);

        // Store original unfiltered data
        setOriginalStockList(updatedRes);
        setLoading(false);
      })
      .catch((err) => {
        setLoading(false);
        console.error("Error fetching stock details:", err);
        toast.error("Failed to fetch stock details");
      });
  };

  const getSupplyList = async () => {
    try {
      const res = await apiService.get(
        `ItemSupplies${queryParamsGenerate(filter)}`
      );

      const supplyOption = res
        .filter((item) => item.splyCode)
        .map((item) => ({
          label: item.supplydesc,
          value: item.splyCode,
        }));

      setSupplyOptions(supplyOption);
    } catch (err) {
      console.error("Error fetching supply list:", err);
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to fetch supply list",
      });
    }
  };

  const getDocNo = async () => {
    try {
      const codeDesc = "Stock Take";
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
      console.log("rescontrolData:", res);

      return { docNo, controlData };
    } catch (err) {
      console.error("Error fetching doc number:", err);
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to generate document number",
      });
      return null;
    }
  };

  // Function to get document number for Stock Adjustment
  const getAdjDocNo = async () => {
    try {
      const codeDesc = "Adjustment Stock";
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
    } catch (err) {
      console.error("Error fetching adjustment doc number:", err);
      toast({
        variant: "destructive",
        title: "Error",
        description: "Failed to generate adjustment document number",
      });
      return null;
    }
  };

  // Claims (and verifies) the next Stock Take number BEFORE the document is
  // created. Throws if the number could not be claimed, so nothing is written.
  const addNewControlNumber = async (controlData, expectedDocNo) => {
    const claim = await claimControlNumber({
      controlDescription: "Stock Take",
      siteCode: userDetails?.siteCode,
    });

    console.log(
      `[controlNo] STOCK TAKE claimed ${claim.docNo} ` +
        `(form showed ${expectedDocNo || controlData?.docNo || "-"}, ` +
        `strategy=${claim.strategy}, attempt=${claim.attempts}, ` +
        `counter now ${claim.nextControlNo})`
    );

    return claim.docNo;
  };

  // Claims (and verifies) the next Stock Adjustment number BEFORE the document
  // is created. Throws if the number could not be claimed, so nothing is written.
  const addNewAdjControlNumber = async (controlData, expectedDocNo) => {
    const claim = await claimControlNumber({
      controlDescription: "Adjustment Stock",
      siteCode: userDetails?.siteCode,
    });

    console.log(
      `[controlNo] ADJ (from Stock Take) claimed ${claim.docNo} ` +
        `(form showed ${expectedDocNo || controlData?.docNo || "-"}, ` +
        `strategy=${claim.strategy}, attempt=${claim.attempts}, ` +
        `counter now ${claim.nextControlNo})`
    );

    return claim.docNo;
  };

  // Helper function to reconstruct batch state from stored ordMemo fields (similar to stock adjustment)
  const reconstructBatchState = async (cartItem) => {
    if (getConfigValue("BATCH_NO") !== "Yes") {
      return null;
    }

    // Check if batch breakdown is stored in ordMemo fields (new format)
    if (cartItem.ordMemo1 === "specific" && cartItem.ordMemo2) {
      try {
        // Parse batch breakdown from ordMemo2: "batchNo:qty,batchNo:qty"
        // Use INDEX-based matching for ordMemo4 (like stock adjustment) to handle batches with same quantity
        const batchParts = cartItem.ordMemo2.split(",");
        const expDateParts = cartItem.ordMemo4 ? cartItem.ordMemo4.split(",") : [];
        
        const batchBreakdown = batchParts.map((batch, index) => {
          const [batchNo, quantity] = batch.split(":");
          const parsedQuantity = Number(quantity);
          
          // Validate batch data
          if (!batchNo || isNaN(parsedQuantity) || parsedQuantity < 0) {
            console.warn(`Invalid batch data: ${batch}`, { batchNo, quantity: parsedQuantity });
            return null;
          }
          
          // Get expiry date from ordMemo4 by INDEX (not by quantity!)
          let expDate = null;
          if (expDateParts[index]) {
            // Split by ':' and take everything except the last part as date (handles ISO dates with colons)
            const parts = expDateParts[index].split(":");
            if (parts.length > 1) {
              // Last part is quantity, everything before is the date
              const expDateStr = parts.slice(0, -1).join(":");
              // Handle null, empty string, or invalid dates
              if (expDateStr && expDateStr !== "null" && expDateStr !== "" && expDateStr !== "undefined") {
                expDate = expDateStr;
              }
            }
          }
          
          return { batchNo, quantity: parsedQuantity, expDate };
        }).filter(Boolean); // Remove invalid entries

        // Fetch ItemBatches to get available quantities and expiry dates
        if (batchBreakdown.length > 0) {
          const itemBatchesFilter = {
            where: {
              and: [
                { itemCode: cartItem.itemcode.replace(/0000$/, "") },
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
            return [];
          });

          // Map batch data with available quantities and expiry dates
          const enrichedBatchDetails = batchBreakdown.map((batch) => {
            // Use expDate from batchBreakdown (already extracted by index)
            const normalizedBatchExpDate = normalizeExpDate(batch.expDate);
            
            // Match batch by batchNo AND expiry date (if expiry tracking is enabled)
            const matchingBatch = itemBatchesResponse.find((ib) => {
              if (ib.batchNo !== batch.batchNo) return false;
              if (getConfigValue("EXPIRY_DATE") === "Yes" && normalizedBatchExpDate) {
                const normalizedIbExpDate = normalizeExpDate(ib.expDate);
                return normalizedIbExpDate === normalizedBatchExpDate;
              }
              return true; // If expiry tracking is disabled, match by batchNo only
            });

            return {
              batchNo: batch.batchNo,
              countedQty: batch.quantity,
              availableQty: matchingBatch?.qty || 0,
              expDate: normalizeExpDate(matchingBatch?.expDate || batch.expDate) || null,
            };
          });

          // Handle no batch quantity from ordMemo3
          const noBatchQty = Number(cartItem.ordMemo3) || 0;
          if (noBatchQty > 0) {
            enrichedBatchDetails.push({
              batchNo: "",
              countedQty: noBatchQty,
              availableQty: 0, // Will be calculated from system qty
              expDate: null,
            });
          }

          return {
            batchNo: cartItem.docBatchNo || "",
            expDate: cartItem.docExpdate || null,
            batchTransferQty: batchBreakdown.reduce((sum, b) => sum + b.quantity, 0),
            noBatchTransferQty: noBatchQty,
            totalTransferQty: cartItem.docQty || 0,
            batchDetails: enrichedBatchDetails,
          };
        }
      } catch (error) {
        console.error("Error reconstructing batch state:", error);
        return null;
      }
    }

    // Phase 2: "No Batch" only stored in ordMemo3 (ordMemo1/ordMemo2 empty) - return batchState so cart has batchDetails
    const noBatchQty = Number(cartItem.ordMemo3) || 0;
    if (noBatchQty > 0) {
      const totalQty = parseFloat(cartItem.docQty) || 0;
      return {
        batchNo: cartItem.docBatchNo || "",
        expDate: cartItem.docExpdate || null,
        batchTransferQty: 0,
        noBatchTransferQty: noBatchQty,
        totalTransferQty: totalQty,
        batchDetails: [{
          batchNo: "",
          countedQty: noBatchQty,
          availableQty: parseFloat(cartItem.docTtlqty) || 0,
          expDate: null,
        }],
      };
    }

    // Fallback: Single batch from docBatchNo (backward compatibility)
    if (cartItem.docBatchNo) {
      return {
        batchNo: cartItem.docBatchNo,
        expDate: cartItem.docExpdate || null,
        batchTransferQty: cartItem.docQty || 0,
        noBatchTransferQty: 0,
        totalTransferQty: cartItem.docQty || 0,
        batchDetails: [{
          batchNo: cartItem.docBatchNo,
          countedQty: cartItem.docQty || 0,
          availableQty: cartItem.docTtlqty || 0,
          expDate: cartItem.docExpdate || null,
        }],
      };
    }

    return null;
  };

  const getStockHdrDetails = async (filter) => {
    try {
      const response = await apiService.get(
        `StkMovdocDtls${buildFilterQuery(filter ?? filter)}`
      );
      
      // Reconstruct batch state for each item (if batch functionality is enabled)
      const reconstructedItems = await Promise.all(
        response.map(async (item) => {
          const batchState = await reconstructBatchState(item);
          if (batchState) {
            return {
              ...item,
              batchState: batchState, // Store reconstructed batch state
            };
          }
          return item;
        })
      );
      
      const enrichedItems = (
        await enrichStockItemsWithDecimalFlag(reconstructedItems)
      ).map(roundStockLineMoney);
      setCartItems(enrichedItems);
      setCartData(enrichedItems);
      setLoading(false);
    } catch (err) {
      console.error("Error fetching stock header details:", err);
    }
  };

  const postStockDetails = async (cart) => {
    try {
      console.log("postStockDetails called with cartData:", cartData);
      console.log("Current stockHdrs.docNo:", stockHdrs.docNo);

      // First, find items to be deleted
      const itemsToDelete = cartItems.filter(
        (cartItem) => !cart.some((item) => item.docId === cartItem.docId)
      );

      // Group items by operation type
      const itemsToUpdate = cart.filter((item) => item.docId);
      const itemsToCreate = cart.filter((item) => !item.docId);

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
        console.error(err);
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
        console.error(err);
        throw err;
      }
    }
  };

  const createStockAdjustmentFromStockTake = async (stockTakeDocNo) => {
    try {
      console.log("Creating Stock Adjustment from Stock Take:", stockTakeDocNo);

      if (!stockTakeDocNo) {
        throw new Error("Stock Take document number is required");
      }

      // Step 1: Get Stock Take details to calculate variances
      const stockTakeDetailsResponse = await apiService.get(
        `StkMovdocDtls?filter=${encodeURIComponent(
          JSON.stringify({ where: { docNo: stockTakeDocNo } })
        )}`
      );

      if (!stockTakeDetailsResponse || stockTakeDetailsResponse.length === 0) {
        throw new Error("No stock take details found");
      }

      // Step 2: Calculate variances using docQty (counted) and docTtlqty (system)
      const adjustmentItems = stockTakeDetailsResponse
        .filter((item) => {
          const variance =
            (parseFloat(item.docQty) || 0) - (parseFloat(item.docTtlqty) || 0);
          return Math.abs(variance) > 0; // Only include items with variance
        })
        .map((item) => {
          const variance =
            (parseFloat(item.docQty) || 0) - (parseFloat(item.docTtlqty) || 0);
          return {
            ...item,
            docQty: Math.abs(variance), // Use absolute value for adjustment
            docAmt: roundMoney(
              Math.abs(variance) * (parseFloat(item.docPrice) || 0)
            ),
            trnQty: variance, // Keep signed variance for backend processing
            remarks: `Stock Take Variance - ${stockTakeDocNo}`,
            docBatchNo: item.docBatchNo || null,
            expiryDate: item.docExpdate || null,
            // Ensure all required fields are present
            itmBrand: item.itmBrand || item.brandCode || "",
            itmRange: item.itmRange || item.rangeCode || "",
            itmBrandDesc: item.itmBrandDesc || item.brand || "",
            itmRangeDesc: item.itmRangeDesc || item.range || "",
            docUom: item.docUom || item.itemUom || "",
            docPrice: roundMoney(item.docPrice || item.Price || 0),
            docTtlqty: item.docTtlqty || item.quantity || 0,
          };
        });

      if (adjustmentItems.length === 0) {
        console.log("No variances found, skipping adjustment creation");
        return null;
      }

      // Step 3: Generate new adjustment document number
      const adjDocResult = await getAdjDocNo();
      
      if (!adjDocResult) {
        throw new Error("Failed to generate adjustment document number");
      }

      const adjControlData = adjDocResult.controlData;

      // Claim the number BEFORE creating the document, and verify the claim.
      // If another user took it, use the number we actually own.
      const claimedAdjDocNo = await addNewAdjControlNumber(
        adjControlData,
        adjDocResult.docNo
      );
      const adjustmentDocNo = claimedAdjDocNo || adjDocResult.docNo;

      // Step 4: Calculate totals
      const totalQty = adjustmentItems.reduce(
        (sum, item) => sum + Math.abs(parseFloat(item.trnQty) || 0),
        0
      );
      const totalAmt = roundMoney(
        adjustmentItems.reduce(
          (sum, item) => sum + (parseFloat(item.docAmt) || 0),
          0
        )
      );

      // Step 5: Create Stock Adjustment header
      const adjustmentHeader = {
        docNo: adjustmentDocNo,
        movCode: "ADJ",
        movType: "ADJ",
        storeNo: stockHdrs.storeNo,
        supplyNo: stockHdrs.supplyNo || "",
        docRef1: stockTakeDocNo, // Reference to original Stock Take
        docRef2: "Auto-generated from Stock Take",
        docLines: adjustmentItems.length, // Set actual number of lines
        docDate: moment().format("YYYY-MM-DD"),
        postDate: moment().format("YYYY-MM-DD"),
        docStatus: 0, // Open status
        docTerm: stockHdrs.docTerm || "",
        docQty: totalQty,
        docAmt: totalAmt,
        docAttn: supplierInfo.Attn || "",
        docRemk1: `Auto-generated adjustment from Stock Take ${stockTakeDocNo}`,
        bname: supplierInfo.Attn || "",
        baddr1: supplierInfo.line1 || "",
        baddr2: supplierInfo.line2 || "",
        baddr3: supplierInfo.line3 || "",
        bpostcode: supplierInfo.pcode || "",
        daddr1: supplierInfo.sline1 || "",
        daddr2: supplierInfo.sline2 || "",
        daddr3: supplierInfo.sline3 || "",
        dpostcode: supplierInfo.spcode || "",
        createUser: userDetails?.username || "SYSTEM",
        createDate: new Date().toISOString(),
        staffNo: userDetails?.usercode || userDetails?.username || "SYSTEM",
        // Additional fields that might be required
        docPdisc: 0,
        docDisc: 0,
        docMdisc: 0,
        recQty1: 0,
        postedQty: 0,
        cancelQty: 0,
        recTtl: 0,
      };

      // Step 6: Create the adjustment header
      const headerResponse = await apiService.post(
        "StkMovdocHdrs",
        adjustmentHeader
      );
      console.log("Stock Adjustment header created:", headerResponse);

      // Step 7: Create adjustment details
      const adjustmentDetails = adjustmentItems.map((item, index) => ({
        id: index + 1,
        docAmt: item.docAmt,
        docNo: adjustmentDocNo,
        movCode: "ADJ",
        movType: "ADJ",
        docLineno: item.lineNo || null,
        itemcode: item.itemcode,
        itemdesc: item.itemdesc,
        docQty: Math.abs(item.trnQty), // Use absolute value for adjustment
        docFocqty: 0,
        docTtlqty: Math.abs(item.trnQty), // Use absolute value for adjustment
        docPrice: item.docPrice,
        docPdisc: 0,
        docDisc: 0,
        recQty1: 0,
        postedQty: 0,
        cancelQty: 0,
        createUser: userDetails?.username || "SYSTEM",
              docUom: item.docUom || "",
      docExpdate: getConfigValue('EXPIRY_DATE') === "Yes" ? (item.docExpdate || "") : "",
      itmBrand: item.itmBrand || "",
        itmRange: item.itmRange || "",
        itmBrandDesc: item.itmBrandDesc || "",
        itmRangeDesc: item.itmRangeDesc || "",
        DOCUOMDesc: item.docUom || "",
        itemRemark: item.remarks || "",
        docMdisc: 0,
        recTtl: 0,
        docBatchNo: item.docBatchNo || null,
        // Additional fields for reference
        trnQty: item.trnQty, // Keep signed variance for backend processing
        systemQty: item.docTtlqty, // Use docTtlqty for system quantity
        stockTakeQty: item.docQty, // Use docQty for counted quantity
        createDate: null,
        // Additional fields that might be required by the system
        useExistingBatch: false, // Default to false for new adjustments
        itemBatch: item.docBatchNo || null, // Alternative field name for batch
      }));

      // Step 8: Insert adjustment details
      for (const detail of adjustmentDetails) {
        try {
          await apiService.post("StkMovdocDtls", detail);
        } catch (detailError) {
          console.error("Error inserting adjustment detail:", detailError);
          throw new Error(
            `Failed to insert adjustment detail for item ${detail.itemcode}: ${detailError.message}`
          );
        }
      }

      // Step 9: control number already claimed in Step 3, BEFORE the document
      // was created - so there is nothing to do here. (Previously this ran after
      // the document existed and swallowed any failure, which left the counter
      // un-advanced and produced duplicate adjustment numbers.)

      console.log("Stock Adjustment created successfully:", adjustmentDocNo);
      return adjustmentDocNo;
    } catch (error) {
      console.error("Error creating Stock Adjustment:", error);
      throw error;
    }
  };

  // Helper function to normalize expiry date for comparison
  const normalizeExpDate = (expDate) => {
    if (!expDate) return null;
    
    // SQL Server converts NULL dates to "1900-01-01" - treat this as null
    // Check various formats of 1900-01-01 first
    const dateStr = typeof expDate === 'string' ? expDate.trim() : String(expDate);
    if (dateStr === "1900-01-01" || 
        dateStr === "1900-01-01T00:00:00.000Z" || 
        dateStr === "1900-01-01T00:00:00Z" ||
        dateStr.startsWith("1900-01-01")) {
      return null;
    }
    
    // Handle ISO date format (e.g., "2026-10-15T00:00:00.000Z")
    if (expDate.includes("T") || expDate.includes("Z")) {
      try {
        const normalized = new Date(expDate).toISOString().split('T')[0];
        // Check again after conversion
        if (normalized === "1900-01-01") return null;
        return normalized;
      } catch (e) {
        return null;
      }
    }
    
    // If already in YYYY-MM-DD format, return as is (unless it's 1900-01-01)
    if (expDate.match(/^\d{4}-\d{2}-\d{2}$/)) {
      if (expDate === "1900-01-01") return null;
      return expDate;
    }
    
    // Handle DD/MM/YYYY format
    if (expDate.includes("/")) {
      const parts = expDate.split(" ")[0].split("/");
      if (parts.length === 3) {
        const day = parts[0].padStart(2, "0");
        const month = parts[1].padStart(2, "0");
        const year = parts[2];
        const dateStr = `${year}-${month}-${day}`;
        // Check if result is 1900-01-01
        if (dateStr === "1900-01-01") return null;
        return dateStr;
      }
    }
    
    return expDate;
  };

  // Optimized function to update stock quantities and batches
  // Creates Stktrns for all items (audit trail), but only updates ItemBatches for batches with variance
  // Similar to Stock Adjustment pattern - groups by itemcode+uom, creates one Stktrns per item
  const updateStockQuantitiesAndBatches = async (stockTakeDocNo) => {
    try {
      console.log("Updating stock quantities and batches for Stock Take:", stockTakeDocNo);

      // Step 1: Get Stock Take details (ALL items, including those with 0 variance)
      const stockTakeDetailsResponse = await apiService.get(
        `StkMovdocDtls?filter=${encodeURIComponent(
          JSON.stringify({ where: { docNo: stockTakeDocNo } })
        )}`
      );

      const countableDetails = (stockTakeDetailsResponse || []).filter(
        (item) => !isPendingSavedLine(item)
      );

      if (countableDetails.length === 0) {
        throw new Error("No counted stock take lines found");
      }

      // Step 2: First, check if we have old format (multiple entries per item) or new format (one entry with ordMemo)
      // Group by itemcode to detect format. Pending rows are not counted and must not change stock.
      const itemsByItemcode = new Map();
      countableDetails.forEach((item) => {
        const trimmedItemCode = item.itemcode.replace(/0000$/, "");
        const key = `${trimmedItemCode}|${item.docUom || item.itemUom || ""}`;
        if (!itemsByItemcode.has(key)) {
          itemsByItemcode.set(key, []);
        }
        itemsByItemcode.get(key).push(item);
      });

      // Step 3: Reconstruct batch breakdown and group items
      const groupedItems = new Map();
      
      for (const [key, items] of itemsByItemcode.entries()) {
        // Check format: if multiple entries for same item, it's old format
        const isOldFormat = items.length > 1;
        const item = items[0]; // Use first item for item-level data
        const trimmedItemCode = item.itemcode.replace(/0000$/, "");
        
        // Reconstruct batch breakdown based on format
        let batchDetails = [];
        
        if (isOldFormat) {
          // OLD FORMAT: Each entry represents one batch
          // Process all entries for this item and create batch details from each
          for (const entry of items) {
            const variance = (parseFloat(entry.docQty) || 0) - (parseFloat(entry.docTtlqty) || 0);
            const hasVariance = Math.abs(variance) > 0.01;
            
            batchDetails.push({
              batchNo: entry.docBatchNo || "",
              expDate: entry.docExpdate || null,
              variance: variance,
              countedQty: parseFloat(entry.docQty) || 0,
              systemQty: parseFloat(entry.docTtlqty) || 0,
              hasVariance: hasVariance,
            });
          }
        }
        // Check if batch breakdown is stored in ordMemo fields (new format)
        else if (item.ordMemo1 === "specific") {
          const batchParts = item.ordMemo2
            ? String(item.ordMemo2).split(",").filter(Boolean)
            : [];
          const expDateParts = item.ordMemo4 ? String(item.ordMemo4).split(",") : [];

          const countedNamed = batchParts.map((batch, index) => {
            const splitAt = batch.lastIndexOf(":");
            const batchNo = splitAt >= 0 ? batch.slice(0, splitAt) : batch;
            const parsedQuantity = splitAt >= 0 ? Number(batch.slice(splitAt + 1)) : 0;
            if (!batchNo || !Number.isFinite(parsedQuantity) || parsedQuantity < 0) {
              return null;
            }

            let expDate = null;
            if (expDateParts[index]) {
              const parts = expDateParts[index].split(":");
              if (parts.length > 1) {
                const expDateStr = parts.slice(0, -1).join(":");
                if (
                  expDateStr &&
                  expDateStr !== "null" &&
                  expDateStr !== "" &&
                  expDateStr !== "undefined"
                ) {
                  expDate = expDateStr;
                }
              }
            }
            return { batchNo, countedQty: parsedQuantity, expDate };
          }).filter(Boolean);

          if (getConfigValue("BATCH_NO") === "Yes") {
            const itemBatchesFilter = {
              where: {
                and: [
                  { itemCode: trimmedItemCode },
                  { siteCode: userDetails.siteCode },
                  { uom: item.docUom || item.itemUom || "" },
                ],
              },
            };
            const itemBatchesResponse = await apiService.get(
              `ItemBatches?filter=${encodeURIComponent(JSON.stringify(itemBatchesFilter))}`
            );
            if (!Array.isArray(itemBatchesResponse)) {
              throw new Error(`Could not load batches for ${trimmedItemCode}`);
            }
            batchDetails = reconcileStockTakePost({
              countedNamed,
              noBatchCounted: Number(item.ordMemo3) || 0,
              liveBatches: itemBatchesResponse,
              expiryTracking: getConfigValue("EXPIRY_DATE") === "Yes",
            });
            console.log(`Stock take batch deltas for ${trimmedItemCode}:`, batchDetails);
          } else {
            batchDetails = countedNamed.map((batch) => {
              const variance = stockTakeQty(batch.countedQty);
              return {
                batchNo: batch.batchNo || "",
                expDate: batch.expDate || null,
                variance,
                countedQty: stockTakeQty(batch.countedQty),
                systemQty: 0,
                hasVariance: !stockTakeQtyIsZero(variance),
              };
            });
          }
        }
        else if (
          getConfigValue("BATCH_NO") === "Yes" &&
          stockTakeQtyIsZero(parseFloat(item.docQty) || 0)
        ) {
          const itemBatchesFilter = {
            where: {
              and: [
                { itemCode: trimmedItemCode },
                { siteCode: userDetails.siteCode },
                { uom: item.docUom || item.itemUom || "" },
              ],
            },
          };
          const itemBatchesResponse = await apiService.get(
            `ItemBatches?filter=${encodeURIComponent(JSON.stringify(itemBatchesFilter))}`
          );
          if (!Array.isArray(itemBatchesResponse)) {
            throw new Error(`Could not load batches for ${trimmedItemCode}`);
          }
          batchDetails = reconcileStockTakePost({
            countedNamed: [],
            noBatchCounted: 0,
            liveBatches: itemBatchesResponse,
            expiryTracking: getConfigValue("EXPIRY_DATE") === "Yes",
          });
          if (batchDetails.length === 0) {
            const variance = (parseFloat(item.docQty) || 0) - (parseFloat(item.docTtlqty) || 0);
            batchDetails = [{
              batchNo: item.docBatchNo || "",
              expDate: item.docExpdate || null,
              variance,
              countedQty: parseFloat(item.docQty) || 0,
              systemQty: parseFloat(item.docTtlqty) || 0,
              hasVariance: !stockTakeQtyIsZero(variance),
            }];
          }
        }
        // Fallback: Single batch from docBatchNo (backward compatibility or no batch breakdown)
        else {
          const variance = (parseFloat(item.docQty) || 0) - (parseFloat(item.docTtlqty) || 0);
          const hasVariance = Math.abs(variance) > 0.01;
          
          batchDetails = [{
            batchNo: item.docBatchNo || "",
            expDate: item.docExpdate || null,
            variance: variance,
            countedQty: parseFloat(item.docQty) || 0,
            systemQty: parseFloat(item.docTtlqty) || 0,
            hasVariance: hasVariance,
          }];
        }

        // Add to grouped items (key is already calculated)
        if (!groupedItems.has(key)) {
          groupedItems.set(key, {
            itemcode: item.itemcode,
            trimmedItemCode: trimmedItemCode,
            itemUom: item.docUom || item.itemUom || "",
            itemPrice: parseFloat(item.docPrice) || 0,
            batches: [],
            totalVariance: 0,
            totalCountedQty: 0,
            totalSystemQty: 0,
            hasAnyVariance: false,
          });
        }
        
        const group = groupedItems.get(key);
        
        // Add all batch details for this item
        console.log(`🔍 Adding batches to group for item ${trimmedItemCode}:`, {
          batchCount: batchDetails.length,
          batches: batchDetails.map(b => ({
            batchNo: b.batchNo || "(empty - No Batch)",
            countedQty: b.countedQty,
            systemQty: b.systemQty,
            variance: b.variance,
            hasVariance: b.hasVariance
          }))
        });
        
        batchDetails.forEach((batch) => {
          group.batches.push(batch);
          
          // Accumulate totals
          group.totalVariance = (group.totalVariance || 0) + batch.variance;
          group.totalCountedQty = (group.totalCountedQty || 0) + batch.countedQty;
          group.totalSystemQty = (group.totalSystemQty || 0) + batch.systemQty;
          
          // Mark if any batch has variance
          if (batch.hasVariance) {
            group.hasAnyVariance = true;
          }
        });
        
        console.log(`🔍 Group totals for item ${trimmedItemCode}:`, {
          totalVariance: group.totalVariance,
          totalCountedQty: group.totalCountedQty,
          totalSystemQty: group.totalSystemQty,
          hasAnyVariance: group.hasAnyVariance,
          batchCount: group.batches.length
        });
      }

      // Step 3: Check if Stktrns already exist for this document
      const chkFilter = {
        where: {
          and: [{ trnDocno: stockTakeDocNo }, { storeNo: stockHdrs.storeNo }],
        },
      };
      const stkResp = await apiService.get(
        `Stktrns?filter=${encodeURIComponent(JSON.stringify(chkFilter))}`
      );

      if (stkResp.length === 0) {
        // Step 4: Create Stktrns records - ONE per item (including 0 variance items for audit trail)
        const today = new Date();
        const timeStr =
          ("0" + today.getHours()).slice(-2) +
          ("0" + today.getMinutes()).slice(-2) +
          ("0" + today.getSeconds()).slice(-2);
        
        const stktrnsRecords = Array.from(groupedItems.values()).map((group) => {
          const batchNumbers = group.batches.map((batch) =>
            batch.batchNo === "" ? "No Batch" : batch.batchNo
          );
          const itemBatchSummary = batchNumbers.join(",");

          // Calculate balance quantities based on current stock
          const totalVariance = group.totalVariance || 0;
          const totalAmt = group.itemPrice * Math.abs(totalVariance);
          
          return {
            id: null,
            trnPost: moment().format("YYYY-MM-DD"),
            trnNo: null,
            trnDate: moment().format("YYYY-MM-DD"),
            postTime: timeStr,
            aperiod: null,
            itemcode: group.itemcode + "0000", // Match stock adjustment format
            storeNo: stockHdrs.storeNo,
            tstoreNo: null,
            fstoreNo: null,
            trnDocno: stockTakeDocNo,
            trnType: "TKE",
            trnDbQty: null,
            trnCrQty: null,
            trnQty: totalVariance, // Can be 0 for items with no variance
            // Balance will be calculated from ItemOnQties in Step 5 below
            trnBalqty: group.totalSystemQty + totalVariance, // Initial value, will be updated
            trnBalcst: group.totalSystemQty * group.itemPrice, // Initial value, will be updated
            trnAmt: totalAmt,
            trnCost: totalAmt,
            trnRef: null,
            hqUpdate: false, // ✅ REQUIRED FIELD - Fixed missing hqUpdate
            lineNo: null,
            itemUom: group.itemUom,
            movType: "TKE",
            itemBatch: getConfigValue("BATCH_NO") === "Yes" ? itemBatchSummary : null,
            itemBatchCost: group.itemPrice || 0,
            stockIn: null,
            transPackageLineNo: null,
            docExpdate: null, // No single expiry - handled in Stktrnbatches
            loginUser: userDetails?.username || "SYSTEM",
            siteCode: userDetails?.siteCode,
          };
        });

        // Step 5: Fetch ItemOnQties to calculate correct balance quantities
        const itemRequests = stktrnsRecords.map((d) => {
          const filter = {
            where: {
              and: [
                { itemcode: d.itemcode },
                { uom: d.itemUom },
                { sitecode: stockHdrs.storeNo },
              ],
            },
          };
          const url = `Itemonqties?filter=${encodeURIComponent(JSON.stringify(filter))}`;
          return apiService
            .get(url)
            .then((resp) => ({ resp, d }))
            .catch((error) => ({ error, d }));
        });

        const itemResults = await Promise.all(itemRequests);

        // Update balance quantities based on current stock
        for (const { resp, d, error } of itemResults) {
          if (error) {
            console.error(`Itemonqties API failed for ${d.itemcode}:`, error);
            await writeInventoryLog({
              trnDocNo: d.trnDocno,
              itemCode: d.itemcode,
              loginUser: userDetails.username,
              siteCode: userDetails.siteCode,
              logMsg: `Itemonqties API failed for ${d.itemcode}: ${error.message}`,
            });
            continue;
          }

          if (resp && resp.length > 0) {
            const on = resp[0];
            // For stock take: add variance to current balance
            d.trnBalqty = (Number(on.trnBalqty || 0) + Number(d.trnQty || 0)).toString();
            d.trnBalcst = (Number(on.trnBalcst || 0) + Number(d.trnAmt || 0)).toString();
            d.itemBatchCost = (on.batchCost || d.itemBatchCost || 0).toString();
            console.log(`✅ Updated balances for ${d.itemcode}:`, {
              trnBalqty: d.trnBalqty,
              trnBalcst: d.trnBalcst
            });
          } else {
            // No existing stock - use variance as new balance
            d.trnBalqty = (Number(d.trnQty || 0)).toString();
            d.trnBalcst = (Number(d.trnAmt || 0)).toString();
            console.log(`⚠️ No existing stock for ${d.itemcode}, using variance as balance`);
          }
        }

        // Step 6: Create Stktrns records and get IDs
        let stktrnsResponse;
        try {
          stktrnsResponse = await apiService.post("Stktrns", stktrnsRecords);
          await logStktrnPost({
            trnDocNo: stktrnsRecords[0]?.trnDocno,
            loginUser: userDetails.username,
            siteCode: userDetails.siteCode,
            sent: stktrnsRecords,
            response: stktrnsResponse,
          });
          console.log("Stktrns records created successfully (including 0 variance items for audit trail)");
        } catch (err) {
          await logStktrnPost({
            trnDocNo: stktrnsRecords[0]?.trnDocno,
            loginUser: userDetails.username,
            siteCode: userDetails.siteCode,
            sent: stktrnsRecords,
            error: err,
          });
          console.error("Error creating Stktrns records:", err);
          throw err;
        }
        
        // Map response IDs to records
        // Handle both array response and single object response
        // Match by itemcode+uom for reliability (in case API returns in different order)
        const stktrnsWithIds = stktrnsRecords.map((record) => {
          let id = null;
          
          if (stktrnsResponse) {
            if (Array.isArray(stktrnsResponse)) {
              // Array response - match by itemcode and uom for reliability
              const matchingResponse = stktrnsResponse.find(
                (resp) => resp.itemcode === record.itemcode && resp.itemUom === record.itemUom
              );
              if (matchingResponse && matchingResponse.id) {
                id = matchingResponse.id;
              } else {
                // Fallback to index matching if itemcode match fails
                const index = stktrnsRecords.findIndex(
                  (r) => r.itemcode === record.itemcode && r.itemUom === record.itemUom
                );
                if (stktrnsResponse[index] && stktrnsResponse[index].id) {
                  id = stktrnsResponse[index].id;
                }
              }
            } else if (stktrnsResponse.id && stktrnsResponse.itemcode === record.itemcode && stktrnsResponse.itemUom === record.itemUom) {
              // Single object response - match by itemcode and uom
              id = stktrnsResponse.id;
            }
          }
          
          return {
            ...record,
            id: id,
          };
        });

        // Step 7: Create Stktrnbatches records and update ItemBatches
        // Process each item group
        if (getConfigValue("BATCH_NO") === "Yes") {
          for (let i = 0; i < stktrnsWithIds.length; i++) {
            const stktrnRecord = stktrnsWithIds[i];
            const group = Array.from(groupedItems.values())[i];
            
            if (!stktrnRecord.id) {
              console.warn(
                `No Stktrns ID found for item ${stktrnRecord.itemcode}, skipping batch processing`
              );
              continue;
            }

            // Process each batch within this item
            for (const batch of group.batches) {
              // Debug logging for batch processing
              console.log(`🔍 Processing batch for Item ${group.trimmedItemCode}:`, {
                batchNo: batch.batchNo || "(empty - No Batch)",
                countedQty: batch.countedQty,
                systemQty: batch.systemQty,
                variance: batch.variance,
                hasVariance: batch.hasVariance,
                expDate: batch.expDate
              });

              // 6a. Create Stktrnbatches record for ALL batches (including 0 variance for audit trail)
              const batchNoForStktrnbatches = batch.batchNo || "No Batch"; // Use "No Batch" for empty (like stock adjustment)
              const stktrnbatchesPayload = {
                batchNo: batchNoForStktrnbatches,
                stkTrnId: stktrnRecord.id,
                batchQty: batch.variance || 0, // Can be 0 for audit trail
              };

              try {
                await apiService.post("Stktrnbatches", stktrnbatchesPayload);
                console.log(
                  `✅ Created Stktrnbatches for batch ${batchNoForStktrnbatches} - variance: ${batch.variance || 0} ${batch.hasVariance ? "(has variance)" : "(audit trail only)"}`
                );
              } catch (error) {
                console.error(`❌ Error creating Stktrnbatches for batch ${batchNoForStktrnbatches}:`, error);
                // Continue processing other batches even if one fails
              }

              // 6b. Update ItemBatches - ONLY for batches with variance
              // Skip ItemBatches update if no variance (to avoid unnecessary updates)
              const shouldUpdate = batch.hasVariance && Math.abs(batch.variance) >= 0.01;
              console.log(`🔍 ItemBatches update check for batch ${batchNoForStktrnbatches}:`, {
                hasVariance: batch.hasVariance,
                variance: batch.variance,
                absVariance: Math.abs(batch.variance),
                shouldUpdate: shouldUpdate
              });

              if (!shouldUpdate) {
                console.log(
                  `⏭️ Skipping ItemBatches update for batch ${batchNoForStktrnbatches} - no variance (variance: ${batch.variance}, hasVariance: ${batch.hasVariance})`
                );
                continue; // Skip ItemBatches update, but Stktrnbatches already created above
              }

              console.log(`✅ Processing ItemBatches update for batch ${batchNoForStktrnbatches} with variance ${batch.variance}`);

              // Normalize expiry date for matching
              const normalizedExpDate = normalizeExpDate(batch.expDate);

              // Check if this specific batch exists in ItemBatches
              // IMPORTANT: Do NOT include expDate in filter when it's null
              // Backend converts null to "1900-01-01", which prevents matching existing NULL expDate records
              const batchCheckFilter = {
                where: {
                  and: [
                    { itemCode: group.trimmedItemCode },
                    { siteCode: userDetails.siteCode },
                    { uom: group.itemUom },
                    batch.batchNo
                      ? { batchNo: batch.batchNo }
                      : { or: [{ batchNo: "" }, { batchNo: null }] },
                  ],
                },
              };

              try {
                const existingBatchCheck = await apiService.get(
                  `ItemBatches?filter=${encodeURIComponent(JSON.stringify(batchCheckFilter))}`
                );
                const existingBatch = pickItemBatch(existingBatchCheck, {
                  batchNo: batch.batchNo || "",
                  expDate: normalizedExpDate,
                });

                if (existingBatch) {
                  const storedExpDate = storedExpiryDay(existingBatch);
                  const batchUpdate = {
                    itemcode: group.trimmedItemCode,
                    sitecode: userDetails.siteCode,
                    uom: group.itemUom,
                    qty: Number(batch.variance),
                    batchcost: 0,
                    batchno: batch.batchNo || "",
                    ...(storedExpDate && getConfigValue('EXPIRY_DATE') === "Yes"
                      ? { expDate: storedExpDate }
                      : {}),
                  };

                  console.log(`🔍 ItemBatches update payload for batch ${batch.batchNo || "No Batch"}:`, batchUpdate);
                  
                  await apiService
                    .post("ItemBatches/updateqty", batchUpdate)
                    .then(async (updated) => {
                      await writeInventoryLog({
                        trnDocNo: stktrnRecord.trnDocno,
                        itemCode: stktrnRecord.itemcode,
                        loginUser: userDetails.username,
                        siteCode: userDetails.siteCode,
                        logMsg: batchExchangeMessage(batchUpdate, updated, null),
                      });
                      console.log(
                        `✅ Updated ItemBatches for item ${group.trimmedItemCode}, batch ${batch.batchNo || "No Batch"} with variance ${batch.variance}`
                      );
                    })
                    .catch(async (err) => {
                      await writeInventoryLog({
                        trnDocNo: stktrnRecord.trnDocno,
                        itemCode: stktrnRecord.itemcode,
                        loginUser: userDetails.username,
                        siteCode: userDetails.siteCode,
                        logMsg: batchExchangeMessage(batchUpdate, null, err),
                      });
                      console.error(
                        `❌ Failed to update ItemBatches for item ${group.trimmedItemCode}, batch ${batch.batchNo || "No Batch"}:`,
                        err
                      );
                      throw err; // Re-throw to be caught by outer try-catch
                    });
                } else if (stockTakeQtyIsZero(batch.countedQty)) {
                  console.log(
                    `Skipping ItemBatches create for batch ${batchNoForStktrnbatches} - counted quantity is 0 and no batch row exists`
                  );
                } else {
                  // Batch doesn't exist - create new batch entry
                  const newBatch = {
                    itemCode: group.trimmedItemCode, // camelCase for create
                    siteCode: userDetails.siteCode,
                    uom: group.itemUom,
                    qty: Number(batch.countedQty), // Use counted quantity as new batch qty
                    batchCost: Number(group.itemPrice * batch.countedQty),
                    batchNo: batch.batchNo || "",
                    ...(normalizedExpDate && getConfigValue('EXPIRY_DATE') === "Yes" 
                      ? { expDate: normalizedExpDate } 
                      : {}),
                  };

                  console.log(`🔍 ItemBatches create payload for batch ${batch.batchNo || "No Batch"}:`, newBatch);

                  await apiService
                    .post("ItemBatches", newBatch)
                    .then(() => {
                      console.log(
                        `✅ Created new ItemBatches entry for item ${group.trimmedItemCode}, batch ${batch.batchNo || "No Batch"}`
                      );
                    })
                    .catch((err) => {
                      console.error(
                        `❌ Failed to create ItemBatches for item ${group.trimmedItemCode}, batch ${batch.batchNo || "No Batch"}:`,
                        err
                      );
                      throw err; // Re-throw to be caught by outer try-catch
                    });
                }
              } catch (err) {
                console.error(
                  `Failed to update/create ItemBatches for item ${group.trimmedItemCode}, batch ${batch.batchNo || "No Batch"}:`,
                  err
                );
                // Log error but continue with other batches
              }
            }
          }
        }

        // Step 8: Handle non-batch items (when BATCH_NO is disabled)
        if (getConfigValue('BATCH_NO') !== "Yes") {
          const groupedValues = Array.from(groupedItems.values());
          for (let i = 0; i < stktrnsWithIds.length; i++) {
            const stktrnRecord = stktrnsWithIds[i];
            const group = groupedValues[i];
            
            if (group && group.hasAnyVariance) {
              // Only update ItemBatches if there's variance
              try {
                await applyNoBatchQtyChange({
                  itemCode: group.trimmedItemCode,
                  siteCode: userDetails.siteCode,
                  uom: group.itemUom,
                  qtyDelta: Number(stktrnRecord.trnQty),
                  expDate:
                    getConfigValue("EXPIRY_DATE") === "Yes"
                      ? stktrnRecord.docExpdate
                      : null,
                  audit: {
                    trnDocNo: stktrnRecord.trnDocno,
                    itemCode: stktrnRecord.itemcode,
                    loginUser: userDetails.username,
                    siteCode: userDetails.siteCode,
                  },
                });
                console.log(`Updated ItemBatches (no batch) for item ${group.trimmedItemCode}`);
              } catch (err) {
                console.error(`Failed to update ItemBatches for item ${group.trimmedItemCode}:`, err);
              }
            } else if (group) {
              console.log(`Skipping ItemBatches update for item ${group.trimmedItemCode} - no variance (audit trail only)`);
            }
          }
        }
      } else {
        console.log("Stktrns already exist for this document - skipping to avoid duplicates");
        await writeInventoryLog({
          trnDocNo: stockHdrs.docNo,
          loginUser: userDetails.username,
          siteCode: userDetails.siteCode,
          logMsg: "stktrn already exists",
        });
      }

      console.log("Stock quantities and batches updated successfully");
      return true;
    } catch (error) {
      console.error("Error updating stock quantities and batches:", error);
      throw error;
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
             }
           : item
       )
     );
   };

  const handleSearch = (e) => {
    const value = e.target.value;
    setSearchValue(value); // Update the search value state
    
    // Reset pagination when search changes (both Step 1 and Step 2)
    // In Step 2, search filters selected items only (via filteredStockTakeItems)
    // Do NOT reset workflow - let search filter work in current step
    setItemFilter((prev) => ({
      ...prev,
      skip: 0,
    }));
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

  const validateForm = (hdrs = stockHdrs, cart = cartData, type = "save") => {
    const errors = [];

    // Document Header Validations
    // if (!stockHdrs.docNo) {
    //   errors.push("Document number is required");
    // }
    console.log(hdrs, "hdrs");

    if (!hdrs.docDate) {
      errors.push("Document date is required");
    }

    // Additional validation for submission
    if (type === "submit") {
      // A blank count is stored as pending with docQty 0. A typed 0 is a real count.
      cart.forEach((item, index) => {
        if (isPendingSavedLine(item)) {
          errors.push(
            `Enter a counted quantity for item ${index + 1} (${item.itemcode}). Use 0 if the shelf is empty.`
          );
          return;
        }
        if (item.docQty == null || item.docQty === "" || Number.isNaN(Number(item.docQty))) {
          errors.push(
            `Counted quantity is required for item ${index + 1} (${item.itemcode})`
          );
        }
      });
    }

    // Cart Validation
    if (cart.length === 0) {
      errors.push("Cart shouldn't be empty");
    }

    // Batch and Expiry Date Validation - Removed for Stock Take
    // Stock Take is a counting/verification process, not a receiving process
    // Batch and expiry date are not required for stock take operations
    // The system will use existing batch/expiry information from inventory if needed

    // Show errors if any
    if (errors.length > 0) {
      // Show first error in toast
      toast.error(errors[0], {
        duration: 3000,
      });

      // Show all errors in an alert dialog
      setValidationErrors(errors);
      setShowValidationDialog(true);
      return false;
    }

    return true;
  };

  const handleDateChange = (e, type) => {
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

     const handleEditSubmit = useCallback(() => {
     if (!editData.docQty) {
       toast.error("Quantity is required");
       return;
     }

     if (!validateQtyForItemOrToast(editData.docQty, editData, { toast })) {
       return;
     }
 
     const updatedItem = {
       ...editData,
       docQty: Number(editData.docQty),
       // Keep existing price and amount values
       docPrice: roundMoney(editData.docPrice || 0),
       docAmt: roundMoney(Number(editData.docQty) * Number(editData.docPrice || 0)),
     };

    setCartData((prev) =>
      prev.map((item, index) => (index === editingIndex ? updatedItem : item))
    );

    setShowEditDialog(false);
    setEditData(null);
    setEditingIndex(null);
    toast.success("Item updated successfully");
  }, [editData, editingIndex]);

     const editPopup = (item, index) => {
     setEditData({
       ...item,
       docQty: Number(item.docQty) || 0,
       docExpdate: getConfigValue('EXPIRY_DATE') === "Yes" ? (item.docExpdate || "") : "",
       itemRemark: item.itemRemark || "",
       ...(getConfigValue('BATCH_NO') === "Yes" && {
         docBatchNo: item.docBatchNo || "",
       }),
     });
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
        i === index ? { ...stockItem, Qty: "" } : stockItem
      )
    );
  };

     const addToCart = (index, item) => {
     if (isEmptyOrInvalidQty(item.Qty)) {
       toast.error("Please enter a valid quantity");
       return;
     }

     if (!validateQtyForItemOrToast(item.Qty, item, { toast })) {
       return;
     }
 
     // Amount calculation kept for backend processing but not displayed
     const amount = roundMoney(parseQtyNumber(item.Qty) * Number(item.Price));

         const newCartItem = {
       id: cartData.length + 1,
       // docAmt kept for backend processing but not displayed
       docAmt: amount,
       docNo: stockHdrs.docNo,
       movCode: "TKE",
       movType: "TKE",
       docLineno: null,
       itemcode: item.stockCode,
       itemdesc: item.stockName,
       docQty: parseQtyNumber(item.Qty), // Counted quantity
       docFocqty: 0,
       docTtlqty: Number(item.quantity), // System Quantity (what system shows)
       docPrice: roundMoney(item.Price),
       docPdisc: 0,
       docDisc: 0,
       recQty1: 0,
       postedQty: 0,
       cancelQty: 0,
       createUser: userDetails?.username || "SYSTEM",
        docUom: item.uom || "",
        allowDecimalQty: item.allowDecimalQty ?? false,
        docExpdate: getConfigValue('EXPIRY_DATE') === "Yes" ? (item.expiryDate || "") : "",
       itmBrand: item.brandCode,
       itmRange: item.rangeCode,
       itmBrandDesc: item.brand,
       itmRangeDesc: item.range || "",
       DOCUOMDesc: item.uomDescription,
       itemRemark: "",
       docMdisc: 0,
       recTtl: 0,
       ...(getConfigValue('BATCH_NO') === "Yes" && {
         docBatchNo: item.batchNo || "",
       }),
     };

    const existingItemIndex = cartData.findIndex((cartItem) =>
      matchesCartStockLine(cartItem, item)
    );

    if (existingItemIndex !== -1) {
      setPendingCartItem({ newCartItem, index });
      setShowConfirmDialog(true);
      return;
    }

    addItemToCart(newCartItem, index);
  };

  const syncSavedStockTakeLines = async (savedDocNo) => {
    const response = await apiService.get(
      `StkMovdocDtls${buildFilterQuery({ where: { docNo: savedDocNo } })}`
    );
    const lines = Array.isArray(response) ? response : [];
    setCartItems(lines);
    setCartData(lines);
    setStockTakeItems((prev) =>
      prev.map((row) => {
        const match = lines.find((line) => matchesCartStockLine(line, row));
        if (!match?.docId) return row;
        return { ...row, docId: match.docId };
      })
    );
    return lines;
  };

  const onSubmit = async (e, type) => {
    e?.preventDefault();
    console.log(stockHdrs, "stockHdrs");
    console.log(cartData, "cartData");
    
    // Step 2 saves every selected row. Post also requires a quantity on each row.
    let preparedCartData = null;
    if (workflowStep === 2) {
      preparedCartData = prepareCartDataFromConfirmedItems(type === "submit");
      if (!preparedCartData) {
        return; // Validation failed
      }
    }
    
    // Set loading states based on action type
    if (type === "save") {
      setSaveLoading(true);
    } else if (type === "submit") {
      setPostLoading(true);
    }
  
    try {
      let docNo;
      let controlData;
      let hdr = stockHdrs;
      // Use prepared cartData if available (from Step 2), otherwise use existing cartData
      let details = preparedCartData || cartData;
      const knownDocNo = persistedDocNoRef.current || urlDocNo || null;
  
      // Get new docNo for both new creations and direct submissions
      if ((type === "save" || type === "submit") && !knownDocNo) {
        const result = await getDocNo();
        console.log(result, "redd");
        if (!result) {
          setSaveLoading(false);
          setPostLoading(false);
          return;
        }
        docNo = result.docNo;
        controlData = result.controlData;
  
        // Update states with new docNo
        hdr = { ...stockHdrs, docNo, docStatus: stockHdrs.docStatus ?? 0 };
        // Map details to include docNo (use preparedCartData if available)
        details = details.map((item, index) => ({
          ...item,
          docNo,
          id: index + 1, // Use sequential index + 1 for new items
        }));
        console.log(details, "details");
        setStockHdrs(hdr);
        setCartData(details);
        setControlData(controlData);
  
        // Move validation here after docNo is set
        if (!validateForm(hdr, details, type)) {
          setSaveLoading(false);
          setPostLoading(false);
          return;
        }
      } else {
        // Use existing docNo for updates and submissions
        docNo = knownDocNo || stockHdrs.docNo;
  
        // Validate for updates and submissions
        if (!validateForm(hdr, details, type)) {
          setSaveLoading(false);
          setPostLoading(false);
          return;
        }
      }
  
      console.log("Form is valid, proceeding with submission.");
      const totalCart = calculateTotals(details);
  
      let data = {
        docNo: hdr.docNo,
        movCode: "TKE",
        movType: "TKE",
        storeNo: hdr.storeNo,
        docLines: null,
        docDate: hdr.docDate,
        docStatus: type === "save" ? 0 : type === "submit" ? 1 : (hdr.docStatus || 0),
        docQty: totalCart.totalQty,
        docAmt: totalCart.totalAmt,
        docRemk1: hdr.docRemk1,
        createUser: knownDocNo
          ? hdr.createUser
          : (userDetails?.username || userDetails?.usercode || ""),
        postDate: type === "submit" ? new Date().toISOString() : "",
        createDate: knownDocNo ? hdr.createDate : new Date().toISOString(),
        staffNo: userDetails.usercode || userDetails.username,
      };
  
      if (hdr?.poId) data.poId = hdr?.poId;
  
      let message;
      console.log(type, urlDocNo, hdr?.docStatus);
  
      if (type === "save") {
        // Save functionality - status stays as Open (0)
        data.docStatus = 0;
        
        if (!knownDocNo) {
          // Creating new document - claim the number BEFORE the header insert.
          const claimedDocNo = await addNewControlNumber(controlData, docNo);
          if (claimedDocNo && claimedDocNo !== docNo) {
            console.warn(
              `[controlNo] STOCK TAKE number changed from ${docNo} to ${claimedDocNo}`
            );
            docNo = claimedDocNo;
            hdr = { ...hdr, docNo };
            data.docNo = docNo;
            details = details.map((item) => ({ ...item, docNo }));
            setCartData(details);
            setStockHdrs(hdr);
          }
          await postStockHdr(data, "create");
          persistedDocNoRef.current = docNo;
          sessionStorage.setItem(STOCK_TAKE_RESUME_KEY, docNo);
          await postStockDetails(details);
          message = "Stock Take saved successfully";
        } else {
          // Updating existing document
          await postStockHdr(data, "update");
          await postStockDetails(details);
          message = "Stock Take updated successfully";
        }
      } else if (type === "submit") {
        // Post - status changes to Posted (1)
        data.docStatus = 1;
        data.postDate = new Date().toISOString();
        data.postedBy = userDetails?.username;
  
        if (!knownDocNo) {
          // Direct post without saving first - claim the number BEFORE the
          // header insert.
          const claimedDocNo = await addNewControlNumber(controlData, docNo);
          if (claimedDocNo && claimedDocNo !== docNo) {
            console.warn(
              `[controlNo] STOCK TAKE number changed from ${docNo} to ${claimedDocNo}`
            );
            docNo = claimedDocNo;
            hdr = { ...hdr, docNo };
            data.docNo = docNo;
            details = details.map((item) => ({ ...item, docNo }));
            setCartData(details);
            setStockHdrs(hdr);
          }
          await postStockHdr(data, "create");
          persistedDocNoRef.current = docNo;
          sessionStorage.setItem(STOCK_TAKE_RESUME_KEY, docNo);
          await postStockDetails(details);
          
          // Update stock quantities when posted
          try {
            await updateStockQuantitiesAndBatches(docNo);
            console.log("Stock quantities and batches updated successfully");
          } catch (stockUpdateError) {
            console.error("Error updating stock quantities:", stockUpdateError);
            toast.warning("Stock Take posted but failed to update stock quantities");
          }

          // Stock Take posting already updates stock via TKE; no auto ADJ to avoid double adjustment
          message = "Stock Take posted successfully";
        } else {
          // Update existing document to posted status
          const updateResponse = await postStockHdr(data, "update");
          await postStockDetails(details);
          
          // Check if update was successful
          if (updateResponse && updateResponse.count === 1) {
            // Update stock quantities when posted
            try {
              await updateStockQuantitiesAndBatches(docNo);
              console.log("Stock quantities and batches updated successfully");
            } catch (stockUpdateError) {
              console.error("Error updating stock quantities:", stockUpdateError);
              toast.warning("Stock Take posted but failed to update stock quantities");
            }

            // Stock Take posting already updates stock via TKE; no auto ADJ to avoid double adjustment
            message = "Stock Take posted successfully";
          } else {
            throw new Error("Failed to update Stock Take status");
          }
        }
      }
  
      toast.success(message);

      if (type === "save") {
        try {
          await syncSavedStockTakeLines(docNo);
        } catch (syncError) {
          console.error("Failed to reload saved stock take lines:", syncError);
        }
        // Stay on this count. The first save moves the address to the Open document
        // so a later reload restores every selected row.
        if (!urlDocNo) {
          navigate(`/stock-take/edit/${encodeURIComponent(docNo)}`, {
            replace: true,
          });
        }
      } else {
        sessionStorage.removeItem(STOCK_TAKE_RESUME_KEY);
        navigate("/stock-take?tab=all");
      }
    } catch (error) {
      console.error("Submit error:", error);
      toast.error("Failed to process Stock Take");
      const recoveryDocNo = persistedDocNoRef.current || urlDocNo;
      if (recoveryDocNo) {
        try {
          await syncSavedStockTakeLines(recoveryDocNo);
        } catch (syncError) {
          console.error("Failed to recover saved stock take lines:", syncError);
        }
      }
    } finally {
      // Always reset loading states
      setSaveLoading(false);
      setPostLoading(false);
    }
  };

  const handlePageChange = (newPage) => {
    console.log(newPage, "newPage");
    const newLimit = itemFilter.limit;
    const newSkip = (newPage - 1) * newLimit;
    setItemFilter({
      ...itemFilter,
      skip: newSkip,
    });
  };

  const navigateTo = (path) => {
    navigate(path);
  };

  // Print handler for stock take list
  const handlePrintStockTakeList = (printAll = false) => {
    // Get items to print - either selected or all
    const itemsToPrint = printAll
      ? stockList.filter((item) => item.isActive === "True")
      : stockList.filter(
          (item) =>
            item.isActive === "True" && selectedItems.has(getStockTakeListKey(item))
        );

    // Use the imported print function
    printStockTakeList(itemsToPrint, userDetails, toast);
  };

  const isSubmitting = saveLoading || postLoading;
  const hasUncountedItems = stockTakeItems.some((item) =>
    isBlankCountedQty(item.countedQty)
  );
  const showActionButtons =
    (workflowStep === 2 &&
      (!stockHdrs.docNo ||
        stockHdrs.docStatus === 0 ||
        stockHdrs.docStatus === "0")) ||
    isSubmitting;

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
            <div>
              <h1 className="text-2xl font-semibold text-gray-800">
                {!stockHdrs.docNo
                  ? "Add Stock Take"
                  : stockHdrs.docStatus === 0
                  ? "Open Stock Take"
                  : stockHdrs.docStatus === 1
                  ? "Posted Stock Take"
                  : isVoidDocStatus(stockHdrs.docStatus)
                  ? "Void Stock Take"
                  : "Stock Take"}
              </h1>
              {/* Progress Indicator */}
              {(!stockHdrs.docNo || stockHdrs.docStatus === 0) && (
                <div className="flex items-center gap-2 mt-2">
                  <div
                    className={`h-2 w-24 rounded ${
                      workflowStep >= 1 ? "bg-blue-600" : "bg-gray-300"
                    }`}
                  />
                  <div
                    className={`h-2 w-24 rounded ${
                      workflowStep >= 2 ? "bg-blue-600" : "bg-gray-300"
                    }`}
                  />
                  <span className="text-sm text-gray-600 ml-2">
                    Step {workflowStep} of 2
                  </span>
                </div>
              )}
            </div>
            <div className="flex gap-4">
              <Button
                variant="outline"
                className="cursor-pointer hover:bg-gray-50 transition-colors duration-150 px-6"
                onClick={() => navigateTo("/stock-take?tab=all")}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <ReverseDocumentButton
                header={stockHdrs}
                listPath="/stock-take?tab=all"
              />
               
              {/* Save and Post buttons - show only in Step 2 when creating new or when status is Open */}
              {showActionButtons && (
                  <>
                    <Button
                      onClick={(e) => {
                        onSubmit(e, "save");
                      }}
                      disabled={isSubmitting || stockTakeItems.length === 0}
                      className="cursor-pointer hover:bg-blue-600 transition-colors duration-150"
                    >
                      {saveLoading ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Saving...
                        </>
                      ) : (
                        "Save"
                      )}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={(e) => {
                        onSubmit(e, "submit");
                      }}
                      disabled={
                        isSubmitting ||
                        stockTakeItems.length === 0 ||
                        hasUncountedItems
                      }
                      title={
                        hasUncountedItems
                          ? "Enter a quantity for every item before posting. Use 0 if the shelf is empty."
                          : undefined
                      }
                      className="cursor-pointer hover:bg-green-600 hover:text-white transition-colors duration-150"
                    >
                      {postLoading ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Posting...
                        </>
                      ) : (
                        "Post"
                      )}
                    </Button>
                  </>
                )}
            </div>
          </div>

          {/* Header Card */}
          <Card>
            <CardContent className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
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

                {/* Second Column */}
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
                      disabled={urlStatus == 7}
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
              </div>
            </CardContent>
          </Card>

          {/* Tabs Section */}
          <Tabs
            defaultValue="detail"
            className="w-full"
            // onValueChange={setActiveTab}
          >
            <TabsList className="grid w-full grid-cols-1 lg:w-[200px]">
              <TabsTrigger value="detail">Details</TabsTrigger>
            </TabsList>

            <TabsContent value="detail" className="space-y-4">
              {(!stockHdrs.docNo || stockHdrs.docStatus === 0) && (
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
                    <div className="flex items-center   gap-4 mb-6">
                      <div className="flex-1 max-w-[430px]">
                        <Input
                          placeholder="Search items..."
                          value={searchValue}
                          onChange={handleSearch}
                        />
                      </div>

                      <div className="flex-1 mt-2">
                        <MultiSelect
                          options={brandOption}
                          selected={tempFilters.brand}
                          onChange={(selected) => {
                            setTempFilters((prev) => ({
                              ...prev,
                              brand: selected,
                            }));
                          }}
                          placeholder="Filter by brand..."
                        />
                      </div>

                      <div className="flex-1 mt-2">
                        <MultiSelect
                          options={rangeOptions}
                          selected={tempFilters.range}
                          onChange={(selected) => {
                            setTempFilters((prev) => ({
                              ...prev,
                              range: selected,
                            }));
                          }}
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

                      {/* Existing checkboxes */}
                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id="retail"
                          className="w-5 h-5"
                          checked={itemFilter.whereArray.department.includes(
                            "RETAIL PRODUCT"
                          )}
                          onCheckedChange={(checked) => {
                            console.log(checked);
                            setItemFilter((prev) => ({
                              ...prev,
                              whereArray: {
                                ...prev.whereArray,
                                department: checked
                                  ? [
                                      ...prev.whereArray.department,
                                      "RETAIL PRODUCT",
                                    ]
                                  : prev.whereArray.department.filter(
                                      (d) => d !== "RETAIL PRODUCT"
                                    ),
                              },
                              skip: 0,
                            }));
                            // Reset workflow to Step 1 when department filter changes
                            if (workflowStep > 1) {
                              setWorkflowStep(1);
                              setStockTakeItems([]);
                              setSelectedItems(new Set());
                            }
                          }}
                        />
                        <label htmlFor="retail" className="text-sm">
                          Retail Product
                        </label>
                      </div>

                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id="salon"
                          className="w-5 h-5"
                          checked={itemFilter.whereArray.department.includes(
                            "SALON PRODUCT"
                          )}
                          onCheckedChange={(checked) => {
                            setItemFilter((prev) => ({
                              ...prev,
                              whereArray: {
                                ...prev.whereArray,
                                department: checked
                                  ? [
                                      ...prev.whereArray.department,
                                      "SALON PRODUCT",
                                    ]
                                  : prev.whereArray.department.filter(
                                      (d) => d !== "SALON PRODUCT"
                                    ),
                              },
                              skip: 0,
                            }));
                            // Reset workflow to Step 1 when department filter changes
                            if (workflowStep > 1) {
                              setWorkflowStep(1);
                              setStockTakeItems([]);
                              setSelectedItems(new Set());
                            }
                          }}
                        />
                        <label htmlFor="salon" className="text-sm">
                          Salon Product
                        </label>
                      </div>
                    </div>

                    {/* Step 1: View Items (Read-Only) */}
                    {workflowStep === 1 && (
                      <>
                        <div className="mb-4 flex items-center justify-between">
                          <div>
                            <h3 className="text-lg font-semibold">
                              Step 1: View Stock Items
                            </h3>
                            <p className="text-sm text-gray-600 mt-1">
                              Select items for stock take
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="text-sm text-gray-600">
                              Selected: {selectedItems.size} / {activeStockItems.length}
                            </div>
                            <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                              <Checkbox
                                checked={allItemsSelected}
                                onCheckedChange={handleSelectAllItems}
                                disabled={activeStockItems.length === 0}
                                aria-label="Select all items"
                              />
                              Select all items
                            </label>
                            
                            {/* Print buttons */}
                            <div className="flex gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => downloadStockTakeTemplate(getConfigValue("BATCH_NO") === "Yes")}
                                className="flex items-center gap-2"
                              >
                                <Download className="w-4 h-4" />
                                Download template
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={excelBusy || loading}
                                onClick={() => excelInputRef.current?.click()}
                                className="flex items-center gap-2"
                              >
                                {excelBusy ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Upload className="w-4 h-4" />
                                )}
                                Import Excel
                              </Button>
                              <input
                                ref={excelInputRef}
                                type="file"
                                accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                                className="hidden"
                                onChange={(event) => {
                                  const file = event.target.files?.[0];
                                  if (file) runExcelImport(file);
                                }}
                              />
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handlePrintStockTakeList(false)}
                                disabled={selectedItems.size === 0}
                                className="flex items-center gap-2"
                              >
                                <Printer className="w-4 h-4" />
                                Print Selected ({selectedItems.size})
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handlePrintStockTakeList(true)}
                                disabled={stockList.filter(item => item.isActive === "True").length === 0}
                                className="flex items-center gap-2"
                              >
                                <Printer className="w-4 h-4" />
                                Print All
                              </Button>
                            </div>
                          </div>
                        </div>
                        <div className="rounded-md border shadow-sm">
                          <Table>
                            <TableHeader className="bg-gray-50">
                              <TableRow>
                                <TableHead className="w-12">
                                  <Checkbox
                                    checked={pageAllSelected}
                                    onCheckedChange={handleSelectPage}
                                    aria-label="Select all items on this page"
                                    title="Select this page"
                                  />
                                </TableHead>
                                <TableHead
                                  className={`font-semibold ${
                                    true ? "cursor-pointer hover:bg-gray-100" : ""
                                  }`}
                                  onClick={() => handleSort("stockCode")}
                                >
                                  Item Code{" "}
                                  {sortConfig?.key === "stockCode" ? (
                                    sortConfig.direction === "asc" ? "↑" : "↓"
                                  ) : (
                                    "↕"
                                  )}
                                </TableHead>
                                <TableHead
                                  className={
                                    true ? "cursor-pointer hover:bg-gray-100" : ""
                                  }
                                  onClick={() => handleSort("stockName")}
                                >
                                  Description{" "}
                                  {sortConfig?.key === "stockName" ? (
                                    sortConfig.direction === "asc" ? "↑" : "↓"
                                  ) : (
                                    "↕"
                                  )}
                                </TableHead>
                                <TableHead>UOM</TableHead>
                                <TableHead
                                  className={
                                    true ? "cursor-pointer hover:bg-gray-100" : ""
                                  }
                                  onClick={() => handleSort("Brand")}
                                >
                                  Brand{" "}
                                  {sortConfig?.key === "Brand" ? (
                                    sortConfig.direction === "asc" ? "↑" : "↓"
                                  ) : (
                                    "↕"
                                  )}
                                </TableHead>
                                <TableHead>Link Code</TableHead>
                                <TableHead>Bar Code</TableHead>
                                <TableHead
                                  className={
                                    true ? "cursor-pointer hover:bg-gray-100" : ""
                                  }
                                  onClick={() => handleSort("Range")}
                                >
                                  Range{" "}
                                  {sortConfig?.key === "Range" ? (
                                    sortConfig.direction === "asc" ? "↑" : "↓"
                                  ) : (
                                    "↕"
                                  )}
                                </TableHead>
                                <TableHead>On Hand Qty</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {loading ? (
                                <TableSpinner colSpan={9} message="Loading..." />
                              ) : stockList.length === 0 ? (
                                <TableRow>
                                  <TableCell colSpan={9} className="text-center py-10">
                                    <div className="flex flex-col items-center gap-2 text-gray-500">
                                      <FileText size={40} />
                                      <p>No items Found</p>
                                    </div>
                                  </TableCell>
                                </TableRow>
                              ) : (
                                stockList
                                  .filter((ite) => ite.isActive === "True")
                                  .slice(
                                    itemFilter.skip,
                                    itemFilter.skip + itemFilter.limit
                                  )
                                  .map((item, index) => (
                                    <TableRow
                                      key={getStockTakeListKey(item)}
                                      className="hover:bg-gray-50 transition-colors duration-150"
                                    >
                                      <TableCell>
                                        <Checkbox
                                          checked={selectedItems.has(getStockTakeListKey(item))}
                                          onCheckedChange={(checked) =>
                                            handleItemSelection(item, checked)
                                          }
                                        />
                                      </TableCell>
                                      <TableCell className="font-medium">
                                        {item.stockCode || "-"}
                                      </TableCell>
                                      <TableCell className="max-w-[200px] whitespace-normal break-words">
                                        {item.stockName || "-"}
                                      </TableCell>
                                      <TableCell>
                                        {item.uomDescription || item.itemUom || "-"}
                                      </TableCell>
                                      <TableCell>{item.Brand || item.brand || "-"}</TableCell>
                                      <TableCell>{item.linkCode || "-"}</TableCell>
                                      <TableCell>
                                        {item.barCode || item.brandCode || "-"}
                                      </TableCell>
                                      <TableCell>{item.Range || item.range || "-"}</TableCell>
                                      <TableCell className="font-medium">
                                        {item.quantity || 0}
                                      </TableCell>
                                    </TableRow>
                                  ))
                              )}
                            </TableBody>
                          </Table>
                        </div>
                        <Pagination
                          currentPage={
                            Math.ceil(itemFilter.skip / itemFilter.limit) + 1
                          }
                          totalPages={Math.ceil(itemTotal / itemFilter.limit)}
                          onPageChange={handlePageChange}
                        />
                        <div className="flex justify-end mt-4">
                          <Button
                            onClick={handleNextToQuantityEntry}
                            disabled={selectedItems.size === 0 || loading || saveLoading || postLoading}
                            className="bg-blue-950 text-white hover:bg-blue-700"
                          >
                            Next
                          </Button>
                        </div>
                      </>
                    )}

                    {/* Step 2: Enter Quantities */}
                    {workflowStep === 2 && (
                      <>
                        <div className="mb-4 flex items-center justify-between">
                          <h3 className="text-lg font-semibold">
                            Step 2: Enter Quantities
                          </h3>
                          <div className="text-sm text-gray-600">
                            Entered:{" "}
                            {
                              stockTakeItems.filter(
                                (item) => !isBlankCountedQty(item.countedQty)
                              ).length
                            }{" "}
                            / {stockTakeItems.length}
                          </div>
                        </div>
                        <div className="rounded-md border shadow-sm">
                          <Table>
                            <TableHeader className="bg-gray-50">
                              <TableRow>
                                <TableHead>Item Code</TableHead>
                                <TableHead>Description</TableHead>
                                <TableHead>UOM</TableHead>
                                <TableHead className="font-semibold">
                                  Qty Entry
                                </TableHead>
                                <TableHead>Current On Hand Qty</TableHead>
                                <TableHead className="font-semibold">
                                  Difference
                                </TableHead>
                                {getConfigValue("BATCH_NO") === "Yes" && (
                                  <TableHead>Batch</TableHead>
                                )}
                                <TableHead>Remarks</TableHead>
                                <TableHead>Actions</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {loading ? (
                                <TableSpinner colSpan={getConfigValue("BATCH_NO") === "Yes" ? 9 : 8} message="Loading..." />
                              ) : stockTakeItems.length === 0 ? (
                                <TableRow>
                                  <TableCell
                                    colSpan={getConfigValue("BATCH_NO") === "Yes" ? 9 : 8}
                                    className="text-center py-10"
                                  >
                                    <div className="flex flex-col items-center gap-2 text-gray-500">
                                      <FileText size={40} />
                                      <p>No items selected. Please go back and select items.</p>
                                    </div>
                                  </TableCell>
                                </TableRow>
                              ) : filteredStockTakeItems.length === 0 ? (
                                <TableRow>
                                  <TableCell
                                    colSpan={getConfigValue("BATCH_NO") === "Yes" ? 9 : 8}
                                    className="text-center py-10"
                                  >
                                    <div className="flex flex-col items-center gap-2 text-gray-500">
                                      <FileText size={40} />
                                      <p>No items match the search.</p>
                                    </div>
                                  </TableCell>
                                </TableRow>
                              ) : (
                                filteredStockTakeItems
                                  .slice(
                                    itemFilter.skip,
                                    itemFilter.skip + itemFilter.limit
                                  )
                                  .map((item, index) => {
                                    // Find original index in stockTakeItems array by stockCode
                                    const actualIndex = findStockLineIndex(
                                      stockTakeItems,
                                      item
                                    );
                                    const blankCount = isBlankCountedQty(item.countedQty);
                                    const variance = blankCount ? null : item.variance || 0;
                                    const varianceStyle =
                                      variance > 0
                                        ? "text-green-600"
                                        : variance < 0
                                        ? "text-red-600"
                                        : "text-gray-600";
                                    return (
                                      <TableRow
                                        key={getStockLineKey(item)}
                                        className={
                                          !blankCount && variance !== 0
                                            ? "bg-yellow-50"
                                            : "hover:bg-gray-50"
                                        }
                                      >
                                        <TableCell className="font-medium">
                                          {item.stockCode || "-"}
                                        </TableCell>
                                        <TableCell className="max-w-[200px] whitespace-normal break-words">
                                          {item.stockName || "-"}
                                        </TableCell>
                                        <TableCell>
                                          {item.uomDescription ||
                                            item.itemUom ||
                                            "-"}
                                        </TableCell>
                                        <TableCell>
                                          <QtyInput
                                            item={item}
                                            className="w-20 text-right"
                                            value={displayCountedQty(item.countedQty)}
                                            onChange={(e) =>
                                              handleCountedQtyChange(
                                                actualIndex,
                                                e.target.value
                                              )
                                            }
                                            min="0"
                                            disabled={!canEdit()}
                                          />
                                        </TableCell>
                                        <TableCell className="font-medium">
                                          {item.onHandQty || 0}
                                        </TableCell>
                                        <TableCell
                                          className={`font-semibold ${varianceStyle}`}
                                        >
                                          {blankCount || variance == null
                                            ? ""
                                            : `${variance > 0 ? "+" : ""}${Number(variance).toFixed(2)}`}
                                        </TableCell>
                                        {getConfigValue("BATCH_NO") === "Yes" && (
                                          <TableCell>
                                            <Button
                                              variant="outline"
                                              size="sm"
                                              onClick={() => handleOpenBatchDialog(item, actualIndex)}
                                              disabled={!canEdit() || isBlankCountedQty(item.countedQty)}
                                              className="w-full"
                                              title="Mandatory"
                                            >
                                              <Package className="w-4 h-4 mr-1" />
                                              {item.hasBatchBreakdown ? "Edit Batch" : "Select Batch"}{" "}
                                              <span className="text-red-500">*</span>
                                            </Button>
                                            {item.hasBatchBreakdown && item.batchBreakdown && (
                                              <div className="text-xs text-gray-600 mt-1">
                                                {item.batchBreakdown.length} batch(es)
                                              </div>
                                            )}
                                          </TableCell>
                                        )}
                                        <TableCell>
                                          <Input
                                            className="w-32"
                                            value={item.remarks || ""}
                                            onChange={(e) => {
                                              setStockTakeItems((prev) => {
                                                const updated = [...prev];
                                                updated[actualIndex] = {
                                                  ...updated[actualIndex],
                                                  remarks: e.target.value,
                                                };
                                                return updated;
                                              });
                                            }}
                                            placeholder="Remarks"
                                            disabled={!canEdit()}
                                          />
                                        </TableCell>
                                        <TableCell>
                                          <Button
                                            variant="ghost"
                                            size="icon"
                                            onClick={() => handleRemoveItem(actualIndex)}
                                            disabled={!canEdit()}
                                            className="cursor-pointer hover:bg-red-50 hover:text-red-600 transition-colors duration-150"
                                            title="Remove item"
                                          >
                                            <Trash2 className="h-4 w-4" />
                                          </Button>
                                        </TableCell>
                                      </TableRow>
                                    );
                                  })
                              )}
                            </TableBody>
                          </Table>
                        </div>
                        <Pagination
                          currentPage={
                            Math.ceil(itemFilter.skip / itemFilter.limit) + 1
                          }
                          totalPages={Math.ceil(
                            filteredStockTakeItems.length / itemFilter.limit
                          )}
                          onPageChange={handlePageChange}
                        />
                        <div className="flex justify-end mt-4">
                          <Button
                            variant="outline"
                            onClick={handleBackToPreviousStep}
                            disabled={saveLoading || postLoading}
                          >
                            Back
                          </Button>
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              )}
            </TabsContent>
          </Tabs>

          {/* Old Selected Items table - only show when not in new workflow (for backward compatibility) */}
          {cartData.length > 0 && workflowStep !== 2 && (
            <div className="rounded-md border border-slate-200 bg-slate-50/50 shadow-sm hover:shadow-md transition-shadow duration-200 mb-15">
              <CardTitle className="text-xl px-2 py-3">
                Selected Items
              </CardTitle>
              <Table>
                <TableHeader className="bg-slate-100">
                  <TableRow className="border-b border-slate-200">
                    <TableHead className="font-semibold text-slate-700">
                      NO
                    </TableHead>
                    <TableHead className="font-semibold text-slate-700">
                      Item Code
                    </TableHead>
                                         <TableHead>Item Description</TableHead>
                     <TableHead>UOM</TableHead>
                     <TableHead>System Qty</TableHead>
                     <TableHead>Counted Qty</TableHead>
                     <TableHead className="font-semibold text-slate-700">
                       Variance
                     </TableHead>
                    {getConfigValue('BATCH_NO') === "Yes" && (
                      <TableHead>Batch Details</TableHead>
                    )}
                    <TableHead>Remarks</TableHead>
                    {(!stockHdrs.docNo || stockHdrs.docStatus === 0) && (
                      <TableHead>Action</TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                                     {loading ? (
                     <TableSpinner
                       colSpan={getConfigValue('BATCH_NO') === "Yes" ? 9 : 8}
                     />
                   ) : cartData.length === 0 ? (
                     <TableRow>
                      <TableCell
                        colSpan={
                          getConfigValue('BATCH_NO') === "Yes" ? 9 : 8
                        }
                        className="text-center py-10"
                      >
                        <div className="flex flex-col items-center gap-2 text-gray-500">
                          <FileText size={40} />
                          <p>No items added</p>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    <>
                      {cartData.map((item, index) => {
                        const batchDetails = getBatchDetailsForDisplay(item);
                        const hasBatchDetails = batchDetails.length > 0;

                        return (
                        <TableRow
                          key={index}
                          className="hover:bg-slate-100/50 transition-colors duration-150 border-b border-slate-200"
                        >
                          <TableCell className="font-medium">
                            {index + 1}
                          </TableCell>
                                                     <TableCell>{item.itemcode}</TableCell>
                           <TableCell>{item.itemdesc}</TableCell>
                           <TableCell>{item.docUom}</TableCell>
                           <TableCell className="font-medium">
                             {item.docTtlqty || 0}
                           </TableCell>
                           <TableCell className="font-medium">
                             {item.docQty}
                           </TableCell>
                           <TableCell className={`font-semibold ${
                             ((parseFloat(item.docQty) || 0) - (parseFloat(item.docTtlqty) || 0)) > 0 
                               ? 'text-green-600' 
                               : ((parseFloat(item.docQty) || 0) - (parseFloat(item.docTtlqty) || 0)) < 0 
                                 ? 'text-red-600' 
                                 : 'text-slate-700'
                           }`}>
                             {((parseFloat(item.docQty) || 0) - (parseFloat(item.docTtlqty) || 0)).toFixed(2)}
                           </TableCell>
                          {getConfigValue('BATCH_NO') === "Yes" && (
                            <TableCell>
                              {hasBatchDetails ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => openBatchPreview(item)}
                                  className="h-7 px-2 text-blue-600 hover:text-blue-700"
                                >
                                  <Info className="h-4 w-4 mr-1" />
                                  View
                                </Button>
                              ) : "-"}
                            </TableCell>
                          )}
                          <TableCell>{item.itemRemark}</TableCell>

                          {(!stockHdrs.docNo || stockHdrs.docStatus === 0) && (
                            <TableCell>
                              <div className="flex gap-2">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => editPopup(item, index)}
                                  className="cursor-pointer hover:bg-slate-200 hover:text-blue-600 transition-colors duration-150"
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => onDeleteCart(item, index)}
                                  className="cursor-pointer hover:bg-red-50 hover:text-red-600 transition-colors duration-150"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                        );
                      })}
                                             {/* Totals Row */}
                       <TableRow className="bg-slate-100 font-medium">
                         <TableCell
                           colSpan={4}
                           className="text-right text-slate-700"
                         >
                           Totals:
                         </TableCell>
                         <TableCell className="text-slate-700">
                           {cartData.reduce((sum, item) => sum + (parseFloat(item.docTtlqty) || 0), 0).toFixed(2)}
                         </TableCell>
                         <TableCell className="text-slate-700">
                           {cartData.reduce((sum, item) => sum + (parseFloat(item.docQty) || 0), 0).toFixed(2)}
                         </TableCell>
                         <TableCell className="font-semibold text-slate-700">
                           {cartData.reduce((sum, item) => {
                             const variance = (parseFloat(item.docQty) || 0) - (parseFloat(item.docTtlqty) || 0);
                             return sum + variance;
                           }, 0).toFixed(2)}
                         </TableCell>
                        <TableCell
                          colSpan={
                            (getConfigValue('BATCH_NO') === "Yes" ? 2 : 1) +
                            ((!stockHdrs.docNo || stockHdrs.docStatus === 0) ? 1 : 0)
                          }
                        />
                       </TableRow>
                    </>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}
      <EditDialog
        showEditDialog={showEditDialog}
        setShowEditDialog={setShowEditDialog}
        editData={editData}
        onEditCart={handleEditCart}
        onSubmit={handleEditSubmit}
      />
      <AlertDialog
        open={Boolean(pendingExcel)}
        onOpenChange={(open) => {
          if (!open) setPendingExcel(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace the current count?</AlertDialogTitle>
            <AlertDialogDescription>
              This replaces the items currently on the stock take sheet. Items
              that are not in the file leave the sheet, and the next Save drops
              them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingExcel(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingExcel) applyExcelImport(pendingExcel);
                setPendingExcel(null);
              }}
            >
              Replace
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog
        open={Boolean(excelReport)}
        onOpenChange={(open) => {
          if (!open) setExcelReport(null);
        }}
      >
        <DialogContent className="sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>Excel import</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p>
              {excelReport?.imported
                ? `${excelReport.imported} line${excelReport.imported === 1 ? "" : "s"} ready on the stock take. Save when the counts look right.`
                : "No lines were imported."}
            </p>
            {excelReport?.skipped?.length > 0 && (
              <div className="max-h-60 overflow-y-auto rounded-md border p-3">
                <p className="font-medium mb-2">
                  {excelReport.skipped.length} row{excelReport.skipped.length === 1 ? "" : "s"} skipped
                </p>
                <ul className="space-y-1">
                  {excelReport.skipped.slice(0, 50).map((row) => (
                    <li key={`${row.row}-${row.message}`}>
                      Row {row.row}: {row.message}
                    </li>
                  ))}
                </ul>
                {excelReport.skipped.length > 50 && (
                  <p className="mt-2 text-gray-500">
                    And {excelReport.skipped.length - 50} more.
                  </p>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button onClick={() => setExcelReport(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
      
      {/* Batch Selection Dialog */}
      {getConfigValue("BATCH_NO") === "Yes" && (
        <StockTakeBatchSelectionDialog
          showBatchDialog={batchSelectionDialog.open}
          setShowBatchDialog={(open) =>
            setBatchSelectionDialog((prev) => ({ ...prev, open }))
          }
          batchBreakdown={batchSelectionDialog.batches}
          countedQty={batchSelectionDialog.item?.countedQty || 0}
          totalBatchQty={batchSelectionDialog.totalBatchQty || 0}
          noBatchQty={batchSelectionDialog.noBatchQty || 0}
          onBatchSelectionSubmit={handleBatchSelectionSubmit}
          itemcode={batchSelectionDialog.item?.stockCode || ""}
          itemdesc={batchSelectionDialog.item?.stockName || ""}
          allowDecimalQty={batchSelectionDialog.item?.allowDecimalQty ?? false}
        />
      )}
      <StockTakeBatchPreviewModal
        showPreviewModal={showBatchPreviewModal}
        setShowPreviewModal={setShowBatchPreviewModal}
        previewItem={previewBatchItem}
      />
    </>
  );
}

export default AddTake;
