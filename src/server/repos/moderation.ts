import "server-only";
import type { ReportReason, ReportTarget } from "@/domain/constants";
import { bathroomRef } from "@/domain/text";
import type { SessionUser } from "@/domain/types";
import { all, newId, nowIso, one, run, tx } from "../db";
import { badRequest, forbidden, notFound } from "../errors";
import { applyPendingSuggestion } from "./contribute";
import { AUTHOR_COLS, toAuthor, type AuthorRow } from "./rows";
import { mergePatterns } from "./status";

export function requireModerator(user: SessionUser) {
  // Role comes from the database via the session lookup, never from client input.
  if (user.role !== "moderator") throw forbidden("Only moderators can do that.");
}

/** Audit entries never include access-code values. */
async function audit(actor: SessionUser, targetType: string, targetId: string, action: string, reason: string, details?: Record<string, unknown>) {
  await run(
    "INSERT INTO moderation_actions (id, actor_id, target_type, target_id, action, reason, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    newId(),
    actor.id,
    targetType,
    targetId,
    action,
    reason,
    details ? JSON.stringify(details) : null,
    nowIso(),
  );
}

export type QueueItem = {
  id: string;
  targetType: ReportTarget;
  targetId: string;
  reason: ReportReason;
  details: string | null;
  createdAt: string;
  reporter: ReturnType<typeof toAuthor>;
  reporterContributions: number;
  bathroom: { id: string; ref: string; name: string; label: string | null; listingStatus: string } | null;
  target: Record<string, unknown> | null;
  otherOpenReports: number;
};

export async function queue(moderator: SessionUser) {
  requireModerator(moderator);
  const reports = await all<{
    id: string;
    target_type: ReportTarget;
    target_id: string;
    bathroom_id: string | null;
    reason: ReportReason;
    details: string | null;
    created_at: string;
    reporter_id: string;
  }>("SELECT * FROM reports WHERE state = 'open' ORDER BY created_at ASC LIMIT 100");

  const items: QueueItem[] = await Promise.all(reports.map(async (r) => {
    const reporter = (await one<AuthorRow>(`SELECT ${AUTHOR_COLS} FROM users WHERE id = ?`, r.reporter_id))!;
    const reporterContributions =
      (await one<{ n: number }>(
        `SELECT (SELECT COUNT(*) FROM bathrooms WHERE created_by = ?) + (SELECT COUNT(*) FROM reviews WHERE user_id = ?)
              + (SELECT COUNT(*) FROM code_verifications WHERE user_id = ?) n`,
        r.reporter_id,
        r.reporter_id,
        r.reporter_id,
      ))?.n ?? 0;
    const b = r.bathroom_id
      ? await one<{ id: string; name: string; label: string | null; listing_status: string }>(
          "SELECT b.id, v.name, b.label, b.listing_status FROM bathrooms b JOIN venues v ON v.id = b.venue_id WHERE b.id = ?",
          r.bathroom_id,
        )
      : undefined;
    let target: Record<string, unknown> | null = null;
    if (r.target_type === "review") {
      const rv = await one<{ overall: number; body: string | null; moderation_state: string; user_id: string }>(
        "SELECT overall, body, moderation_state, user_id FROM reviews WHERE id = ?",
        r.target_id,
      );
      target = rv ? { overall: rv.overall, body: rv.body, moderationState: rv.moderation_state } : null;
    } else if (r.target_type === "code") {
      const c = await one<{ state: string; hidden_pending_review: number; submitted_at: string; code: string }>(
        "SELECT state, hidden_pending_review, submitted_at, code FROM access_code_versions WHERE id = ?",
        r.target_id,
      );
      // Moderators see the value so they can judge the report; it is never written to the audit log.
      target = c ? { state: c.state, hiddenPendingReview: !!c.hidden_pending_review, submittedAt: c.submitted_at, code: c.code } : null;
    }
    const otherOpenReports =
      (await one<{ n: number }>(
        "SELECT COUNT(*) n FROM reports WHERE state = 'open' AND target_type = ? AND target_id = ? AND id != ?",
        r.target_type,
        r.target_id,
        r.id,
      ))?.n ?? 0;
    return {
      id: r.id,
      targetType: r.target_type,
      targetId: r.target_id,
      reason: r.reason,
      details: r.details,
      createdAt: r.created_at,
      reporter: toAuthor(reporter),
      reporterContributions,
      bathroom: b ? { id: b.id, ref: bathroomRef(b.id, b.name, b.label), name: b.name, label: b.label, listingStatus: b.listing_status } : null,
      target,
      otherOpenReports,
    };
  }));

  const edits = await Promise.all((await all<{
    id: string;
    bathroom_id: string;
    changes_json: string;
    pending_fields_json: string;
    note: string | null;
    created_at: string;
    user_id: string;
    name: string;
    label: string | null;
  }>(
    `SELECT e.id, e.bathroom_id, e.changes_json, e.pending_fields_json, e.note, e.created_at, e.user_id, v.name, b.label
       FROM edit_suggestions e JOIN bathrooms b ON b.id = e.bathroom_id JOIN venues v ON v.id = b.venue_id
      WHERE e.state IN ('pending','partially_applied') ORDER BY e.created_at ASC LIMIT 100`,
  )).map(async (e) => {
    const changes = JSON.parse(e.changes_json) as Record<string, unknown>;
    const pendingFields = JSON.parse(e.pending_fields_json) as string[];
    const author = (await one<AuthorRow>(`SELECT ${AUTHOR_COLS} FROM users WHERE id = ?`, e.user_id))!;
    return {
      id: e.id,
      bathroomRef: bathroomRef(e.bathroom_id, e.name, e.label),
      bathroomName: e.label ? `${e.name} · ${e.label}` : e.name,
      pending: Object.fromEntries(pendingFields.map((k) => [k, changes[k]])),
      note: e.note,
      createdAt: e.created_at,
      author: toAuthor(author),
    };
  }));

  const recent = await all<{ action: string; target_type: string; target_id: string; reason: string; created_at: string; display_name: string }>(
    `SELECT m.action, m.target_type, m.target_id, m.reason, m.created_at, u.display_name
       FROM moderation_actions m JOIN users u ON u.id = m.actor_id ORDER BY m.created_at DESC LIMIT 30`,
  );
  return { reports: items, edits, recent };
}

