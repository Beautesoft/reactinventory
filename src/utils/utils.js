import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import apiService from "@/services/apiService";

export const buildFilterQuery = (pagination) => {
  console.log(pagination, "pagina");
  const params = [];
  let andIndex = 0;

  // Handle regular where conditions
  if (pagination.where && typeof pagination.where === "object") {
    Object.entries(pagination.where).forEach(([key, value]) => {
      if (value !== null && value !== undefined) {
        params.push(
          `filter[where][${encodeURIComponent(key)}]=${encodeURIComponent(
            value
          )}`
        );
      }
    });
  }

  // Handle whereArray conditions with AND
  if (pagination.whereArray && typeof pagination.whereArray === "object") {
    Object.entries(pagination.whereArray).forEach(([key, value]) => {
      console.log(key, value, "key");

      if (Array.isArray(value) && value.length > 0) {
        console.log(key, value, "key");
        if (key === "department") {
          let inqIndex = 0;

          if (value.length > 1) {
            value.forEach((item, index) => {
              params.push(
                `filter[where][${encodeURIComponent(
                  key
                )}][inq]=${encodeURIComponent(item)}`
              );
              inqIndex++;
            });
          } else {
            let val = value[0];

            params.push(
              `filter[where][${encodeURIComponent(key)}]=${encodeURIComponent(
                val
              )}`
            );
            // value.forEach((item, index) => {
            //   params.push(
            //     `filter[where][${key}][inq]=${encodeURIComponent(
            //       item
            //     )}`
            //   );
            // });
          }
          andIndex++;

          // Handle department with OR inside AND
          // value.forEach((item, index) => {
          //   params.push(
          //     `filter[where][and][${andIndex}][or][${index}][${key}]=${encodeURIComponent(
          //       item
          //     )}`
          //   );
          // });
        } else if (key === "brand" || key === "range") {
          let inqIndex = 0;

          console.log(key, "key1");
          if (value.length === 1) {
            console.log(key, value, "key");

            let val = value[0];
            params.push(`filter[where][${key}]=${encodeURIComponent(val)}`);
          } else {
            value.forEach((item, index) => {
              params.push(
                `filter[where][${key}][inq]=${encodeURIComponent(item)}`
              );
              inqIndex++;
            });
          }

          // Send full array as a JSON string for inq
          // params.push(
          //   `filter[where][and][${andIndex}][${key}][inq]=${encodeURIComponent(JSON.stringify(value))}`
          // );
          // params.push(
          //   `filter[where][${key}][inq]=${encodeURIComponent(
          //     value
          //   )}`
          // );
          andIndex++;
        } else {
          // Handle other arrays with AND
          value.forEach((item, index) => {
            params.push(
              `filter[where][and][${andIndex}][${key}]=${encodeURIComponent(
                item
              )}`
            );
          });
          andIndex++;
        }
      }
    });
  }

  // Handle like conditions
  if (pagination.like && typeof pagination.like === "object") {
    let orIndex = 0;
    Object.entries(pagination.like).forEach(([key, value]) => {
      if (value !== null && value !== undefined && value !== "") {
        params.push(
          `filter[where][or][${orIndex}][${encodeURIComponent(
            key
          )}][like]=${encodeURIComponent(`%${value}%`)}`
        );
      }
      orIndex++;
    });
    andIndex++;
  }

  // Handle pagination
  if (pagination.skip !== null && pagination.skip !== undefined) {
    params.push(`filter[skip]=${encodeURIComponent(pagination.skip)}`);
  }

  if (pagination.limit !== null && pagination.limit !== undefined) {
    params.push(`filter[limit]=${encodeURIComponent(pagination.limit)}`);
  }

  if (pagination.order?.toString().trim()) {
    params.push(`filter[order]=${encodeURIComponent(pagination.order)}`);
  }

  return params.length ? "?" + params.join("&") : "";
};

