// Copies the ticket CSV from the project root into public/data so the app can load it.
// Looks in the two places the case-study folder layout puts it.
import { existsSync, copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const candidates = [
  resolve(here, "../../../rideops_support_tickets.csv"), // Project/rideops_support_tickets.csv
  resolve(here, "../../rideops_support_tickets.csv"),    // rideops_dashboard/rideops_support_tickets.csv
];
const target = resolve(here, "../src/data/tickets.csv");
const source = candidates.find((p) => existsSync(p));

mkdirSync(dirname(target), { recursive: true });
if (source) {
  copyFileSync(source, target);
  console.log(`[data] using ${source}`);
} else if (existsSync(target)) {
  console.log("[data] project CSV not found, keeping existing src/data/tickets.csv");
} else {
  writeFileSync(target, "");
  console.warn("[data] rideops_support_tickets.csv not found. The app will start empty and ask for an upload.");
}