type ActionInput = {
  action:
    | "resolve_report"
    | "dismiss_report"
    | "set_listing_status"
    | "withdraw_code"
    | "restore_code"
    | "remove_review"
    | "restore_review"
    | "apply_edit"
    | "reject_edit"
    | "merge_bathroom";
  targetId: string;
  reason: string;
  listingStatus?: "active" | "temporarily_unavailable" | "permanently_closed" | "removed";
  mergeIntoId?: string;
};

async function closeReportsFor(mod: SessionUser, targetType: string, targetId: string, state: "resolved" | "dismissed", note: string) {
  await run(
    "UPDATE reports SET state = ?, resolved_by = ?, resolved_at = ?, resolution_note = ? WHERE target_type = ? AND target_id = ? AND state = 'open'",
    state,
    mod.id,
    nowIso(),
    note,
    targetType,
    targetId,
  );
}

export async function moderate(mod: SessionUser, input: ActionInput) {
  requireModerator(mod);
  const t = nowIso();
  return await tx(async () => {
    switch (input.action) {
      case "resolve_report":
      case "dismiss_report": {
        const r = await one<{ target_type: string; target_id: string }>("SELECT target_type, target_id FROM reports WHERE id = ?", input.targetId);
        if (!r) throw notFound("That report");
        const state = input.action === "resolve_report" ? "resolved" : "dismissed";
        await run("UPDATE reports SET state = ?, resolved_by = ?, resolved_at = ?, resolution_note = ? WHERE id = ?", state, mod.id, t, input.reason, input.targetId);
        if (state === "dismissed") {
          // Dismissing restores temporarily hidden content when no other reports remain open.
          const remaining = (await one<{ n: number }>("SELECT COUNT(*) n FROM reports WHERE target_type = ? AND target_id = ? AND state = 'open'", r.target_type, r.target_id))!.n;
          if (!remaining && r.target_type === "code") await run("UPDATE access_code_versions SET hidden_pending_review = 0 WHERE id = ?", r.target_id);
          if (!remaining && r.target_type === "review")
            await run("UPDATE reviews SET moderation_state = 'visible' WHERE id = ? AND moderation_state = 'hidden_pending_review'", r.target_id);
        }
        await audit(mod, "report", input.targetId, input.action, input.reason);
        return { ok: true };
      }
      case "set_listing_status": {
        if (!input.listingStatus) throw badRequest("Choose a listing status.");
        const res = await run(
          "UPDATE bathrooms SET listing_status = ?, status_note = ?, locked_fields = ?, updated_at = ? WHERE id = ?",
          input.listingStatus,
          input.reason,
          JSON.stringify(["listingStatus"]),
          t,
          input.targetId,
        );
        if (!res.changes) throw notFound();
        await closeReportsFor(mod, "bathroom", input.targetId, "resolved", input.reason);
        await audit(mod, "bathroom", input.targetId, `set_status:${input.listingStatus}`, input.reason);
        return { ok: true };
      }
      case "withdraw_code":
      case "restore_code": {
        const c = await one<{ state: string; bathroom_id: string }>("SELECT state, bathroom_id FROM access_code_versions WHERE id = ?", input.targetId);
        if (!c) throw notFound("That code");
        if (input.action === "withdraw_code") {
          await run(
            "UPDATE access_code_versions SET state = 'withdrawn', withdrawn_at = ?, withdrawn_by = ?, withdrawn_reason = ?, hidden_pending_review = 0 WHERE id = ?",
            t,
            mod.id,
            input.reason,
            input.targetId,
          );
          await closeReportsFor(mod, "code", input.targetId, "resolved", input.reason);
        } else {
          if (c.state !== "current") throw badRequest("Only the current code can be restored after review.");
          await run("UPDATE access_code_versions SET hidden_pending_review = 0 WHERE id = ?", input.targetId);
          await closeReportsFor(mod, "code", input.targetId, "dismissed", input.reason);
        }
        await audit(mod, "code", input.targetId, input.action, input.reason, { bathroomId: c.bathroom_id });
        return { ok: true };
      }
      case "remove_review":
      case "restore_review": {
        const state = input.action === "remove_review" ? "removed" : "visible";
        const res = await run("UPDATE reviews SET moderation_state = ? WHERE id = ?", state, input.targetId);
        if (!res.changes) throw notFound("That review");
        await closeReportsFor(mod, "review", input.targetId, input.action === "remove_review" ? "resolved" : "dismissed", input.reason);
        await audit(mod, "review", input.targetId, input.action, input.reason);
        return { ok: true };
      }
      case "apply_edit": {
        await applyPendingSuggestion(mod, input.targetId);
        await audit(mod, "edit_suggestion", input.targetId, "apply_edit", input.reason);
        return { ok: true };
      }
      case "reject_edit": {
        const res = await run(
          "UPDATE edit_suggestions SET state = CASE state WHEN 'partially_applied' THEN 'applied' ELSE 'rejected' END, resolved_by = ?, resolved_at = ? WHERE id = ? AND state IN ('pending','partially_applied')",
          mod.id,
          t,
          input.targetId,
        );
        if (!res.changes) throw notFound("That suggestion");
        await audit(mod, "edit_suggestion", input.targetId, "reject_edit", input.reason);
        return { ok: true };
      }
      case "merge_bathroom": {
        return await mergeBathrooms(mod, input.targetId, input.mergeIntoId, input.reason);
      }
    }
  });
}