export const buildCountQuery = (pagination) => {
  const params = [];

  if (pagination.where && typeof pagination.where === "object") {
    Object.entries(pagination.where).forEach(([key, value]) => {
      if (value !== null && value !== undefined) {
        if (Array.isArray(value)) {
          // Handle array values
          if (value.length > 0) {
            value.forEach((item, index) => {
              params.push(
                `[where][or][${index}][${encodeURIComponent(
                  key
                )}]=${encodeURIComponent(item)}`
              );
            });
          }
        } else {
          // Handle non-array values
          params.push(
            `[where][${encodeURIComponent(key)}]=${encodeURIComponent(value)}`
          );
        }
      }
    });
  }

  if (pagination.like && typeof pagination.like === "object") {
    Object.entries(pagination.like).forEach(([key, value], i) => {
      if (value !== null && value !== undefined && value !== "") {
        params.push(
          `[where][or][${i}][${encodeURIComponent(
            key
          )}][like]=${encodeURIComponent(`%${value}%`)}`
        );
      }
    });
  }

  return params.length ? "?" + params.join("&") : "";
};

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function buildFilterObject(pagination) {
  const filter = { where: { and: [] } };

  // Handle regular where conditions first
  if (pagination.where) {
    Object.entries(pagination.where).forEach(([key, value]) => {
      if (value !== null && value !== undefined) {
        filter.where.and.push({ [key]: value });
      }
    });
  }

  // Handle whereArray with AND and inq
  if (pagination.whereArray) {
    Object.entries(pagination.whereArray).forEach(([key, value]) => {
      if (Array.isArray(value) && value.length > 0) {
        // For department, brand, or range
        if (key === "department" || key === "brand" || key === "range") {
          if (value.length === 1) {
            filter.where.and.push({ [key]: value[0] });
          } else {
            filter.where.and.push({ [key]: { inq: value } });
          }
        } else {
          // For other arrays, keep the original AND behavior
          value.forEach((item) => {
            filter.where.and.push({ [key]: item });
          });
        }
      }
    });
  }

  // Handle like conditions for search
  if (pagination.like) {
    const orClauses = [];
    Object.entries(pagination.like).forEach(([key, value]) => {
      if (value) {
        orClauses.push({ [key]: { like: `%${value}%` } });
      }
    });
    if (orClauses.length > 0) {
      filter.where.and.push({ or: orClauses });
    }
  }

  // Handle pagination params
  if (pagination.skip !== undefined) {
    filter.skip = pagination.skip;
  }
  if (pagination.limit !== undefined) {
    filter.limit = pagination.limit;
  }
  if (pagination.order) {
    filter.order = pagination.order;
  }

  return filter;
}

export const buildCountObject = (pagination) => {
  const filter = { where: { and: [] } };

  // Handle regular where conditions first
  if (pagination.where) {
    Object.entries(pagination.where).forEach(([key, value]) => {
      if (value !== null && value !== undefined) {
        filter.where.and.push({ [key]: value });
      }
    });
  }

  // Handle whereArray with AND and inq
  if (pagination.whereArray) {
    Object.entries(pagination.whereArray).forEach(([key, value]) => {
      if (Array.isArray(value) && value.length > 0) {
        // For department, brand, or range
        if (key === "department" || key === "brand" || key === "range") {
          if (value.length === 1) {
            filter.where.and.push({ [key]: value[0] });
          } else {
            filter.where.and.push({ [key]: { inq: value } });
          }
        } else {
          // For other arrays, keep the original AND behavior
          value.forEach((item) => {
            filter.where.and.push({ [key]: item });
          });
        }
      }
    });
  }

  // Handle like conditions for search
  if (pagination.like) {
    const orClauses = [];
    Object.entries(pagination.like).forEach(([key, value]) => {
      if (value) {
        orClauses.push({ [key]: { like: `%${value}%` } });
      }
    });
    if (orClauses.length > 0) {
      filter.where.and.push({ or: orClauses });
    }
  }

  return filter;
};

// Set a cookie with a specified expiration date
export const setCookie = (name, value, days = "3") => {
  const date = new Date();
  date.setTime(date.getTime() + days * 24 * 60 * 60 * 1000); // Set expiration time
  const expires = "expires=" + date.toUTCString();
  document.cookie = `${name}=${value}; ${expires}; path=/`; // Store cookie with path set to root
};

