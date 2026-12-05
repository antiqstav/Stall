import "server-only";
import { codeComparisonKey } from "@/domain/codePolicy";
import type { VerifyFailReason } from "@/domain/constants";
import type { PublicCode, SessionUser } from "@/domain/types";
import { getConfig } from "../config";
import { newId, now, nowIso, one, run, tx } from "../db";
import { badRequest, conflict, notFound } from "../errors";
import { assessVersion, requireRow, toPublicCode } from "./bathrooms";

type VersionRow = {
  id: string;
  bathroom_id: string;
  code: string;
  state: "current" | "superseded" | "withdrawn";
  hidden_pending_review: number;
  submitted_by: string | null;
  submitted_at: string;
};
const VERSION_COLS = "id, bathroom_id, code, state, hidden_pending_review, submitted_by, submitted_at";

async function assertContributable(bathroomId: string) {
  const row = await requireRow(bathroomId);
  if (row.listing_status === "merged" || row.listing_status === "permanently_closed") {
    throw badRequest("This listing is closed or merged, so its code can't be changed.");
  }
  return row;
}

export type SubmitCodeResult = {
  outcome: "created" | "matched_current" | "replayed";
  /** True if someone else replaced the code after the person loaded the page. */
  raced: boolean;
  code: PublicCode;
};

/**
 * Submit a new code. The previous current version is marked superseded (never
 * deleted) so there is an audit trail. Submitting the same code as the current
 * one counts as a "worked" confirmation instead of creating a new version.
 */
export async function submitCode(
  user: SessionUser,
  bathroomId: string,
  input: { code: string; clientRequestId: string; replacesVersionId?: string | null },
): Promise<SubmitCodeResult> {
  return await tx(async () => {
    const replay = await one<VersionRow>(
      `SELECT ${VERSION_COLS} FROM access_code_versions WHERE submitted_by = ? AND client_request_id = ?`,
      user.id,
      input.clientRequestId,
    );
    if (replay) return { outcome: "replayed", raced: false, code: toPublicCode(replay, await assessVersion(replay)) };

    const row = await assertContributable(bathroomId);
    const t = nowIso();
    const current = await one<VersionRow>(
      `SELECT ${VERSION_COLS} FROM access_code_versions WHERE bathroom_id = ? AND state = 'current'`,
      bathroomId,
    );
    const raced = !!input.replacesVersionId && !!current && current.id !== input.replacesVersionId;

    if (current && !current.hidden_pending_review && codeComparisonKey(current.code) === codeComparisonKey(input.code)) {
      await upsertVerification(current.id, user.id, "worked", null, t);
      return { outcome: "matched_current", raced, code: toPublicCode(current, await assessVersion(current)) };
    }

    const id = newId();
    if (current) {
      await run("UPDATE access_code_versions SET state = 'superseded', superseded_at = ? WHERE id = ?", t, current.id);
    }
    await run(
      `INSERT INTO access_code_versions (id, bathroom_id, code, state, submitted_by, submitted_at, client_request_id)
       VALUES (?, ?, ?, 'current', ?, ?, ?)`,
      id,
      bathroomId,
      input.code,
      user.id,
      t,
      input.clientRequestId,
    );
    if (current) await run("UPDATE access_code_versions SET superseded_by_id = ? WHERE id = ?", id, current.id);
    if (row.access_method !== "code") {
      await run("UPDATE bathrooms SET access_method = 'code', updated_at = ? WHERE id = ?", t, bathroomId);
    }
    const created = (await one<VersionRow>(`SELECT ${VERSION_COLS} FROM access_code_versions WHERE id = ?`, id))!;
    return { outcome: "created", raced, code: toPublicCode(created, await assessVersion(created)) };
  });
}

async function upsertVerification(versionId: string, userId: string, outcome: "worked" | "failed", reason: VerifyFailReason | null, t: string) {
  await run(
    `INSERT INTO code_verifications (id, code_version_id, user_id, outcome, reason, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (code_version_id, user_id) DO UPDATE SET outcome = excluded.outcome, reason = excluded.reason, updated_at = excluded.updated_at`,
    newId(),
    versionId,
    userId,
    outcome,
    reason,
    t,
    t,
  );
}

export type VerifyResult = {
  /** "recorded": counted. "unchanged": repeat within cooldown, not counted again. */
  result: "recorded" | "unchanged";
  /** The version the verification was recorded against (always the one the person saw). */
  versionId: string;
  /** True if that version is no longer the current code. */
  superseded: boolean;
  code: PublicCode;
};

/**
 * Record whether a code worked. Each person has one verification per code
 * version (their latest outcome), so repeating "worked" cannot inflate trust.
 * The verification always targets the version id the person saw, even if a
 * replacement was submitted concurrently.
 */
export async function verifyCode(
  user: SessionUser,
  versionId: string,
  outcome: "worked" | "failed",
  reason: VerifyFailReason | null,
): Promise<VerifyResult> {
  return await tx(async () => {
    const v = await one<VersionRow>(`SELECT ${VERSION_COLS} FROM access_code_versions WHERE id = ?`, versionId);
    if (!v) throw notFound("That code");
    await assertContributable(v.bathroom_id);
    if (v.state === "withdrawn") throw conflict("code_withdrawn", "This code was removed by a moderator.");
    if (v.hidden_pending_review) throw conflict("code_under_review", "This code is hidden while a moderator reviews it.");

    const t = now();
    const prev = await one<{ outcome: string; updated_at: string }>(
      "SELECT outcome, updated_at FROM code_verifications WHERE code_version_id = ? AND user_id = ?",
      versionId,
      user.id,
    );
    const cooldownMs = getConfig().policy.verifyCooldownMinutes * 60_000;
    const unchanged = !!prev && prev.outcome === outcome && t.getTime() - Date.parse(prev.updated_at) < cooldownMs;
    if (!unchanged) await upsertVerification(versionId, user.id, outcome, outcome === "failed" ? reason : null, t.toISOString());
    const fresh = (await one<VersionRow>(`SELECT ${VERSION_COLS} FROM access_code_versions WHERE id = ?`, versionId))!;
    return {
      result: unchanged ? "unchanged" : "recorded",
      versionId,
      superseded: fresh.state !== "current",
      code: toPublicCode(fresh, await assessVersion(fresh)),
    };
  });
}
