import React, { useState, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Printer,
  ArrowLeft,
  Search,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import apiService from "@/services/apiService";
import { buildFilterQuery, format_Date, formatCurrentDate } from "@/utils/utils";
import { expandStockTakePrintRows } from "@/pages/take/stockTakeDraft";
import * as XLSX from "xlsx";
import html2canvas from "html2canvas-pro";
import jsPDF from "jspdf";
import { saveAs } from "file-saver";
import { toast } from "sonner";
import { pdfPageSlices } from "./pdfPageSlices";

const SAMPLE_DATA = {
  docNo: "WGRNMCHQ110012",
  docDate: "2024-03-05",
  docRef1: "WPOMC01110003",
  docRef2: "GR2024001",
  createUser: "Support",
  docStatus: 7,
  docQty: 4,
  docAmt: 666528,
  docRemk1: "Sample Remarks for testing",
  items: [
    {
      itemcode: "131000030000",
      itemdesc: "BWL Joint Comfort",
      docQty: 1,
      docPrice: 213150,
      docAmt: 213150,
    },
    {
      itemcode: "131000030000",
      itemdesc: "BWL Joint Comfort",
      docQty: 1,
      docPrice: 213150,
      docAmt: 213150,
    },
    {
      itemcode: "131000040000",
      itemdesc: "Pro-Vitamin C Cream",
      docQty: 1,
      docPrice: 7788,
      docAmt: 7788,
    },
    {
      itemcode: "131000050000",
      itemdesc: "Lipoaminocel 500ml",
      docQty: 1,
      docPrice: 110616,
      docAmt: -110616,
    },
    ...Array(20)
      .fill(null)
      .map((_, i) => ({
        itemcode: `13100${String(i + 6).padStart(4, "0")}0000`,
        itemdesc: `Test Product ${i + 1}`,
        docQty: Math.floor(Math.random() * 10) + 1,
        docPrice: Math.floor(Math.random() * 10000),
        docAmt: Math.floor(Math.random() * 100000),
      })),
  ],
};

/** Preview pager (on screen) */
const SCREEN_ITEMS_PER_PAGE = 20;
/** Print / PDF / Word chunk size */
const PRINT_ITEMS_PER_PAGE = 30;
const ZOOM_OPTIONS = [
  { value: "auto", label: "Auto Width" },
  { value: "page", label: "Page Width" },
  { value: "50", label: "50%" },
  { value: "75", label: "75%" },
  { value: "100", label: "100%" },
  { value: "125", label: "125%" },
  { value: "150", label: "150%" },
  { value: "200", label: "200%" },
];

// Print-specific CSS styles (pdf-export-full is for html2canvas on screen, not print media)
const printStyles = `
  .print-signature-cell {
    padding: 8px 8px 4px !important;
  }
  .print-signature > :not([hidden]) ~ :not([hidden]) {
    margin-top: 12px !important;
    margin-bottom: 0 !important;
  }
  html.pdf-export-full .print-preview-screen-table {
    display: none !important;
  }
  html.pdf-export-full .print-preview-on-screen-header {
    display: none !important;
  }
  html.pdf-export-full .print-preview-full-table {
    display: block !important;
  }
  html.pdf-export-full #printable-content {
    width: 210mm !important;
    max-width: 210mm !important;
    box-sizing: border-box !important;
    overflow: visible !important;
    padding: 6mm !important;
  }
  html.pdf-export-full .print-doc-page {
    margin-bottom: 0 !important;
  }
  html.pdf-export-full .print-header {
    margin-bottom: 6px !important;
  }
  html.pdf-export-full .print-header h2 {
    font-size: 14px !important;
    line-height: 1.2 !important;
    margin: 0 !important;
  }
  html.pdf-export-full .print-header p {
    font-size: 10px !important;
    line-height: 1.2 !important;
    margin: 0 !important;
  }
  html.pdf-export-full .print-title {
    margin: 4px 0 !important;
    padding: 3px 8px !important;
  }
  html.pdf-export-full .print-title h3 {
    font-size: 13px !important;
    line-height: 1.2 !important;
  }
  html.pdf-export-full .print-fields,
  html.pdf-export-full .print-fields .grid {
    font-size: 10px !important;
    line-height: 1.25 !important;
    margin-top: 0 !important;
    margin-bottom: 4px !important;
  }
  html.pdf-export-full .print-fields p {
    margin: 0 !important;
  }
  html.pdf-export-full .print-table {
    table-layout: fixed !important;
    width: 100% !important;
    max-width: 100% !important;
    margin-bottom: 0 !important;
    font-size: 10px !important;
    line-height: 1.15 !important;
  }
  html.pdf-export-full .print-table th,
  html.pdf-export-full .print-table td {
    overflow-wrap: anywhere;
    word-break: break-word;
    padding: 2px 4px !important;
  }
  html.pdf-export-full .print-signature-cell {
    padding: 8px 8px 4px !important;
  }
  html.pdf-export-full .print-signature {
    margin: 0 !important;
  }
  html.pdf-export-full .print-signature > :not([hidden]) ~ :not([hidden]) {
    margin-top: 18px !important;
    margin-bottom: 0 !important;
  }
  html.pdf-export-full .print-signature p {
    font-size: 11px !important;
    line-height: 1.2 !important;
    margin: 0 !important;
  }
  @media print {
    .print-content {
      max-width: none !important;
      padding: 6mm !important;
      margin: 0 !important;
      border: none !important;
    }
    
    .print-table {
      font-size: 10px !important;
      line-height: 1.15 !important;
      margin-bottom: 0 !important;
    }
    
    .print-table th,
    .print-table td {
      padding: 2px 4px !important;
      border: 1px solid #ccc !important;
    }
    
    .print-table th {
      background-color: #f0f0f0 !important;
      font-weight: bold !important;
    }
    
    .print-doc-page {
      margin-bottom: 0 !important;
    }

    .print-header {
      margin-bottom: 6px !important;
    }
    
    .print-header h2 {
      font-size: 14px !important;
      line-height: 1.2 !important;
      margin: 0 !important;
    }
    
    .print-header p {
      font-size: 10px !important;
      line-height: 1.2 !important;
      margin: 0 !important;
    }
    
    .print-title {
      font-size: 13px !important;
      margin: 4px 0 !important;
      padding: 3px 8px !important;
    }
    
    .print-fields,
    .print-fields .grid {
      font-size: 10px !important;
      line-height: 1.25 !important;
      margin-top: 0 !important;
      margin-bottom: 4px !important;
    }
    
    .print-fields p {
      margin: 0 !important;
    }
    
    .print-signature-cell {
      padding: 8px 8px 4px !important;
    }

    .print-signature {
      margin: 0 !important;
    }

    .print-signature > :not([hidden]) ~ :not([hidden]) {
      margin-top: 18px !important;
      margin-bottom: 0 !important;
    }
    
    .print-signature p {
      font-size: 11px !important;
      line-height: 1.2 !important;
      margin: 0 !important;
    }
    
    /* Hide non-essential elements in print */
    .print:hidden {
      display: none !important;
    }

    .print-preview-on-screen-header {
      display: none !important;
    }
    
    /* Repeat table header on each printed sheet */
    .print-table thead {
      display: table-header-group !important;
    }

    /* Long lists: allow normal breaks on data rows */
    .print-table tbody tr.print-data-row {
      page-break-inside: auto !important;
    }

    /* Keep totals / signatures from splitting awkwardly */
    .print-table tbody tr.print-keep-together {
      page-break-inside: avoid !important;
    }

    /* Chunked print: page break after each chunk (size = PRINT_ITEMS_PER_PAGE in JS) */
    .print-doc-page.print-doc-page-break {
      page-break-after: always !important;
      break-after: page !important;
    }
    .print-doc-page:last-child {
      page-break-after: auto !important;
      break-after: auto !important;
    }
    
    /* Optimize table row spacing for print */
    .print-row {
      height: auto !important;
      min-height: 0 !important;
    }
    
    .print-cell {
      padding: 2px 4px !important;
      height: auto !important;
      min-height: 0 !important;
      line-height: 1.15 !important;
    }
    
    /* Reduce margins and padding for print */
    .print-table th {
      padding: 2px 4px !important;
      height: auto !important;
      min-height: 0 !important;
    }
    
    /* Ensure consistent spacing */
    * {
      box-sizing: border-box !important;
    }
  }
`;

// Document type configurations
const DOCUMENT_CONFIGS = {
  'grn': {
    title: 'Goods Receive Note Print',
    docType: 'GRN',
    fields: {
      docNo: 'GRN No.',
      docDate: 'GRN Date',
      docRef1: 'PO1 Reference',
      docRef2: 'GR1 Reference',
      supplier: 'Supplier',
      remarks: ['Remark 1', 'Remark 2']
    }
  },
  'gto': {
    title: 'Goods Transfer Out Print',
    docType: 'GTO',
    fields: {
      docNo: 'TFR No.',
      docDate: 'TFR Date',
      fromStore: 'From Store',
      toStore: 'To Store',
      remarks: ['Remark 1', 'Remark 2']
    }
  },
  'gti': {
    title: 'Goods Transfer In Print', 
    docType: 'GTI',
    fields: {
      docNo: 'TFR No.',
      docDate: 'TFR Date',
      fromStore: 'From Store',
      toStore: 'To Store',
      remarks: ['Remark 1', 'Remark 2']
    }
  },
  'rtn': {
    title: 'Goods Return Note Print',
    docType: 'RTN',
    fields: {
      docNo: 'RTN No.',
      docDate: 'RTN Date',
      docRef1: 'PO1 Reference',
      docRef2: 'GR1 Reference',
      supplier: 'Supplier',
      remarks: ['Remark 1', 'Remark 2']
    }
  },
  'adj': {
    title: 'Stock Adjustment Print',
    docType: 'ADJ',
    fields: {
      docNo: 'Adjustment Stock No.',
      docDate: 'Adjustment Stock Date',
      remarks: ['Remark 1', 'Remark 2']
    }
  },
  'sum': {
    title: 'Stock Usage Memo Print',
    docType: 'SUM',
    fields: {
      docNo: 'SUM No.',
      docDate: 'SUM Date',
      docRef1: 'Ref 1',
      docRef2: 'Ref 2',
      supply: 'Supply',
      remarks: ['Remark 1']
    }
  },
  'tke': {
    title: 'Stock Take Print',
    docType: 'TKE',
    fields: {
      docNo: 'Stock Take No.',
      docDate: 'Stock Take Date',
      remarks: ['Remark 1']
    }
  },
  'pr': {
    title: 'Purchase Requisition Print',
    docType: 'PR',
    fields: {
      docNo: 'PR No.',
      docDate: 'PR Date',
      docRef1: 'Reference',
      supplier: 'Request To',
      remarks: ['Remark 1', 'Remark 2']
    }
  }
};

const PRINT_DETAIL_MOV_CODE = {
  grn: "GRN",
  gto: "TFRT",
  gti: "TFRF",
  rtn: "VGRN",
  adj: "ADJ",
  sum: "SUM",
};

function measurePrintLayout(root) {
  const rootRect = root.getBoundingClientRect();
  const bandOf = (el) => {
    const rect = el.getBoundingClientRect();
    if (rootRect.height > 0 && rect.height > 0) {
      return { top: rect.top - rootRect.top, bottom: rect.bottom - rootRect.top };
    }
    return null;
  };
  const rowBottoms = [];
  root.querySelectorAll(".print-preview-full-table tr").forEach((row) => {
    const band = bandOf(row);
    if (band && band.bottom > band.top) rowBottoms.push(band.bottom);
  });
  const headers = [];
  root.querySelectorAll(".print-preview-full-table thead").forEach((thead) => {
    const band = bandOf(thead);
    if (band && band.bottom > band.top) headers.push(band);
  });
  return {
    cssHeight: root.scrollHeight || rootRect.height,
    rowBottoms,
    headers,
  };
}

function paintPdfPages(pdf, canvas, pages) {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  pages.forEach((page, index) => {
    const headerH = page.header ? Math.max(0, page.header.bottom - page.header.top) : 0;
    const bodyH = Math.max(0, page.end - page.start);
    const sliceH = Math.max(1, Math.round(headerH + bodyH));
    const pageCanvas = document.createElement("canvas");
    pageCanvas.width = canvas.width;
    pageCanvas.height = sliceH;
    const ctx = pageCanvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
    if (page.header && headerH > 0) {
      ctx.drawImage(
        canvas,
        0,
        Math.round(page.header.top),
        canvas.width,
        Math.round(headerH),
        0,
        0,
        canvas.width,
        Math.round(headerH)
      );
    }
    if (bodyH > 0) {
      ctx.drawImage(
        canvas,
        0,
        Math.round(page.start),
        canvas.width,
        Math.round(bodyH),
        0,
        Math.round(headerH),
        canvas.width,
        Math.round(bodyH)
      );
    }
    const drawH = (sliceH * pageWidth) / canvas.width;
    if (index > 0) pdf.addPage();
    pdf.addImage(
      pageCanvas.toDataURL("image/jpeg", 0.92),
      "JPEG",
      0,
      0,
      pageWidth,
      Math.min(drawH, pageHeight)
    );
  });
}

/** Share the configured weights across the page so extra admin columns stay inside A4. */
function columnWidthPercents(widths) {
  if (!Array.isArray(widths) || widths.length === 0) return [];
  const total = widths.reduce((sum, width) => sum + Number(width || 0), 0);
  if (!total) {
    const share = (100 / widths.length).toFixed(2);
    return widths.map(() => `${share}%`);
  }
  return widths.map((width) => `${((Number(width || 0) / total) * 100).toFixed(2)}%`);
}

function printDetailMovCode(documentType) {
  const key = String(documentType || "").toLowerCase();
  return PRINT_DETAIL_MOV_CODE[key] || key.toUpperCase();
}

/** Batch names for one print row. ordMemo2 holds every batch; docBatchNo is the single-batch fallback. */
function printBatchLabel(line) {
  const names = String(line?.ordMemo2 || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const splitAt = part.lastIndexOf(":");
      const batchNo = (splitAt >= 0 ? part.slice(0, splitAt) : part).trim();
      if (!batchNo || batchNo.toUpperCase() === "NOBATCH") return "No Batch";
      return batchNo;
    });
  if (names.length) return names.join(", ");
  return String(line?.docBatchNo || "").trim();
}