// Get a cookie by name
export const getCookie = (name) => {
  const nameEQ = name + "=";
  const ca = document.cookie.split(";");
  for (let i = 0; i < ca.length; i++) {
    let c = ca[i];
    while (c.charAt(0) == " ") c = c.substring(1, c.length);
    if (c.indexOf(nameEQ) == 0) return c.substring(nameEQ.length, c.length);
  }
  return null;
};

// Delete a cookie by name
export const deleteCookie = (name) => {
  document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/`; // Set expired date to delete cookie
};

export const queryParamsGenerate = (filter) => {
  let query = {
    where: {},
  };

  // Handle filter keys like where conditions
  Object.keys(filter).forEach((key) => {
    if (filter[key] !== "" && (filter[key] || filter[key] === 0)) {
      query.where[key] = filter[key];
    }
  });

  //  Handle special keys separately
  if (filter.skip && filter.page && filter.limit) {
    query.skip = filter.page * filter.limit;
  }
  if (filter.limit) {
    query.limit = filter.limit;
  }
  if (filter.order) {
    query.order = filter.order;
  }
  if (filter.fields) {
    query.fields = filter.fields;
  }

  // Check if 'where' is empty and there are no other filters (skip, limit, etc.)
  if (
    Object.keys(query.where).length === 0 &&
    !query.skip &&
    !query.limit &&
    !query.order &&
    !query.fields
  ) {
    return ""; // Return empty string if no filters are provided
  }

  let queryString = encodeURIComponent(JSON.stringify(query));
  return `?filter=${queryString}`;
};

export const stockHdrs = {
  docNo: "",
  docDate: "",
  docStatus: 0,
  supplyNo: "",
  docRef1: "",
  docRef2: "",
  docTerm: "",
  storeNo: "BeateSoft salon",
  docRemk1: "",
  postDate: "",
  createUser: "kk",
};

export const format_Date = (dateString) => {
  if (!dateString) return "-";

  try {
    let date;
    
    // Handle different date formats
    if (typeof dateString === 'string') {
      // Handle "21/11/2025 12:00:00 AM" format
      if (dateString.includes('/')) {
        const parts = dateString.split(' ')[0].split('/');
        if (parts.length === 3) {
          // Format: DD/MM/YYYY
          const day = parseInt(parts[0]);
          const month = parseInt(parts[1]) - 1; // Month is 0-indexed
          const year = parseInt(parts[2]);
          date = new Date(year, month, day);
        }
      } else {
        // Handle ISO format or other standard formats
        date = new Date(dateString);
      }
    } else {
      date = new Date(dateString);
    }

    if (isNaN(date.getTime())) return "-";

    const day = date.getDate().toString().padStart(2, "0");
    const month = (date.getMonth() + 1).toString().padStart(2, "0");
    const year = date.getFullYear();

    return `${day}/${month}/${year}`;
  } catch (error) {
    console.error("Date formatting error:", error);
    return "-";
  }
};

// Helper function to format current date in DD/MM/YYYY format
export const formatCurrentDate = () => {
  const today = new Date();
  const day = today.getDate().toString().padStart(2, "0");
  const month = (today.getMonth() + 1).toString().padStart(2, "0");
  const year = today.getFullYear();
  return `${day}/${month}/${year}`;
};

// Default reporting window for movement-style reports: the whole previous
// calendar month, as YYYY-MM-DD (the shape <input type="date"> expects).
// Built from local date parts on purpose: new Date().toISOString() would shift
// a day for UTC+8 users before 08:00 local time.
export const defaultMovementDateRange = (today = new Date()) => {
  const year = today.getFullYear();
  const month = today.getMonth(); // 0-indexed; -1/0 roll over correctly
  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 0); // day 0 = last day of the previous month

  const toIso = (date) =>
    `${date.getFullYear()}-${(date.getMonth() + 1)
      .toString()
      .padStart(2, "0")}-${date.getDate().toString().padStart(2, "0")}`;

  return { fromDate: toIso(start), toDate: toIso(end) };
};

// User Authorization Utilities
export const getUserAuthorizations = () => {
  try {
    const authData = localStorage.getItem("userAuthorizations");
    return authData ? JSON.parse(authData) : [];
  } catch (error) {
    console.error("Error parsing user authorizations:", error);
    return [];
  }
};

export const hasUserAuthorization = (authCode) => {
  const userAuths = getUserAuthorizations();
  const auth = userAuths.find(a => a.Code === authCode);
  return auth && auth.Active === "Y";
};

// Enhanced function to check authorization with "starts with" logic for names
export const hasUserAuthorizationByName = (authName) => {
  const userAuths = getUserAuthorizations();
  // Find authorization where the Name starts with the provided authName
  const auth = userAuths.find(a => a.Name && a.Name.startsWith(authName));
  return auth && auth.Active === "Y";
};

// Menu item to authorization code mapping (aligned with API form codes)
export const MENU_AUTH_MAPPING = {
  "Goods Receive Note": "F10001",
  "Goods Transfer Out": "F10002",
  "Goods Transfer In": "F10003",
  "Goods Return Note": "F10004",
  "Stock Adjustment": "F10005",
  "Stock Usage Memo": "F10010",
  "Stock Take": "F10015",
  "Stock Balance": "F10009",
  "Stock Balance Report": "F10014",
  "Stock Movement": "F10013",
  "Stock Movement Report": "F10011",
  "Purchase Requisition": "F10012",
  "Item Master": "F10016",
  "Replenishment Report": "F10017",
  Replenishment: "F10017",
};

export const checkMenuAuthorization = (menuTitle) => {
  const authCode = MENU_AUTH_MAPPING[menuTitle];
  if (!authCode) return true; // If no auth code mapped, allow access
  return hasUserAuthorization(authCode);
};

// Function to get dynamic APP_CONFIG with user-specific overrides
export const getAppConfig = () => {
  // Get base config from window.APP_CONFIG
  const baseConfig = window.APP_CONFIG || {};
  
  // Get user details from localStorage
  const userDetails = JSON.parse(localStorage.getItem("userDetails") || "{}");
  
  const batchOn = userDetails.batchNo === "True" ? "Yes" : "No";

  // Create config with user-specific overrides for settings only
  const dynamicConfig = {
    ...baseConfig, // Keep all existing config (API URLs, etc.)
    // Override only the user-specific settings
    BATCH_NO: batchOn,
    EXPIRY_DATE: "Yes", 
    AUTO_POST: userDetails.autoPost === "True" ? "Yes" : "No",
    DEFAULT_EXPIRY_DAYS: parseInt(userDetails.defaultExpiryDays, 10) || 365,
    ManualBatchSelection: userDetails.manualBatchSelection === "True",
    BATCH_SNO: userDetails.batchSNo === "True" ? "Yes" : "No",
    PR_USE_DELIVERY_ORDER: userDetails.prUseDeliveryOrder === "True",
  };
  
  return dynamicConfig;
};

// Helper function to get a specific config value with user override
export const getConfigValue = (key) => {
  const config = getAppConfig();
  return config[key];
};

export const VOID_DOC_STATUS = 4;

export function isVoidDocStatus(status) {
  return status === VOID_DOC_STATUS || status === String(VOID_DOC_STATUS);
}

export function isPostedDocStatus(status, movCode) {
  if (isVoidDocStatus(status)) return false;
  if (movCode === "TKE") {
    return status === 1 || status === "1" || status === 7 || status === "7";
  }
  return status === 7 || status === "7";
}

export function docStatusLabel(status, type) {
  if (isVoidDocStatus(status)) return "Void";
  if (type === "tke") {
    if (status === 2 || status === "2") return "Approved";
    if (status === 1 || status === "1" || status === 7 || status === "7") {
      return "Posted";
    }
    if (status === 3 || status === "3") return "Rejected";
    return "Open";
  }
  if (status === 7 || status === "7") return "Posted";
  return "Open";
}

export function isItemSiteActive(site) {
  const v = site?.itemsiteIsactive;
  return v === true || v === "True" || v === "true" || v === 1 || v === "1";
}

export function filterActiveItemSites(sites = []) {
  return (Array.isArray(sites) ? sites : []).filter(isItemSiteActive);
}

/**
 * True when the signed-in user's site is the HQ site.
 *
 * HQ users may create stock transfers between ANY two outlets: the GTO
 * "From Store" and the GTI "To Store" become selectable instead of being
 * locked to the site they logged in with. Outlet users keep the previous
 * locked behaviour.
 *
 * Detection order:
 *  1. Exact (case/whitespace-insensitive) match against the HQ site code the
 *     login API returns as `HQSiteCode`.
 *  2. Fallback: the site code itself looks like an HQ site (e.g. "HQ", "ZEHQ").
 *
 * Always returns a boolean, so callers can use it directly in `disabled={...}`.
 */
/** Resolve a site code to display name using ItemSitelists options or login siteName. */
export function resolveSiteName(siteCode, siteOptions = [], fallback = "") {
  if (!siteCode) return fallback || "-";

  if (Array.isArray(siteOptions) && siteOptions.length > 0) {
    const match = siteOptions.find(
      (site) => site.value === siteCode || site.itemsiteCode === siteCode
    );
    if (match?.label || match?.itemsiteDesc) {
      return match.label || match.itemsiteDesc;
    }
  }

  if (fallback) return fallback;

  try {
    const userDetails = JSON.parse(localStorage.getItem("userDetails") || "{}");
    if (userDetails.siteCode === siteCode && userDetails.siteName) {
      return userDetails.siteName;
    }
  } catch {
    // ignore parse errors
  }

  return siteCode;
}

export function isHqUser(userDetails) {
  if (!userDetails) return false;

  const normalize = (value) =>
    typeof value === "string" ? value.trim().toUpperCase() : "";

  const siteCode = normalize(userDetails.siteCode);
  if (!siteCode) return false;

  const hqSiteCode = normalize(userDetails.HQSiteCode);
  if (hqSiteCode && hqSiteCode === siteCode) return true;

  return siteCode.includes("HQ");
}

// Currency utility functions
export const getActiveCurrency = () => {
  const userDetails = JSON.parse(localStorage.getItem("userDetails") || "{}");
  return userDetails.currencyCode || "$";
};

export const getCurrencyName = () => {
  const userDetails = JSON.parse(localStorage.getItem("userDetails") || "{}");
  return userDetails.currencyName || "USD";
};

export const formatCurrency = (amount) => {
  const currencyCode = getActiveCurrency();
  return `${currencyCode} ${amount.toLocaleString()}`;
};

// Normalize expiry date to YYYY-MM-DD format for consistent comparison
// Returns normalized date string or null for empty/null/undefined values
export const normalizeExpDate = (dateStr) => {
  console.log("🔍 normalizeExpDate input:", { dateStr, type: typeof dateStr, isArray: Array.isArray(dateStr) });
  
  // Handle null, undefined, or non-string types
  if (!dateStr || dateStr === "" || dateStr === "null" || dateStr === "undefined") {
    console.log("🔍 normalizeExpDate: returning null (empty/falsy)");
    return null;
  }

  // Convert to string if it's not already a string
  let dateString;
  if (typeof dateStr === 'string') {
    dateString = dateStr;
  } else if (dateStr instanceof Date) {
    dateString = dateStr.toISOString();
  } else {
    // Try to convert to string
    dateString = String(dateStr);
    console.log("🔍 normalizeExpDate: converted to string:", dateString);
  }
  
  // If conversion resulted in "null", "undefined", or empty string, return null
  if (!dateString || dateString === "null" || dateString === "undefined" || dateString.trim() === "") {
    console.log("🔍 normalizeExpDate: returning null (after conversion)");
    return null;
  }

  try {
    // Handle ISO date format (e.g., "2028-12-17T00:00:00.000Z")
    if (dateString.includes('T') || dateString.includes('Z')) {
      const date = new Date(dateString);
      if (!isNaN(date.getTime())) {
        const result = date.toISOString().split('T')[0];
        console.log("🔍 normalizeExpDate: ISO format result:", result);
        return result;
      }
    }
    
    // Handle DD/MM/YYYY format (e.g., "17/12/2028" or "17/12/2028 12:00:00 AM")
    if (dateString.includes('/')) {
      const parts = dateString.split(' ')[0].split('/');
      if (parts.length === 3) {
        const day = parts[0].padStart(2, '0');
        const month = parts[1].padStart(2, '0');
        const year = parts[2];
        const result = `${year}-${month}-${day}`;
        console.log("🔍 normalizeExpDate: DD/MM/YYYY format result:", result);
        return result;
      }
    }
    
    // If it's already in YYYY-MM-DD format, extract just the date part
    if (dateString.includes('-')) {
      // Extract just the date part (YYYY-MM-DD) from YYYY-MM-DD HH:MM:SS or YYYY-MM-DD
      const result = dateString.split(' ')[0].split('T')[0];
      console.log("🔍 normalizeExpDate: YYYY-MM-DD format result:", result);
      return result;
    }
    
    // Try to parse as Date object
    const date = new Date(dateString);
    if (!isNaN(date.getTime())) {
      const result = date.toISOString().split('T')[0];
      console.log("🔍 normalizeExpDate: Date parse result:", result);
      return result;
    }
  } catch (error) {
    console.error("❌ Error normalizing expiry date:", error, { dateStr, dateString });
  }
  
  console.log("🔍 normalizeExpDate: returning null (fallback)");
  return null;
};

/** GRN-style ordMemo4 segment: `YYYY-MM-DD:qty`. Returns null when date cannot be normalized. */
export function formatOrdMemo4Pair(expDate, qty) {
  const normalized = normalizeExpDate(expDate);
  if (!normalized) return null;
  const q = Number(qty) || 0;
  return `${normalized}:${q}`;
}

/** Comma-joined ordMemo4 for batch lines (expDate + quantity fields). */
export function formatOrdMemo4FromBatches(batches) {
  if (!Array.isArray(batches) || !batches.length) return "";
  return batches
    .map((b) =>
      formatOrdMemo4Pair(
        b.expDate ?? b.expdate,
        b.quantity ?? b.qty ?? b.countedQty
      )
    )
    .filter(Boolean)
    .join(",");
}

/** Re-format existing ordMemo4 strings to YYYY-MM-DD:qty (e.g. legacy ISO segments). */
export function normalizeOrdMemo4Storage(memo4) {
  const raw = String(memo4 ?? "").trim();
  if (!raw) return "";
  return raw
    .split(",")
    .map((part) => {
      const trimmed = part.trim();
      if (!trimmed) return "";
      const lastColon = trimmed.lastIndexOf(":");
      if (lastColon <= 0) return trimmed;
      const datePart = trimmed.slice(0, lastColon).trim();
      const qtyPart = trimmed.slice(lastColon + 1);
      return formatOrdMemo4Pair(datePart, qtyPart) || trimmed;
    })
    .filter(Boolean)
    .join(",");
}

// Convert normalized expiry date (YYYY-MM-DD) to ISO format for API payloads
// Returns ISO date string (e.g., "2028-12-17T00:00:00.000Z") or null
export const normalizeExpDateToISO = (dateStr) => {
  if (!dateStr) return null;
  
  // If already in ISO format, return as-is
  if (typeof dateStr === 'string' && (dateStr.includes('T') || dateStr.includes('Z'))) {
    return dateStr;
  }
  
  // If it's in YYYY-MM-DD format, convert to ISO
  if (typeof dateStr === 'string' && dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
    // Create date at midnight UTC
    const date = new Date(dateStr + 'T00:00:00.000Z');
    if (!isNaN(date.getTime())) {
      return date.toISOString();
    }
  }
  
  // Try to normalize first, then convert to ISO
  const normalized = normalizeExpDate(dateStr);
  if (normalized) {
    const date = new Date(normalized + 'T00:00:00.000Z');
    if (!isNaN(date.getTime())) {
      return date.toISOString();
    }
  }
  
  return null;
};

/**
 * Build a code -> description map from an item-master lookup table
 * (ItemDepts / ItemBrands / ItemRanges / ItemDivs / ItemClasses).
 *
 * `Stocks.itemDept`, `itemBrand` and `itemRange` hold CODES; the lookup rows
 * hold the human description in `itmDesc`. Both shapes are accepted so the same
 * helper also works for the `/api/department`-style payloads that use
 * `departmentCode`/`departmentName`.
 *
 * @param {Array<object>} rows lookup rows from the API
 * @returns {Map<string, string>} code -> description
 */
export function buildCodeDescMap(rows = []) {
  const map = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row) continue;
    const code = row.itmCode ?? row.value ?? row.code ?? "";
    const desc = row.itmDesc ?? row.label ?? row.description ?? "";
    if (code === "" || code == null || !desc) continue;
    const key = String(code).trim();
    if (!key || map.has(key)) continue;
    map.set(key, String(desc).trim());
  }
  return map;
}

/**
 * Resolve a stored lookup code to its description for display.
 * Falls back to the code itself (better than an empty cell), and returns "-"
 * only when there is nothing to show at all.
 */
export function resolveCodeDesc(map, code, fallback = "-") {
  if (code === "" || code == null) return fallback;
  const key = String(code).trim();
  if (!key) return fallback;
  return map?.get(key) || key;
}

function normalizeCatalogItemCode(code) {
  return String(code || "").trim().replace(/0000$/, "");
}

/**
 * Index link codes from the already-loaded catalog (GetInvitems).
 * Display-only: callers must not write this onto StkMovdocDtls.
 * Exact key is item code + UOM; item code alone is the fallback.
 */
export function buildLinkCodeLookup(stockRows = []) {
  const byCodeAndUom = new Map();
  const byCode = new Map();

  for (const row of Array.isArray(stockRows) ? stockRows : []) {
    if (!row) continue;
    const code = normalizeCatalogItemCode(row.stockCode || row.itemcode);
    const linkCode = String(row.linkCode || row.LinkCode || "").trim();
    if (!code || !linkCode) continue;

    const uom = String(row.uom || row.itemUom || row.docUom || "").trim();
    if (uom && !byCodeAndUom.has(`${code}|${uom}`)) {
      byCodeAndUom.set(`${code}|${uom}`, linkCode);
    }
    if (!byCode.has(code)) byCode.set(code, linkCode);
  }

  return { byCodeAndUom, byCode };
}

function lineItemCode(item) {
  return normalizeCatalogItemCode(
    item?.itemcode ||
      item?.stockCode ||
      item?.podItemcode ||
      item?.reqdItemcode,
  );
}

/** One display link code per item. The reporting link wins when several exist. */
export function pickDisplayLinkCode(linkRows = []) {
  const byCode = new Map();
  for (const row of linkRows) {
    const code = normalizeCatalogItemCode(row?.itemCode);
    const linkCode = String(row?.linkCode || "").trim();
    if (!code || !linkCode) continue;
    const existing = byCode.get(code);
    if (!existing || row?.rptCodeStatus === true) byCode.set(code, linkCode);
  }
  return byCode;
}

/**
 * Attach link codes for the lines on screen before the table renders.
 * Display only: callers must not write linkCode onto the document.
 */
export async function attachDisplayLinkCodes(lines = []) {
  const codes = [
    ...new Set(
      lines.flatMap((line) => {
        const code = lineItemCode(line);
        return code ? [code, `${code}0000`] : [];
      }),
    ),
  ];
  if (!codes.length) return lines;

  let rows = [];
  try {
    const filter = { where: { itemCode: { inq: codes } } };
    const res = await apiService.get(
      `ItemLinks?filter=${encodeURIComponent(JSON.stringify(filter))}`,
    );
    rows = Array.isArray(res) ? res : [];
  } catch (error) {
    console.error("Failed to load link codes for selected items:", error);
    return lines;
  }

  const byCode = pickDisplayLinkCode(rows);
  return lines.map((line) => {
    if (String(line?.linkCode || "").trim()) return line;
    const linkCode = byCode.get(lineItemCode(line));
    return linkCode ? { ...line, linkCode } : line;
  });
}

export function lookupLinkCode(lookup, item) {
  const direct = String(item?.linkCode || item?.LinkCode || "").trim();
  if (direct) return direct;
  if (!lookup || !item) return "";
  const code = normalizeCatalogItemCode(
    item.itemcode ||
      item.stockCode ||
      item.podItemcode ||
      item.reqdItemcode,
  );
  if (!code) return "";

  const uom = String(item.docUom || item.uom || item.itemUom || "").trim();
  if (uom) {
    const exact = lookup.byCodeAndUom.get(`${code}|${uom}`);
    if (exact) return exact;
  }
  return lookup.byCode.get(code) || "";
}
