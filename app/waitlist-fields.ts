/**
 * What the waitlist asks, in one place. The form reads it, and so must whatever stores the answers:
 * docs/waitlist-backend.md is the contract, and scripts/check-waitlist.mjs tests a backend against it.
 */
export const ROLES = [
  "Resident or fellow",
  "Attending surgeon",
  "Program director",
  "Simulation or education staff",
  "Student",
  "Industry",
  "Other",
] as const;

export const INTERESTS = [
  "Piloting the trainer",
  "Buying a trainer",
  "Research collaboration",
  "Updates only",
] as const;

/** The longest each answer may be, in characters. */
export const LIMITS = { name: 120, email: 200, organization: 160 } as const;

/** The address the form posts to, on the site's own origin. */
export const ENDPOINT = "/api/waitlist";
