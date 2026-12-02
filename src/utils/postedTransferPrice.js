/** Sign already stored on a Stktrns row. From-store amounts are negative. */
export function transferLineSign(originalAmt, originalQty, fallbackSign) {
  return (
    Math.sign(Number(originalAmt)) ||
    Math.sign(Number(originalQty)) ||
    fallbackSign
  );
}

/** Keep the row's sign when a posted transfer price changes. */
export function signedTransferValues(docQty, docAmt, sign) {
  const qty = Math.abs(Number(docQty)) * sign;
  const amt = Math.abs(Number(docAmt)) * sign;
  return { trnQty: qty, trnAmt: amt, trnCost: amt };
}

/**
 * Running balance after replacing one posted line:
 * current balance, remove the original signed line, add the new signed line.
 */
/** Price-only edit: shift the stored balance cost by the amount difference. */
export function priceOnlyBalanceCost(originalBalCost, originalAmt, newAmt) {
  return Number(originalBalCost) - Number(originalAmt) + Number(newAmt);
}

/** 0 is a valid free-of-charge price. Blank and negative prices are not. */
export function priceFieldError(value) {
  if (value === "" || value == null) return "Price is required";
  const price = Number(value);
  if (!Number.isFinite(price)) return "Price is required";
  if (price < 0) return "Price cannot be negative";
  return "";
}

/** Amount fields for a price-only update. Quantity on the stock row stays as stored. */
export function priceOnlyStockAmounts(original, docAmt, fallbackSign = 1) {
  const sign =
    transferLineSign(original?.trnAmt, original?.trnQty, fallbackSign) ||
    fallbackSign;
  const newAmt = Math.abs(Number(docAmt)) * sign;
  return {
    trnAmt: newAmt,
    trnCost: newAmt,
    trnBalcst: priceOnlyBalanceCost(original?.trnBalcst, original?.trnAmt, newAmt),
  };
}

export function adjustedRunningBalance(
  currentQty,
  currentCost,
  originalQty,
  originalAmt,
  newQty,
  newAmt,
) {
  return {
    trnBalqty: Number(currentQty) - Number(originalQty) + Number(newQty),
    trnBalcst: Number(currentCost) - Number(originalAmt) + Number(newAmt),
  };
}
