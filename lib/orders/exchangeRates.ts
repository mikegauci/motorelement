const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml";

type DayRates = { date: string; perEuro: Map<string, number> };

export function parseEcbRates(xml: string): DayRates[] {
  return Array.from(
    xml.matchAll(/<Cube time=["'](\d{4}-\d{2}-\d{2})["']>([\s\S]*?)<\/Cube>/g),
    ([, date, body]) => {
      const perEuro = new Map([["EUR", 1]]);
      for (const [, currency, rate] of body.matchAll(/currency=["']([A-Z]{3})["'] rate=["']([\d.]+)["']/g)) {
        perEuro.set(currency, Number(rate));
      }
      return { date, perEuro };
    }
  ).sort((a, b) => b.date.localeCompare(a.date));
}

export async function loadEcbRates(): Promise<DayRates[]> {
  const response = await fetch(ECB_URL, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Exchange rates unavailable (${response.status})`);
  const rates = parseEcbRates(await response.text());
  if (rates.length === 0) throw new Error("Exchange rates were empty");
  return rates;
}

export function usdRate(currency: string, day: string, rates: DayRates[]): number {
  if (currency === "USD") return 1;
  const match = rates.find((entry) => entry.date <= day) ?? rates[rates.length - 1];
  const usd = match?.perEuro.get("USD");
  const own = match?.perEuro.get(currency);
  if (!usd || !own) throw new Error(`No exchange rate for ${currency}`);
  return usd / own;
}
