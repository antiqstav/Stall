const imperialLocales = ["en-US", "en-LR", "my-MM"];

export function usesImperial(): boolean {
  if (typeof navigator === "undefined") return true;
  return imperialLocales.includes(navigator.language);
}

/** Straight-line distance text. Callers must say what it is measured from. */
export function formatDistance(meters: number, imperial = usesImperial()): string {
  if (imperial) {
    const feet = meters * 3.28084;
    if (feet < 1000) return `${Math.max(10, Math.round(feet / 10) * 10)} ft`;
    const miles = meters / 1609.344;
    return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;
  }
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  const km = meters / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

export function formatMoney(amountMinor: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(amountMinor / 100);
  } catch {
    return `${(amountMinor / 100).toFixed(2)} ${currency}`;
  }
}

export function formatDate(iso: string): string {
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00`) : new Date(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}

export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
