import "server-only";

import { AUTOPACIFIC_LOGIN_EMAIL } from "@/lib/autopacific-access";
import { TRUSHOT_WORKSPACE_ID } from "@/lib/config";
import { createServiceClient } from "@/lib/supabase/service";
import { ACCESS_SECONDS, CODE_SECONDS, GRANT_SECONDS, SCOPE, opaqueToken, pkceHash, tokenHash, type Authorization, type Exchange } from "./protocol";

const TABLE = "website-autopacific-mcp-grants";
export function database() {
  const service = createServiceClient();
  if (!service) throw new Error("Calendar service unavailable");
  return service;
}

type Client = ReturnType<typeof database>;
const expiry = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();
const workspace = TRUSHOT_WORKSPACE_ID;

export async function eligibleAccount(db: Client, userId: string) {
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error && error.status !== 404) throw new Error("Could not verify account");
  const account = data?.user;
  if (!account || account.id !== userId || account.deleted_at || !account.email_confirmed_at
    || account.email?.toLowerCase() !== AUTOPACIFIC_LOGIN_EMAIL) return false;
  if (account.banned_until && !(Date.parse(account.banned_until) <= Date.now())) return false;
  const [membership, team] = await Promise.all([
    db.from("website-portal-users").select("id").eq("workspace_id", workspace).eq("user_id", userId)
      .eq("portal_key", "autopacific").eq("is_active", true).maybeSingle(),
    db.from("website-production-team").select("user_id").eq("workspace_id", workspace).eq("user_id", userId)
      .in("role", ["manager", "videographer"]).eq("is_active", true).maybeSingle(),
  ]);
  if (membership.error || team.error) throw new Error("Could not verify calendar role");
  return Boolean(membership.data && team.data);
}

export async function issueCode(db: Client, userId: string, input: Authorization) {
  const code = opaqueToken();
  const { error } = await db.from(TABLE).upsert({
    user_id: userId, workspace_id: workspace, redirect_uri: input.redirect_uri,
    code_hash: tokenHash(code), challenge: input.code_challenge, code_until: expiry(CODE_SECONDS),
    valid_until: expiry(GRANT_SECONDS), authorized_at: new Date().toISOString(),
    access_hash: null, access_until: null, refresh_hash: null,
  }, { onConflict: "user_id" });
  if (error) throw new Error("Could not save authorization");
  return code;
}

export async function exchangeToken(db: Client, input: Exchange) {
  const isCode = input.grant_type === "authorization_code";
  const column = isCode ? "code_hash" : "refresh_hash";
  const digest = tokenHash(isCode ? input.code : input.refresh_token);
  const authFilter = () => {
    const now = new Date().toISOString();
    return (isCode ? { now, challenge: pkceHash(input.code_verifier), redirect: input.redirect_uri } : { now });
  };
  const filter = authFilter();
  const initial = db.from(TABLE).select("user_id").eq(column, digest).eq("workspace_id", workspace).gt("valid_until", filter.now);
  if (filter.challenge) initial.eq("challenge", filter.challenge).eq("redirect_uri", filter.redirect).gt("code_until", filter.now);
  const existing = await initial.maybeSingle();
  if (existing.error) throw new Error("Could not check authorization");
  if (!existing.data || !await eligibleAccount(db, existing.data.user_id)) return null;

  const access = opaqueToken(), refresh = opaqueToken();
  const time = new Date().toISOString();
  // Compare and swap: a parallel code exchange, refresh, or disconnect cannot reuse the old credential.
  const update = db.from(TABLE).update({
    access_hash: tokenHash(access), access_until: expiry(ACCESS_SECONDS), refresh_hash: tokenHash(refresh),
    code_hash: null, challenge: null, code_until: null,
  }).eq("workspace_id", workspace).eq("user_id", existing.data.user_id).eq(column, digest).gt("valid_until", time);
  if (filter.challenge) update.eq("challenge", filter.challenge).eq("redirect_uri", filter.redirect).gt("code_until", time);
  const changed = await update.select("user_id").maybeSingle();
  if (changed.error) throw new Error("Could not complete authorization");
  return changed.data ? { access_token: access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: refresh, scope: SCOPE } : null;
}

export async function findGrant(db: Client, accessHash: string) {
  const now = new Date().toISOString();
  const { data, error } = await db.from(TABLE).select("user_id").eq("workspace_id", workspace)
    .eq("access_hash", accessHash).gt("access_until", now).gt("valid_until", now).maybeSingle();
  if (error) throw new Error("Could not read authorization");
  return data ? data.user_id as string : null;
}

export async function grantStatus(db: Client, userId: string) {
  const { data, error } = await db.from(TABLE).select("authorized_at,valid_until,access_until").eq("workspace_id", workspace)
    .eq("user_id", userId).gt("valid_until", new Date().toISOString()).maybeSingle();
  if (error) throw new Error("Could not read authorization");
  return data;
}

export async function revokeGrant(db: Client, userId: string) {
  const { error } = await db.from(TABLE).delete().eq("workspace_id", workspace).eq("user_id", userId);
  if (error) throw new Error("Could not disconnect Codex");
}