/**
 * Merge a duplicate into the listing that stays. Nothing is deleted:
 *  - reviews move unless the author already reviewed the target (then the
 *    duplicate keeps it, still attributed, on the merged record);
 *  - amenity reports and saved entries move when they don't conflict;
 *  - code versions stay attached to the original bathroom for audit;
 *  - the duplicate becomes `merged` and redirects to the target.
 */
async function mergeBathrooms(mod: SessionUser, sourceId: string, targetId: string | undefined, reason: string) {
  if (!targetId || targetId === sourceId) throw badRequest("Choose a different listing to merge into.");
  const src = await one<{ id: string }>("SELECT id FROM bathrooms WHERE id = ? AND listing_status != 'merged'", sourceId);
  const dst = await one<{ id: string }>("SELECT id FROM bathrooms WHERE id = ? AND listing_status IN ('active','temporarily_unavailable')", targetId);
  if (!src || !dst) throw notFound("One of those listings");
  const moved = (await run(
    `UPDATE reviews SET bathroom_id = ? WHERE bathroom_id = ?
       AND user_id NOT IN (SELECT user_id FROM reviews WHERE bathroom_id = ?)`,
    targetId,
    sourceId,
    targetId,
  )).changes;
  await run(
    `INSERT INTO amenity_observations (id, bathroom_id, amenity, value, user_id, observed_at)
     SELECT id || 'm', ?, amenity, value, user_id, observed_at FROM amenity_observations WHERE bathroom_id = ?
     ON CONFLICT DO NOTHING`,
    targetId,
    sourceId,
  );
  await run(
    "INSERT INTO saved_bathrooms (user_id, bathroom_id, created_at) SELECT user_id, ?, created_at FROM saved_bathrooms WHERE bathroom_id = ? ON CONFLICT DO NOTHING",
    targetId,
    sourceId,
  );
  await run("DELETE FROM saved_bathrooms WHERE bathroom_id = ?", sourceId);
  await mergePatterns(sourceId, targetId);
  await run("UPDATE bathrooms SET listing_status = 'merged', merged_into_id = ?, status_note = ?, updated_at = ? WHERE id = ?", targetId, reason, nowIso(), sourceId);
  await closeReportsFor(mod, "bathroom", sourceId, "resolved", reason);
  await audit(mod, "bathroom", sourceId, "merge", reason, { into: targetId, reviewsMoved: moved });
  return { ok: true, reviewsMoved: moved };
}
