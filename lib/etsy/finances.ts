import { etsyShopFetch } from "@/lib/etsy/client";

const HOUR = 60 * 60;
const LEDGER_WINDOW = 7 * 24 * HOUR;
const LEDGER_PAGE = 100;
const LEDGER_MAX_PAGES = 5;
const SEPARATE_LEDGER_TYPES = new Set(["sales_tax", "PAYMENT_GROSS", "PAYMENT_PROCESSING_FEE"]);

type Money = { amount: number; divisor: number } | null | undefined;

type EtsyPayment = {
  amount_fees: Money;
  amount_net: Money;
  adjusted_fees?: Money;
  adjusted_net?: Money;
  currency?: string | null;
  shop_currency?: string | null;
};

type EtsyLedgerEntry = {
  entry_id: number;
  ledger_type: string;
  amount: number;
  reference_id: string | number | null;
  created_timestamp?: number;
  create_date?: number;
};

type Receipt = {
  create_timestamp: number;
  transactions?: Array<{ transaction_id: number; listing_id?: number | null }> | null;
};

interface EtsyFinances {
  currency: string;
  day: string;
  revenue: number;
  fees: number;
}

function units(money: Money) {
  return money ? money.amount / (money.divisor || 100) : null;
}

export function etsyFinances(
  receiptId: string,
  receipt: Receipt,
  payments: EtsyPayment[],
  ledger: EtsyLedgerEntry[]
): EtsyFinances | null {
  if (payments.length === 0) return null;
  let net = 0;
  let processing = 0;
  for (const payment of payments) {
    net += units(payment.adjusted_net) ?? units(payment.amount_net) ?? 0;
    processing += units(payment.adjusted_fees) ?? units(payment.amount_fees) ?? 0;
  }

  const transactions = receipt.transactions ?? [];
  const sale = new Set([receiptId, ...transactions.map((entry) => String(entry.transaction_id))]);
  const listings = new Set(transactions.map((entry) => String(entry.listing_id)));
  const seen = new Set<number>();
  let charged = 0;
  for (const entry of ledger) {
    if (seen.has(entry.entry_id) || SEPARATE_LEDGER_TYPES.has(entry.ledger_type)) continue;
    const reference = String(entry.reference_id);
    const created = entry.created_timestamp ?? entry.create_date ?? 0;
    const renewal =
      entry.ledger_type.startsWith("renew_sold") &&
      listings.has(reference) &&
      Math.abs(created - receipt.create_timestamp) < HOUR;
    if (!renewal && !sale.has(reference)) continue;
    seen.add(entry.entry_id);
    charged -= entry.amount / 100;
  }

  return {
    currency: payments[0].shop_currency || payments[0].currency || "USD",
    day: new Date(receipt.create_timestamp * 1000).toISOString().slice(0, 10),
    revenue: net + processing,
    fees: processing + charged,
  };
}

async function loadLedger(from: number): Promise<EtsyLedgerEntry[]> {
  const to = Math.min(from + LEDGER_WINDOW, Math.floor(Date.now() / 1000));
  const entries: EtsyLedgerEntry[] = [];
  for (let page = 0; page < LEDGER_MAX_PAGES; page += 1) {
    const { results = [] } = await etsyShopFetch<{ results?: EtsyLedgerEntry[] }>(
      `/payment-account/ledger-entries?min_created=${from}&max_created=${to}&limit=${LEDGER_PAGE}&offset=${page * LEDGER_PAGE}`
    );
    entries.push(...results);
    if (results.length < LEDGER_PAGE) return entries;
  }
  throw new Error("Etsy ledger has more entries than expected");
}

export async function getEtsyFinances(receiptId: string): Promise<EtsyFinances | null> {
  if (!/^\d+$/.test(receiptId)) return null;
  const [receipt, payments] = await Promise.all([
    etsyShopFetch<Receipt>(`/receipts/${receiptId}`),
    etsyShopFetch<{ results?: EtsyPayment[] }>(`/receipts/${receiptId}/payments`),
  ]);
  const ledger = await loadLedger(receipt.create_timestamp - HOUR);
  return etsyFinances(receiptId, receipt, payments.results ?? [], ledger);
}
