import { useEffect } from "react";

const PREFIX = "inventory-list:";
const LOCKED_WHERE = ["storeNo", "movCode", "itemsiteCode"];

export function readListMemory(key) {
  try {
    const raw = sessionStorage.getItem(`${PREFIX}${key}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/** Restore a saved list page. The current site and document type stay in force. */
export function mergeRememberedPagination(defaults, saved) {
  if (!saved || typeof saved !== "object") return defaults;
  const where = { ...defaults.where, ...(saved.where || {}) };
  for (const field of LOCKED_WHERE) {
    if (Object.prototype.hasOwnProperty.call(defaults.where || {}, field)) {
      where[field] = defaults.where[field];
    }
  }
  const skip = Number(saved.skip);
  const limit = Number(saved.limit);
  return {
    ...defaults,
    where,
    like: saved.like ?? null,
    skip: Number.isFinite(skip) && skip >= 0 ? skip : 0,
    limit: Number.isFinite(limit) && limit > 0 ? limit : defaults.limit,
    order:
      typeof saved.order === "string" && saved.order
        ? saved.order
        : defaults.order,
  };
}

export function useSaveListMemory(key, snapshot) {
  const serialized = JSON.stringify(snapshot);
  useEffect(() => {
    try {
      sessionStorage.setItem(`${PREFIX}${key}`, serialized);
    } catch {
      // The list still works when this tab cannot store more data.
    }
  }, [key, serialized]);
}
