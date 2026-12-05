/**
 * Pre-escalation checklists per category.
 *
 * ASSUMPTION: these are written from the ticket descriptions and the engineering
 * verdicts in the data, not from RideOps' real runbooks (which we do not have).
 * They are meant to be edited by the support lead and engineering manager together.
 *
 * - checks:   things L1 verifies and can usually fix without engineering
 * - required: details engineering needs; the escalation note will not be ready without them
 */
export interface Checklist {
  checks: string[];
  required: string[];
  notEng?: string;
}

export const CHECKLISTS: Record<string, Checklist> = {
  "Roster / booking not syncing": {
    checks: [
      "Booking cutoff setting and its effective date match what the client expects",
      "Employee is active and mapped to the right shift, site and team",
      "Roster was regenerated after the last booking or cutoff change",
      "If uploaded via Excel, the upload log shows no rejected rows",
    ],
    required: [
      "2 or 3 sample employee IDs that are affected",
      "Shift date and time",
      "How the booking was made (employee app, admin, Excel upload) and when",
      "Screenshot of the roster showing the problem",
    ],
  },
  "Live tracking / GPS incorrect": {
    checks: [
      "Driver app is on the latest version and has location permission set to 'always'",
      "Cab was not in a known low-network stretch at that time",
      "Tracking link has not expired and the viewer's role can open it",
    ],
    required: [
      "Trip ID and cab number",
      "Exact time window of the wrong location",
      "Driver phone model and app version",
      "Screenshot of the map or employee app",
    ],
  },
  "Report export failing": {
    checks: [
      "Date range is within the supported limit (ranges over 15 days have failed before)",
      "User's role has access to this report",
      "Scheduled reports are set to the right email and not landing in spam",
    ],
    required: [
      "Report name and the filters used",
      "Time of the failed attempt and the user's email",
      "Error message or screenshot",
    ],
  },
  "OTP / boarding issue": {
    checks: [
      "OTP boarding is enabled for this site and shift",
      "Employee phone number on file is correct",
      "Driver app version is current",
    ],
    required: ["Trip ID and employee ID", "Time the OTP was entered", "Driver app version"],
  },
  "Billing / invoice discrepancy": {
    checks: [
      "Rate card and its effective date are right for this vendor",
      "Dead-km and toll rules in the contract match what was charged",
      "Disputed trips are really cancelled or no-show in the trip log",
    ],
    required: ["Invoice number", "List of disputed trip IDs", "Expected amount vs charged amount"],
  },
  "Login / access issue": {
    checks: ["User's role and module permissions", "SSO or email mapping", "Account is not locked or expired"],
    required: ["User email and role", "Exact error message", "Time of the failed login"],
  },
  "Employee address / geocode change": {
    checks: [
      "Address change was approved",
      "Geocode pin sits on the new address",
      "Roster was regenerated after the change",
    ],
    required: ["Employee ID", "Old and new address", "Date the change should apply from"],
  },
  "Cab delay / no-show complaint": {
    checks: ["Trip log and driver call records", "Vendor has been informed through the vendor channel"],
    required: ["Trip ID, cab number and scheduled time", "What the trip log shows"],
    notEng: "This is usually a vendor or operations issue, not a software bug.",
  },
  "How-to / feature request": {
    checks: ["Help article or known setting covers the request"],
    required: ["What the client is trying to do"],
    notEng: "Answer how-to questions at L1 and log feature requests for product, not engineering.",
  },
  "Driver / vehicle compliance docs": {
    checks: ["Document expiry and upload status in the vendor module"],
    required: ["Driver or vehicle ID", "Document type"],
    notEng: "Compliance documents are normally handled by operations.",
  },
};

export const FALLBACK: Checklist = {
  checks: ["Reproduce the issue yourself or on a screen share"],
  required: ["Steps to reproduce", "Affected IDs and time", "Screenshot"],
};
