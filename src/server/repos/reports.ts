import "server-only";
import { IMMEDIATE_HIDE_REASONS, type ReportReason, type ReportTarget } from "@/domain/constants";
import type { SessionUser } from "@/domain/types";
import { getConfig } from "../config";
import { newId, nowIso, one, run, tx } from "../db";
import { notFound } from "../errors";

export type ReportResult = {
  reportId: string;
  alreadyReported: boolean;
  /** What changed publicly as a result (honest feedback for the reporter). */
  publicChange: "none" | "code_hidden" | "review_hidden";
};

/**
 * Reports are queued for moderators. A single ordinary report never removes
 * content. Reports about restricted codes or personal information hide the
 * item immediately while it is reviewed. Reviews are also hidden once
 * `reviewReportHideThreshold` different people report them.
 */
export async function createReport(
  user: SessionUser,
  input: { targetType: ReportTarget; targetId: string; reason: string; details?: string | null },
): Promise<ReportResult> {
  return await tx(async () => {
    let bathroomId: string;
    if (input.targetType === "bathroom") {
      const b = await one<{ id: string }>("SELECT id FROM bathrooms WHERE id = ? AND listing_status != 'removed'", input.targetId);
      if (!b) throw notFound();
      bathroomId = b.id;
    } else if (input.targetType === "review") {
      const r = await one<{ bathroom_id: string }>("SELECT bathroom_id FROM reviews WHERE id = ?", input.targetId);
      if (!r) throw notFound("That review");
      bathroomId = r.bathroom_id;
    } else {
      const c = await one<{ bathroom_id: string }>("SELECT bathroom_id FROM access_code_versions WHERE id = ?", input.targetId);
      if (!c) throw notFound("That code");
      bathroomId = c.bathroom_id;
    }

    const open = await one<{ id: string }>(
      "SELECT id FROM reports WHERE target_type = ? AND target_id = ? AND reporter_id = ? AND state = 'open'",
      input.targetType,
      input.targetId,
      user.id,
    );
    if (open) return { reportId: open.id, alreadyReported: true, publicChange: "none" };

    const id = newId();
    await run(
      `INSERT INTO reports (id, target_type, target_id, bathroom_id, reason, details, reporter_id, state, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      id,
      input.targetType,
      input.targetId,
      bathroomId,
      input.reason,
      input.details ?? null,
      user.id,
      nowIso(),
    );

    let publicChange: ReportResult["publicChange"] = "none";
    const immediate = IMMEDIATE_HIDE_REASONS.includes(input.reason as ReportReason);
    if (input.targetType === "code" && immediate) {
      const res = await run("UPDATE access_code_versions SET hidden_pending_review = 1 WHERE id = ? AND state = 'current'", input.targetId);
      if (res.changes) publicChange = "code_hidden";
    }
    if (input.targetType === "review") {
      const reporters = (await one<{ n: number }>(
        "SELECT COUNT(DISTINCT reporter_id) n FROM reports WHERE target_type = 'review' AND target_id = ? AND state = 'open'",
        input.targetId,
      ))!.n;
      if (immediate || reporters >= getConfig().policy.reviewReportHideThreshold) {
        const res = await run(
          "UPDATE reviews SET moderation_state = 'hidden_pending_review' WHERE id = ? AND moderation_state = 'visible'",
          input.targetId,
        );
        if (res.changes) publicChange = "review_hidden";
      }
    }
    return { reportId: id, alreadyReported: false, publicChange };
  });
}