function PrintPreview({ 
  documentType = 'grn',
  data,
  customFields,
  customTitle,
  showSupplier = true,
  showStoreInfo = true,
  customHeaders = [],
  customFooter = null
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const documentData = data || location.state?.item || SAMPLE_DATA;
  const userDetails = JSON.parse(localStorage.getItem("userDetails"));
  console.log(documentData,'sss')

  // Get document configuration
  const config = DOCUMENT_CONFIGS[documentType] || DOCUMENT_CONFIGS['grn'];
  const finalTitle = customTitle || config.title;
  const finalFields = { ...config.fields, ...customFields };

  // Mode detection based on userDetails flags
  const isAdminMode = userDetails?.isSettingViewCost === "True" || userDetails?.isSettingViewPrice === "True";
  // const isAdminMode = true;

  const currentMode = isAdminMode ? 'admin' : 'user';

  // State declarations
  const [items, setItems] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState("100");
  const [filteredItems, setFilteredItems] = useState([]);
  const [exportFormat, setExportFormat] = useState("excel");
  const [selectedMode, setSelectedMode] = useState(isAdminMode ? 'admin' : 'user'); // Default to admin if user has admin permissions
  const [hasManuallySelectedMode, setHasManuallySelectedMode] = useState(false); // Track if user manually selected mode
  const [storeOptions, setStoreOptions] = useState([]); // Store store options
  const [titles, setTitles] = useState([]); // Store titles data
  const [prStatus, setPrStatus] = useState(null); // Store PR status
  const [loading, setLoading] = useState(true); // Loading state for data fetching

  // Column configurations for different modes
  // For PR documents, include "Approved Qty" after "Required Qty" only if status is "Approved"
  const isPR = documentType === 'pr';
  const isTke = documentType === "tke";
  const isPRApproved = useMemo(() => {
    return isPR && (prStatus === 'Approved' || documentData?.reqStatus === 'Approved');
  }, [isPR, prStatus, documentData?.reqStatus]);
  
  const columnConfigs = useMemo(() => {
    if (isTke) {
      const user = {
        headers: [
          "No",
          "Item Code",
          "Item Description",
          "Batch",
          "Expiry Date",
          "Count Qty",
          "System Qty",
          "Variance",
          "Remarks",
        ],
        alignments: ["left", "left", "left", "left", "left", "right", "right", "right", "left"],
        widths: [6, 16, 32, 14, 14, 12, 12, 12, 18],
        colSpan: 5,
      };
      return {
        user,
        admin: {
          headers: [...user.headers, "Selling Price", "Cost Price"],
          alignments: [...user.alignments, "right", "right"],
          widths: [6, 14, 28, 12, 12, 12, 12, 12, 16, 12, 12],
          colSpan: 5,
        },
      };
    }
    if (isPR && isPRApproved) {
      // PR with Approved status - show Approved Qty
      return {
        user: {
          headers: ['No', 'Item Code', 'Item Description', 'Batch', 'Required Qty', 'Approved Qty'],
          keys: ['no', 'itemcode', 'itemdesc', 'batchselect', 'docQty', 'approvedQty'],
          widths: [8, 18, 35, 12, 12, 12],
          alignments: ['left', 'left', 'left', 'left', 'right', 'right'],
          colSpan: 4
        },
        admin: {
          headers: ['No', 'Item Code', 'Item Description', 'Batch', 'Required Qty', 'Approved Qty', 'Unit Price', 'Amount', 'itemCost', 'Total itemCost'],
          keys: ['no', 'itemcode', 'itemdesc', 'batchselect', 'docQty', 'approvedQty', 'docPrice', 'docAmt', 'itemCost', 'totalCost'],
          widths: [6, 16, 20, 10, 8, 8, 10, 10, 10, 12],
          alignments: ['left', 'left', 'left', 'left', 'right', 'right', 'right', 'right', 'right', 'right'],
          colSpan: 4
        }
      };
    } else if (isPR) {
      // PR without Approved status - don't show Approved Qty
      return {
        user: {
          headers: ['No', 'Item Code', 'Item Description', 'Batch', 'Required Qty'],
          keys: ['no', 'itemcode', 'itemdesc', 'batchselect', 'docQty'],
          widths: [8, 18, 40, 14, 15],
          alignments: ['left', 'left', 'left', 'left', 'right'],
          colSpan: 4
        },
        admin: {
          headers: ['No', 'Item Code', 'Item Description', 'Batch', 'Required Qty', 'Unit Price', 'Amount', 'itemCost', 'Total itemCost'],
          keys: ['no', 'itemcode', 'itemdesc', 'batchselect', 'docQty', 'docPrice', 'docAmt', 'itemCost', 'totalCost'],
          widths: [5, 18, 22, 11, 7, 10, 10, 10, 17],
          alignments: ['left', 'left', 'left', 'left', 'right', 'right', 'right', 'right', 'right'],
          colSpan: 4
        }
      };
    } else {
      // Non-PR documents
      return {
        user: {
          headers: ['No', 'Item Code', 'Item Description', 'Batch', 'Qty'],
          keys: ['no', 'itemcode', 'itemdesc', 'batchselect', 'docQty'],
          widths: [8, 18, 40, 14, 15],
          alignments: ['left', 'left', 'left', 'left', 'right'],
          colSpan: 4
        },
        admin: {
          headers: ['No', 'Item Code', 'Item Description', 'Batch', 'Qty', 'Unit Price', 'Amount', 'itemCost', 'Total itemCost'],
          keys: ['no', 'itemcode', 'itemdesc', 'batchselect', 'docQty', 'docPrice', 'docAmt', 'itemCost', 'totalCost'],
          widths: [5, 18, 22, 11, 7, 10, 10, 10, 17],
          alignments: ['left', 'left', 'left', 'left', 'right', 'right', 'right', 'right', 'right'],
          colSpan: 4
        }
      };
    }
  }, [isPR, isPRApproved, isTke]);

  // Update current mode based on selection and permissions
  const effectiveMode = selectedMode; // Allow mode switching regardless of admin status
  const currentColumnConfig = columnConfigs[effectiveMode];
  const columnPercents = useMemo(
    () => columnWidthPercents(currentColumnConfig.widths),
    [currentColumnConfig]
  );

  // Add print styles to document head
  useEffect(() => {
    const styleElement = document.createElement('style');
    styleElement.textContent = printStyles;
    document.head.appendChild(styleElement);

    return () => {
      document.head.removeChild(styleElement);
    };
  }, []);

  useEffect(() => {
    // For PR documents, use reqNo instead of docNo
    const identifier = documentType === 'pr' 
      ? (documentData.reqNo || documentData.docNo)
      : documentData.docNo;
    
    const filter = {
      where: documentType === 'pr' 
        ? { reqNo: identifier }
        : { docNo: identifier }
    };

    getDocumentDetails(filter);
  }, [documentData.docNo, documentData.reqNo, documentType]);

  useEffect(() => {
    getStoreList();
    getTitles();
  }, []);

  // Update selected mode when admin permissions change
  useEffect(() => {
    // Only auto-switch if user hasn't manually selected a mode
    if (!hasManuallySelectedMode) {
      // If user gains admin permissions, default to admin mode
      if (isAdminMode && selectedMode === 'user') {
        setSelectedMode('admin');
      }
      // If user loses admin permissions, force to user mode
      if (!isAdminMode && selectedMode === 'admin') {
        setSelectedMode('user');
      }
    }
  }, [isAdminMode, selectedMode, hasManuallySelectedMode]);

  // Debug mode detection
  useEffect(() => {
    console.log('PrintPreview Mode Detection:', {
      userDetails,
      isSettingViewCost: userDetails?.isSettingViewCost,
      isSettingViewPrice: userDetails?.isSettingViewPrice,
      isAdminMode,
      selectedMode,
      effectiveMode,
      columnConfig: currentColumnConfig,
      headers: currentColumnConfig.headers,
      colSpan: currentColumnConfig.colSpan,
      headerCount: currentColumnConfig.headers.length,
      expectedColSpan: effectiveMode === 'admin' ? 7 : 3
    });
  }, [userDetails, isAdminMode, selectedMode, effectiveMode, currentColumnConfig]);

  useEffect(() => {
    if (items.length > 0) {
      const filtered = items.filter((item) =>
        Object.values(item).some((val) =>
          val?.toString().toLowerCase().includes(searchTerm.toLowerCase())
        )
      );
      setFilteredItems(filtered);
      setCurrentPage(1);
    }
  }, [searchTerm, items]);

  const getDocumentDetails = async (filter) => {
    try {
      setLoading(true);
      let response;
      
      if (documentType === 'pr') {
        // For PR, fetch header first to get status
        const identifier = documentData.reqNo || documentData.docNo;
        const headerFilter = {
          where: { reqNo: identifier }
        };
        try {
          const headerResponse = await apiService.get(
            `reqs${buildFilterQuery(headerFilter)}`
          );
          if (headerResponse && headerResponse.length > 0) {
            setPrStatus(headerResponse[0].reqStatus);
          }
        } catch (headerErr) {
          console.error("Error fetching PR header:", headerErr);
          // Fallback to documentData status
          setPrStatus(documentData.reqStatus);
        }
        
        // Fetch from reqdetails endpoint
        response = await apiService.get(
          `reqdetails${buildFilterQuery(filter)}`
        );
        
        // Transform PR items to match print preview format
        response = response.map((item) => {
          // Handle batch selection: if itemRemark1 contains "specific", extract batch from itemRemark2
          let batchDisplay = "-";
          if (item.itemRemark1 && item.itemRemark1.toLowerCase().includes("specific")) {
            // Extract batch numbers from itemRemark2 (format: "B02:3,B03:2")
            if (item.itemRemark2) {
              const batches = item.itemRemark2.split(',').map(batch => {
                const [batchNo] = batch.split(':');
                return batchNo.trim();
              });
              batchDisplay = batches.join(', ');
            }
          } else if (item.itemRemark1 && item.itemRemark1.toLowerCase().includes("fefo")) {
            // Show "fefo" for FEFO type items
            batchDisplay = "fefo";
          } else {
            // If itemRemark1 doesn't contain "specific" and no specific batch info, it's FEFO
            // Check if there's a specific batch number, otherwise default to "fefo"
            if (item.docBatchNo || item.batchselect) {
              batchDisplay = item.docBatchNo || item.batchselect;
            } else {
              // Default to "fefo" for non-specific items
              batchDisplay = "fefo";
            }
          }
          
          return {
            itemcode: item.reqdItemcode || item.itemcode,
            itemdesc: item.reqdItemdesc || item.itemdesc,
            docQty: item.reqdQty || item.docQty || 0,
            approvedQty: item.reqAppqty != null ? item.reqAppqty : null,
            docPrice: item.reqdItemprice || item.reqdPrice || item.docPrice || 0,
            docAmt: item.reqdAmt || item.docAmt || 0,
            itemCost: item.itemCost || 0,
            batchselect: batchDisplay,
          };
        });
      } else if (documentType === "tke") {
        const details = await apiService.get(
          `StkMovdocDtls${buildFilterQuery(filter)}`
        );
        const lines = Array.isArray(details) ? details : [];
        const codes = [
          ...new Set(
            lines
              .map((line) => String(line.itemcode || "").replace(/0000$/, ""))
              .filter(Boolean)
          ),
        ];
        let priceRows = [];
        let batchRows = [];
        if (codes.length > 0) {
          try {
            const priceFilter = encodeURIComponent(
              JSON.stringify({ where: { itemCode: { inq: codes } } })
            );
            const prices = await apiService.get(
              `ItemUomprices?filter=${priceFilter}`
            );
            priceRows = Array.isArray(prices) ? prices : [];
          } catch (priceErr) {
            console.error("Failed to load item prices for stock take print:", priceErr);
          }
          const siteCode = documentData?.storeNo || userDetails?.siteCode;
          if (siteCode) {
            try {
              const batchFilter = encodeURIComponent(
                JSON.stringify({
                  where: {
                    and: [{ itemCode: { inq: codes } }, { siteCode }],
                  },
                })
              );
              const batches = await apiService.get(
                `ItemBatches?filter=${batchFilter}`
              );
              batchRows = Array.isArray(batches) ? batches : [];
            } catch (batchErr) {
              console.error("Failed to load batch expiry for stock take print:", batchErr);
            }
          }
        }
        response = expandStockTakePrintRows(lines, priceRows, batchRows);
      } else {
        // Stkprintlists has no batch. Copy docBatchNo from the matching detail line.
        const lines = await apiService.get(
          `Stkprintlists${buildFilterQuery(filter)}`
        );
        const printLines = Array.isArray(lines) ? lines : [];
        const lineKey = (value) => {
          const n = Number(value);
          return Number.isFinite(n) ? n : value;
        };
        let batchByLine = new Map();
        try {
          const details = await apiService.get(
            `StkMovdocDtls${buildFilterQuery({
              where: {
                docNo: filter?.where?.docNo,
                movCode: printDetailMovCode(documentType),
              },
            })}`
          );
          batchByLine = new Map(
            (Array.isArray(details) ? details : [])
              .filter((line) => line?.docLineno != null)
              .map((line) => [lineKey(line.docLineno), printBatchLabel(line)])
          );
        } catch (batchErr) {
          console.error("Failed to load batch numbers for print:", batchErr);
        }
        response = printLines.map((row) => ({
          ...row,
          batchselect: batchByLine.get(lineKey(row.docLineno)) || "",
        }));
      }

      setItems(response);
    } catch (err) {
      console.error("Error fetching document details:", err);
      toast.error("Failed to load document details");
    } finally {
      setLoading(false);
    }
  };

  const getStoreList = async () => {
    try {
      const res = await apiService.get("/ItemSitelists");
      const options = res
        .filter((store) => store.itemsiteCode)
        .map((store) => ({
          label: store.itemsiteDesc,
          value: store.itemsiteCode,
        }));
      setStoreOptions(options);
    } catch (err) {
      console.error("Error fetching stores:", err);
      toast.error("Failed to fetch store list");
    }
  };

  const getStoreName = (storeCode) => {
    if (!storeCode) return "-";
    const store = storeOptions.find(option => option.value === storeCode);
    return store ? store.label : storeCode;
  };

  const getTitles = async () => {
    try {
      // Create filter object with where clause
      // For PR, use itemsiteCode instead of storeNo
      const storeCode = documentType === 'pr' 
        ? (documentData?.itemsiteCode || documentData?.storeNo || userDetails?.siteCode)
        : (documentData?.storeNo || userDetails?.siteCode);
      
      const filter = {
        where: {
          productLicense: storeCode
        }
      };
      
      // Build query string using the existing utility function
      const query = buildFilterQuery(filter);
      
      const response = await apiService.get(`/Titles${query}`);
      setTitles(response[0]);
      console.log("Titles data:", response);
    } catch (err) {
      console.error("Error fetching titles:", err);
      toast.error("Failed to fetch titles");
    }
  };

  const totalPages = Math.ceil(filteredItems.length / SCREEN_ITEMS_PER_PAGE);
  const currentItems = filteredItems.slice(
    (currentPage - 1) * SCREEN_ITEMS_PER_PAGE,
    currentPage * SCREEN_ITEMS_PER_PAGE
  );

  const printChunks = useMemo(() => {
    const size = PRINT_ITEMS_PER_PAGE;
    if (!filteredItems.length) return [[]];
    const chunks = [];
    for (let i = 0; i < filteredItems.length; i += size) {
      chunks.push(filteredItems.slice(i, i + size));
    }
    return chunks;
  }, [filteredItems]);

  const renderStockTakeQty = (value) =>
    value === "" || value == null ? "" : value;

  const renderStockTakeRow = (item, rowNo) => (
    <tr
      key={`tke-${rowNo}-${item.itemcode}-${item.batchselect}`}
      className="border-b hover:bg-gray-50 print-row print-data-row"
    >
      <td className="py-1.5 px-1 print-cell align-top break-words">{item.showItem ? item.itemNo : ""}</td>
      <td className="py-1.5 px-1 print-cell align-top break-words font-medium">
        {item.showItem ? item.itemcode : ""}
      </td>
      <td className="py-1.5 px-1 print-cell align-top break-words">{item.showItem ? item.itemdesc : ""}</td>
      <td className="py-1.5 px-1 print-cell align-top break-words">{item.batchselect || "-"}</td>
      <td className="py-1.5 px-1 print-cell align-top break-words">{item.expiry ? format_Date(item.expiry) : "-"}</td>
      <td className="py-1.5 px-1 print-cell align-top break-words text-right font-medium">
        {renderStockTakeQty(item.docQty)}
      </td>
      <td className="py-1.5 px-1 print-cell align-top break-words text-right">
        {item.showItem ? item.systemQty : ""}
      </td>
      <td className="py-1.5 px-1 print-cell align-top break-words text-right">
        {item.showItem && item.variance != null && item.variance !== ""
          ? Number(item.variance).toFixed(2)
          : ""}
      </td>
      <td className="py-1.5 px-1 print-cell align-top break-words">{item.showItem ? item.remarks || "" : ""}</td>
      {effectiveMode === "admin" && (
        <>
          <td className="py-1.5 px-1 print-cell align-top break-words text-right">
            {item.showItem ? Number(item.docPrice || 0).toFixed(2) : ""}
          </td>
          <td className="py-1.5 px-1 print-cell align-top break-words text-right">
            {item.showItem ? Number(item.itemCost || 0).toFixed(2) : ""}
          </td>
        </>
      )}
    </tr>
  );

  const renderLineItemRow = (item, rowNo) =>
    item.isStockTake ? (
      renderStockTakeRow(item, rowNo)
    ) : (
    <tr
      key={`line-${rowNo}-${item.itemcode ?? item.itemdesc ?? rowNo}`}
      className="border-b hover:bg-gray-50 print-row print-data-row"
    >
      <td className="py-1.5 px-1 print-cell align-top break-words">{rowNo}</td>
      <td className="py-1.5 px-1 print-cell align-top break-words font-medium">{item.itemcode}</td>
      <td className="py-1.5 px-1 print-cell align-top break-words">{item.itemdesc}</td>
      <td className="py-1.5 px-1 print-cell align-top break-words">{item.batchselect || "-"}</td>
      <td className="py-1.5 px-1 print-cell align-top break-words text-right font-medium">{item.docQty}</td>
      {isPRApproved && (
        <td className="py-1.5 px-1 print-cell align-top break-words text-right font-medium">
          {item.approvedQty != null ? item.approvedQty : "-"}
        </td>
      )}
      {effectiveMode === "admin" && (
        <>
          <td className="py-1.5 px-1 print-cell align-top break-words text-right">
            {item.docPrice ? parseFloat(item.docPrice).toFixed(2) : "-"}
          </td>
          <td className="py-1.5 px-1 print-cell align-top break-words text-right font-medium">
            {item.docAmt ? parseFloat(item.docAmt).toFixed(2) : "-"}
          </td>
          <td className="py-1.5 px-1 print-cell align-top break-words text-right">
            {(parseFloat(item.itemCost) || 0).toFixed(2)}
          </td>
          <td className="py-1.5 px-1 print-cell align-top break-words text-right font-medium">
            {((item.docQty * (parseFloat(item.itemCost) || 0)) || 0).toFixed(2)}
          </td>
        </>
      )}
    </tr>
  );

  const renderGrandTotalRow = () =>
    isTke ? (
    <tr className="border-t-4 border-double border-black bg-blue-50 font-bold text-sm print-keep-together">
      <td colSpan={5} className="py-2 px-1 text-right break-words">
        Grand Total:
      </td>
      <td className="py-2 px-1 text-right break-words text-blue-800">
        {filteredItems.reduce((sum, item) => sum + (Number(item.countForTotal) || 0), 0)}
      </td>
      <td colSpan={effectiveMode === "admin" ? 5 : 3} />
    </tr>
  ) : (
    <tr className="border-t-4 border-double border-black bg-blue-50 font-bold text-sm print-keep-together">
      <td colSpan={currentColumnConfig.colSpan} className="py-2 px-1 text-right break-words">
        Grand Total:
      </td>
      <td className="py-2 px-1 text-right break-words text-blue-800">
        {filteredItems.reduce((sum, item) => sum + (item.docQty || 0), 0)}
      </td>
      {isPRApproved && (
        <td className="py-2 px-1 text-right break-words text-blue-800">
          {filteredItems.reduce((sum, item) => sum + (parseFloat(item.approvedQty) || 0), 0)}
        </td>
      )}
      {effectiveMode === "admin" && (
        <>
          <td className="py-2 px-1 text-right break-words">-</td>
          <td className="py-2 px-1 text-right break-words text-blue-800">
            {filteredItems.reduce((sum, item) => sum + (parseFloat(item.docAmt) || 0), 0).toFixed(2)}
          </td>
          <td className="py-2 px-1 text-right break-words">-</td>
          <td className="py-2 px-1 text-right break-words text-blue-800">
            {filteredItems
              .reduce((sum, item) => sum + (item.docQty * (parseFloat(item.itemCost) || 0) || 0), 0)
              .toFixed(2)}
          </td>
        </>
      )}
    </tr>
  );

  const renderSignatureRows = () =>
    documentType === "grn" || documentType === "gto" ? (
      <tr className="border-t border-gray-300 print-keep-together">
        <td colSpan={currentColumnConfig.headers.length} className="print-signature-cell py-4 px-4">
          <div className="space-y-2 print-signature">
            <p className="font-semibold text-sm">Authorised Signature:</p>
            <p className="font-semibold text-sm">Sender:</p>
            <p className="font-semibold text-sm">Delivery Man:</p>
            <p className="font-semibold text-sm">Receiver:</p>
            <p className="font-semibold text-sm">Remarks:</p>
          </div>
        </td>
      </tr>
    ) : null;

  const handleZoomChange = (value) => {
    setZoom(value);
    const content = document.querySelector(".print-content");
    if (value === "auto") {
      content.style.width = "100%";
    } else if (value === "page") {
      content.style.width = "210mm";
    } else {
      content.style.transform = `scale(${parseInt(value) / 100})`;
      content.style.transformOrigin = "top center";
    }
  };

  // Dynamic field rendering based on document type
  const renderDocumentFields = (config, data) => {
    const fields = config.fields;
    
    // For PR, use reqNo and reqDate instead of docNo and docDate
    const docNo = documentType === 'pr' ? (data?.reqNo || data?.docNo) : data?.docNo;
    const docDate = documentType === 'pr' ? (data?.reqDate || data?.docDate) : data?.docDate;
    // For SUM, supply field should use supplyNo, for PR use supplierName/suppCode, for others use supplyNo
    const supplier = documentType === 'pr' 
      ? (data?.supplierName || data?.suppCode || data?.supplyNo) 
      : documentType === 'sum'
      ? (data?.supplyNo || data?.supplyDesc || "-")
      : data?.supplyNo;
    
    return (
      <div className="grid grid-cols-2 text-sm mb-4">
        <div>
          <p><span className="w-32 inline-block ">{fields.docNo}</span>: {docNo}</p>
          <p><span className="w-32 inline-block">{fields.docDate}</span>: {format_Date(docDate)}</p>
          
          {/* Conditional fields based on document type */}
          {fields.docRef1 && (
            <p><span className="w-32 inline-block">{fields.docRef1}</span>: {documentType === 'pr' ? (data?.reqRef || data?.docRef1 || "-") : (data?.docRef1 || "-")}</p>
          )}
          {fields.docRef2 && (
            <p><span className="w-32 inline-block">{fields.docRef2}</span>: {data?.docRef2 || "-"}</p>
          )}
          {fields.supplier && showSupplier && (
            <p><span className="w-32 inline-block">{fields.supplier}</span>: {supplier || "-"}</p>
          )}
          {fields.supply && (
            <p><span className="w-32 inline-block">{fields.supply}</span>: {supplier || "-"}</p>
          )}
          {fields.fromStore && showStoreInfo && (
            <p><span className="w-32 inline-block">{fields.fromStore}</span>: {getStoreName(data?.fstoreNo)}</p>
          )}
          {fields.toStore && showStoreInfo && (
            <p><span className="w-32 inline-block">{fields.toStore}</span>: {getStoreName(data?.tstoreNo)}</p>
          )}
          
          {/* Remarks */}
          {fields.remarks?.map((remark, index) => {
            const remarkKey = documentType === 'pr' 
              ? `reqRemk${index + 1}` 
              : `docRemk${index + 1}`;
            return (
              <p key={index}>
                <span className="w-32 inline-block">{remark}</span>: {data?.[remarkKey] || "-"}
              </p>
            );
          })}
        </div>
        <div>
          <p><span className="w-32 inline-block">Print Date</span>: {formatCurrentDate()}</p>
          <p><span className="w-32 inline-block">Print Time</span>: {new Date().toLocaleTimeString()}</p>
          <p><span className="w-32 inline-block">Staff Name</span>: {documentType === 'pr' ? (data?.reqUser || data?.createUser || data?.docAttn || "Support") : (data?.createUser || data?.docAttn || "Support")}</p>
          <p><span className="w-32 inline-block">Store</span>: {getStoreName(documentType === 'pr' ? (data?.itemsiteCode || data?.storeNo) : data?.storeNo) || "-"}</p>
        </div>
      </div>
    );
  };

  /** Company + title + fields — first printed page only; later pages are table-only */
  const renderPrintDocumentHeader = () => (
    <>
      <div className="text-center mb-6 print-header">
        {titles ? (
          <>
            <h2 className="font-bold">{titles.companyHeader1}</h2>
            <p className="text-sm">{titles.companyHeader2}</p>
            <p className="text-sm">{titles.companyHeader3}</p>
            <p className="text-sm">{titles.companyHeader4}</p>
          </>
        ) : (
          <>
            <h2 className="font-bold">{userDetails?.siteName}</h2>
            <p className="text-sm">{userDetails?.siteAddress}</p>
            <p className="text-sm">
              {userDetails?.siteCity} {userDetails?.sitePostCode}
            </p>
            <p className="text-sm">Tel: {userDetails?.sitePhone}</p>
          </>
        )}
      </div>
      <div className="bg-gray-100 py-2 px-4 mb-6 print-title">
        <div className="flex justify-between items-center">
          <h3 className="font-bold text-lg">{finalTitle}</h3>
        </div>
      </div>
      <div className="print-fields">
        {renderDocumentFields({ ...config, fields: finalFields }, documentData)}
      </div>
    </>
  );

  // Dynamic export headers based on document type
  const getExportHeaders = (config) => {
    // For PR, use reqNo instead of docNo
    const docNo = documentType === 'pr' ? (documentData?.reqNo || documentData?.docNo) : documentData?.docNo;
    const docDate = documentType === 'pr' ? (documentData?.reqDate || documentData?.docDate) : documentData?.docDate;
    // For SUM, supply field should use supplyNo, for PR use supplierName/suppCode, for others use supplyNo
    const supplier = documentType === 'pr' 
      ? (documentData?.supplierName || documentData?.suppCode || documentData?.supplyNo) 
      : documentType === 'sum'
      ? (documentData?.supplyNo || documentData?.supplyDesc || "-")
      : documentData?.supplyNo;
    
    const baseHeaders = [
      titles ? [titles.companyHeader1] : ["Company:", userDetails?.siteName],
      titles ? [titles.companyHeader2] : ["Address:", userDetails?.siteAddress],
      titles ? [titles.companyHeader3] : ["City:", `${userDetails?.siteCity} ${userDetails?.sitePostCode}`],
      titles ? [titles.companyHeader4] : ["Phone:", userDetails?.sitePhone],
      [""],
      [`${config.docType} No:`, docNo],
    ];
    
    // Add document-specific headers
    if (config.fields.docRef1) {
      const ref1 = documentType === 'pr' ? (documentData?.reqRef || documentData?.docRef1 || "-") : (documentData?.docRef1 || "-");
      baseHeaders.push([config.fields.docRef1, ref1]);
    }
    if (config.fields.docRef2) {
      baseHeaders.push([config.fields.docRef2, documentData?.docRef2 || "-"]);
    }
    if (config.fields.supplier && showSupplier) {
      baseHeaders.push([config.fields.supplier, supplier || "-"]);
    }
    if (config.fields.supply) {
      baseHeaders.push([config.fields.supply, supplier || "-"]);
    }
         if (config.fields.fromStore && showStoreInfo) {
       baseHeaders.push([config.fields.fromStore, getStoreName(documentData?.fstoreNo)]);
     }
     if (config.fields.toStore && showStoreInfo) {
       baseHeaders.push([config.fields.toStore, getStoreName(documentData?.tstoreNo)]);
     }
    
    baseHeaders.push(
      ["Staff Name:", documentData?.reqUser || documentData?.docAttn || documentData?.createUser || "Support"],
      [`${config.docType} Date:`, format_Date(docDate)],
      ["Store:", getStoreName(documentData?.itemsiteCode || documentData?.storeNo) || "-"],
      [""]
    );
    
    return baseHeaders;
  };

  const money = (value) => {
    const amount = Number(value);
    return Number.isFinite(amount) ? amount.toFixed(2) : "0.00";
  };

  const handleExport = async (format) => {
    const selectedFormat = format || "excel";
    const docNo = documentType === 'pr' ? (documentData?.reqNo || documentData?.docNo) : documentData?.docNo;
    const fileName = `${docNo || config.docType}_${
      new Date().toISOString().split("T")[0]
    }`;

    try {
    switch (selectedFormat) {
      case "excel": {
        const workbook = XLSX.utils.book_new();

        // Add header information
        const headerData = getExportHeaders(config);



        // Convert items to Excel format
        const tableHeaders = [
          currentColumnConfig.headers
        ];

                 const itemsData = filteredItems.map((item, index) => {
           if (isTke) {
             const row = [
               item.showItem ? item.itemNo : "",
               item.showItem ? item.itemcode : "",
               item.showItem ? item.itemdesc : "",
               item.batchselect || "-",
               item.expiry ? format_Date(item.expiry) : "-",
               item.docQty === "" || item.docQty == null ? "" : item.docQty,
               item.showItem ? item.systemQty : "",
               item.showItem && item.variance != null && item.variance !== ""
                 ? Number(item.variance).toFixed(2)
                 : "",
               item.showItem ? item.remarks || "" : "",
             ];
             if (effectiveMode === "admin") {
               row.push(
                 item.showItem ? Number(item.docPrice || 0).toFixed(2) : "",
                 item.showItem ? Number(item.itemCost || 0).toFixed(2) : ""
               );
             }
             return row;
           }
           const row = [
             index + 1,
             item.itemcode,
             item.itemdesc,
             item.batchselect || "-",
             item.docQty,
           ];
           
           // Add Approved Qty for PR documents only if status is Approved
           if (isPRApproved) {
             row.push(item.approvedQty != null ? item.approvedQty : "-");
           }
           
           if (effectiveMode === 'admin') {
             row.push(
               money(item.docPrice),
               money(item.docAmt),
               money(item.itemCost),
               money((Number(item.docQty) || 0) * (Number(item.itemCost) || 0))
             );
           }
           
           return row;
         });

        // Add totals
        const totalQty = filteredItems.reduce(
          (sum, item) => sum + (item.docQty || 0),
          0
        );
        const totalApprovedQty = isPRApproved 
          ? filteredItems.reduce(
              (sum, item) => sum + (parseFloat(item.approvedQty) || 0),
              0
            )
          : null;
        const totalAmt = filteredItems.reduce(
          (sum, item) => sum + (parseFloat(item.docAmt) || 0),
          0
        );

                 const totalsRow = isTke
           ? ["", "", "Grand Total", "", "", filteredItems.reduce((sum, item) => sum + (Number(item.countForTotal) || 0), 0)]
           : ["", "", "Grand Total", "", totalQty];
         if (isPRApproved && totalApprovedQty != null) {
           totalsRow.push(totalApprovedQty);
         }
         if (!isTke && effectiveMode === 'admin') {
           totalsRow.push("", money(totalAmt), "", "");
         }
        const totalsData = [totalsRow];

        // Add signature section for GRN and GTO
        const signatureData = [];
        if (documentType === 'grn' || documentType === 'gto') {
          signatureData.push(
            [""],
            ["Authorised Signature:"],
            ["Sender:"],
            ["Delivery Man:"],
            ["Receiver:"],
            ["Remarks:"]
          );
        }

        // Combine all data
        const excelData = [
          ...headerData,
          ...tableHeaders,
          ...itemsData,
          [""],
          ...totalsData,
          ...signatureData,
        ];

        const worksheet = XLSX.utils.aoa_to_sheet(excelData);

        const columnWidths = (
          currentColumnConfig.widths || currentColumnConfig.headers.map(() => 14)
        ).map((width) => ({ wch: width }));
        worksheet["!cols"] = columnWidths;

        XLSX.utils.book_append_sheet(
          workbook,
          worksheet,
          `${config.docType} Details`.slice(0, 31)
        );
        const excelBuffer = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
        saveAs(
          new Blob([excelBuffer], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }),
          `${fileName}.xlsx`
        );
        toast.success("Excel downloaded");
        break;
      }

      case "pdf":
        try {
          document.documentElement.classList.add("pdf-export-full");
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const printArea = document.querySelector("#printable-content");
          let layout = { cssHeight: 0, rowBottoms: [], headers: [] };
          const captureWidth = Math.ceil(
            Math.max(printArea.scrollWidth, printArea.offsetWidth)
          );
          const captureHeight = Math.ceil(
            Math.max(printArea.scrollHeight, printArea.offsetHeight)
          );

          const canvas = await html2canvas(printArea, {
            scale: 2,
            useCORS: true,
            logging: false,
            backgroundColor: "#ffffff",
            removeContainer: true,
            allowTaint: true,
            windowWidth: captureWidth,
            windowHeight: captureHeight,
            onclone: (clonedDoc) => {
              clonedDoc.documentElement.classList.add("pdf-export-full");
              const clonedElement =
                clonedDoc.querySelector("#printable-content");
              if (clonedElement) {
                clonedElement.style.width = "210mm";
                clonedElement.style.maxWidth = "210mm";
                clonedElement.style.boxSizing = "border-box";
                clonedElement.style.margin = "0";
                clonedElement.style.padding = "6mm";
                clonedElement.style.overflow = "visible";
                clonedElement.querySelectorAll("table").forEach((table) => {
                  table.style.tableLayout = "fixed";
                  table.style.width = "100%";
                  table.style.maxWidth = "100%";
                  table.style.marginBottom = "0";
                });
                void clonedElement.offsetHeight;
                layout = measurePrintLayout(clonedElement);
              }
            },
          });

          const pdf = new jsPDF({
            orientation: "portrait",
            unit: "mm",
            format: "a4",
          });

          const pageWidth = pdf.internal.pageSize.getWidth();
          const pageHeight = pdf.internal.pageSize.getHeight();
          const scaleY = layout.cssHeight > 0 ? canvas.height / layout.cssHeight : 1;
          const pages = pdfPageSlices(
            canvas.height,
            (canvas.width * pageHeight) / pageWidth,
            layout.rowBottoms.map((y) => y * scaleY),
            layout.headers.map((band) => ({
              top: band.top * scaleY,
              bottom: band.bottom * scaleY,
            }))
          );
          paintPdfPages(
            pdf,
            canvas,
            pages.length ? pages : [{ start: 0, end: canvas.height, header: null }]
          );
          pdf.save(`${fileName}.pdf`);

          toast.success("PDF generated successfully");
        } catch (error) {
          console.error("PDF generation error:", error);
          toast.error("Failed to generate PDF");
        } finally {
          document.documentElement.classList.remove("pdf-export-full");
        }
        break;

      case "word": {
        const source = document.querySelector("#printable-content");
        const clone = source?.cloneNode(true);
        if (clone) {
          clone.querySelectorAll(".print-preview-screen-table").forEach((el) => el.remove());
          clone.querySelectorAll(".print-preview-full-table").forEach((el) => {
            el.classList.remove("hidden");
            el.style.display = "block";
          });
        }
        const inner = clone ? clone.innerHTML : (source?.innerHTML ?? "");
        const htmlContent = `
          <html>
            <head>
              <meta charset="utf-8">
              <style>
                table { border-collapse: collapse; width: 100%; }
                th, td { border: 1px solid black; padding: 5px; }
                th { background-color: #f0f0f0; }
              </style>
            </head>
            <body>
              ${inner}
            </body>
          </html>
        `;

        const blob = new Blob([htmlContent], { type: "application/msword" });
        saveAs(blob, `${fileName}.doc`);
        break;
      }

      default:
        toast.error("Choose Excel, PDF, or Word");
    }
    } catch (error) {
      console.error("Export error:", error);
      toast.error("Download failed");
    }
  };

  const handlePrint = () => {
    window.print();
  };

  // Show loader while data is being fetched
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 text-gray-500 animate-spin" />
        <span className="text-gray-600 mt-4 text-sm">Loading document details...</span>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-4">
      <div className="print:hidden mb-6">
     
        
        <div className="flex items-center justify-between border-b pb-4">
          <Button
            variant="ghost"
            onClick={() => navigate(-1)}
            className="gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Button>

                  <div className="flex items-center gap-2">
          {/* Mode Selector - Available for all users */}
        <div className="flex justify-start">
          <Select value={selectedMode} onValueChange={(value) => {
            console.log('Mode changed from', selectedMode, 'to', value);
            setSelectedMode(value);
            setHasManuallySelectedMode(true); // Mark that user manually selected mode
          }}>
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="Select Mode" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="user">User Print Preview</SelectItem>
              {isAdminMode && <SelectItem value="admin">Admin Print Preview</SelectItem>}
            </SelectContent>
          </Select>
        </div>
            <Input
              placeholder="Search in document..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-[200px]"
            />

            <Select value={zoom} onValueChange={handleZoomChange}>
              <SelectTrigger className="w-[120px]">
                <SelectValue placeholder="Zoom" />
              </SelectTrigger>
              <SelectContent>
                {ZOOM_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex items-center gap-2">
              <Select value={exportFormat || "excel"} onValueChange={(value) => setExportFormat(value)}>
                <SelectTrigger className="w-[100px]">
                  <SelectValue>
                    {exportFormat === "pdf" ? "PDF" : exportFormat === "word" ? "Word" : "Excel"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="excel">Excel</SelectItem>
                  <SelectItem value="pdf">PDF</SelectItem>
                  <SelectItem value="word">Word</SelectItem>
                </SelectContent>
              </Select>

              <Button
                variant="outline"
                onClick={() => handleExport(exportFormat || "excel")}
                className="flex items-center gap-2"
              >
                <Download className="h-4 w-4" />
                Download
              </Button>
            </div>

            <div className="flex items-center gap-1 border-l pl-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm min-w-[80px] text-center">
                {currentPage} / {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
                disabled={currentPage === totalPages}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <Button onClick={handlePrint} variant="outline">
              <Printer className="h-4 w-4 mr-2" />
              Print
            </Button>
          </div>
        </div>
      </div>

      <div
        id="printable-content"
        className="print-content max-w-6xl mx-auto p-6 border rounded-lg"
        style={{
          '@media print': {
            maxWidth: 'none',
            padding: '10px',
            margin: '0',
            border: 'none'
          }
        }}
      >
        <div className="print-preview-on-screen-header block print:hidden">
        <div className="text-center mb-6 print-header">
          {titles ? (
            <>
              <h2 className="font-bold">{titles.companyHeader1}</h2>
              <p className="text-sm">{titles.companyHeader2}</p>
              <p className="text-sm">{titles.companyHeader3}</p>
              <p className="text-sm">{titles.companyHeader4}</p>
            </>
          ) : (
            <>
              <h2 className="font-bold">{userDetails?.siteName}</h2>
              <p className="text-sm">{userDetails?.siteAddress}</p>
              <p className="text-sm">
                {userDetails?.siteCity} {userDetails?.sitePostCode}
              </p>
              <p className="text-sm">Tel: {userDetails?.sitePhone}</p>
            </>
          )}
        </div>



        <div className="bg-gray-100 py-2 px-4 mb-6 print-title">
          <div className="flex justify-between items-center">
            <h3 className="font-bold text-lg">{finalTitle}</h3>
          </div>
        </div>

        {/* Dynamic document fields */}
        <div className="print-fields">
          {renderDocumentFields({ ...config, fields: finalFields }, documentData)}
        </div>
        </div>

        {/* Screen: paginated preview (hidden when printing) */}
        <div className="print-preview-screen-table block print:hidden">
        <table className="w-full max-w-full table-fixed text-sm border-collapse mb-6 print-table">
          <colgroup>
            {columnPercents.map((width, index) => (
              <col key={index} style={{ width }} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-y bg-gray-50">
              {currentColumnConfig.headers.map((header, index) => (
                <th
                  key={index}
                  className={`py-2 px-1 align-bottom break-words text-${currentColumnConfig.alignments[index] || "left"} font-semibold`}
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {currentItems.map((item, index) =>
              renderLineItemRow(item, (currentPage - 1) * SCREEN_ITEMS_PER_PAGE + index + 1)
            )}

            {currentPage === totalPages && renderGrandTotalRow()}

            {(documentType === "grn" || documentType === "gto") && renderSignatureRows()}
          </tbody>
        </table>
        </div>

        {/* Print / PDF / Word: PRINT_ITEMS_PER_PAGE lines per sheet; preview pager uses SCREEN_ITEMS_PER_PAGE; grand total + signature on last print sheet only */}
        <div className="print-preview-full-table hidden print:block">
          {printChunks.map((chunk, chunkIndex) => {
            const isLastChunk = chunkIndex === printChunks.length - 1;
            const rowOffset = chunkIndex * PRINT_ITEMS_PER_PAGE;
            return (
              <div
                key={chunkIndex}
                className={`print-doc-page mb-6 ${!isLastChunk ? "print-doc-page-break" : ""}`}
              >
                {chunkIndex === 0 && renderPrintDocumentHeader()}
                <table className="w-full max-w-full table-fixed text-xs border-collapse mb-6 print-table">
                  <colgroup>
                    {columnPercents.map((width, index) => (
                      <col key={`print-col-${chunkIndex}-${index}`} style={{ width }} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr className="border-y bg-gray-50">
                      {currentColumnConfig.headers.map((header, index) => (
                        <th
                          key={index}
                          className={`py-2 px-1 align-bottom break-words text-${currentColumnConfig.alignments[index] || "left"} font-semibold`}
                        >
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {chunk.map((item, i) => renderLineItemRow(item, rowOffset + i + 1))}
                    {isLastChunk && renderGrandTotalRow()}
                    {isLastChunk && renderSignatureRows()}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>

        {/* Custom footer if provided */}
        {customFooter && (
          <div className="mt-4">
            {customFooter}
          </div>
        )}

        {/* Signature Section is now displayed in the table on every page */}
      </div>
    </div>
  );
}

export default PrintPreview;
