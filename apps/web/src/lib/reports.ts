import { type User, db, newId, save } from "./store";
import { notify } from "./notifications";
import { isDeleted } from "./delete-account";

/**
 * Reporting a challenge or a profile. Anyone signed in can report; keepers
 * see open reports on their Reviews page and close them. Each report goes
 * to every keeper as a notice. Limits keep it from being used to spam
 * keepers: one open report per person per thing, and 10 a day.
 */

export const REPORT_REASONS = {
  dangerous: "Dangerous or illegal",
  hateful: "Hateful or harassing",
  sexual: "Sexual content",
  scam: "Scam or misleading",
  rules: "Breaks the streaming platform's rules",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;
export type ReportTarget = { kind: "challenge" | "user"; id: string };

export interface Report {
  id: string;
  reporterId: string;
  target: ReportTarget;
  reason: ReportReason;
  note: string;
  at: number;
  status: "open" | "resolved" | "dismissed";
  closedBy?: string;
  closedAt?: number;
}

export const NOTE_MAX = 500;
export const DAILY_LIMIT = 10;
const DAY = 24 * 60 * 60_000;

function targetInfo(target: ReportTarget, state = db()): { title: string; href: string; ownerId: string } | null {
  if (target.kind === "challenge") {
    const c = state.challenges.find((x) => x.id === target.id);
    return c ? { title: c.title, href: `/c/${c.id}`, ownerId: c.streamerId } : null;
  }
  const u = state.users.find((x) => x.id === target.id);
  if (!u || isDeleted(u)) return null;
  return { title: u.name, href: u.role === "streamer" && u.handle ? `/s/${u.handle}` : `/u/${u.id}`, ownerId: u.id };
}

export function fileReport(reporter: User, target: ReportTarget, reason: string, note: string, now = Date.now()): Report {
  const state = db();
  if (target.kind !== "challenge" && target.kind !== "user") throw new Error("That can't be reported.");
  if (!(reason in REPORT_REASONS)) throw new Error("Pick a reason.");
  const info = targetInfo(target, state);
  if (!info) throw new Error("That challenge or profile no longer exists.");
  if (info.ownerId === reporter.id) throw new Error("You can't report your own challenge or profile.");
  const text = String(note ?? "").trim().replace(/\s+/g, " ").slice(0, NOTE_MAX);
  if (reason === "other" && !text) throw new Error("Say a few words about what's wrong.");
  const list = (state.reports ??= []);
  if (list.some((r) => r.status === "open" && r.reporterId === reporter.id && r.target.kind === target.kind && r.target.id === target.id))
    throw new Error("You already reported this. A keeper will look at it.");
  if (list.filter((r) => r.reporterId === reporter.id && now - r.at < DAY).length >= DAILY_LIMIT)
    throw new Error("You've sent a lot of reports today. Try again tomorrow.");
  const report: Report = { id: newId("r"), reporterId: reporter.id, target: { kind: target.kind, id: target.id }, reason: reason as ReportReason, note: text, at: now, status: "open" };
  list.push(report);
  for (const keeper of state.users.filter((u) => u.role === "mod" && !isDeleted(u) && u.id !== reporter.id)) {
    notify(keeper.id, "report", `Report: ${info.title}`, REPORT_REASONS[report.reason], "/reviews#reports");
  }
  save();
  return report;
}

export type OpenReport = Report & { title: string; href: string; reporterName: string; reasonLabel: string };

/** Open reports, newest first, with what a keeper needs to look at them. */
export function openReports(state = db()): OpenReport[] {
  return (state.reports ?? [])
    .filter((r) => r.status === "open")
    .map((r) => {
      const info = targetInfo(r.target, state);
      return {
        ...r,
        title: info?.title ?? "Removed",
        href: info?.href ?? "",
        reporterName: state.users.find((u) => u.id === r.reporterId)?.name ?? "Someone",
        reasonLabel: REPORT_REASONS[r.reason],
      };
    })
    .reverse();
}

export function closeReport(keeper: User, id: string, outcome: "resolved" | "dismissed", now = Date.now()): void {
  if (keeper.role !== "mod") throw new Error("Only keepers can close reports.");
  if (outcome !== "resolved" && outcome !== "dismissed") throw new Error("Pick an outcome.");
  const report = (db().reports ?? []).find((r) => r.id === id);
  if (!report) throw new Error("That report is gone.");
  if (report.status !== "open") return;
  report.status = outcome;
  report.closedBy = keeper.id;
  report.closedAt = now;
  save();
}
