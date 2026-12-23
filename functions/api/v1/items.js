const encoder = new TextEncoder();

async function sha256Hex(input) {
  const buf = await crypto.subtle.digest("SHA-256", encoder.encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

function isSafeUrl(url) {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export async function onRequestGet({ env, request }) {
  const url = new URL(request.url);
  const updatedAfter = url.searchParams.get("updated_after");

  const rows = updatedAfter
    ? await env.DB.prepare(
        "SELECT * FROM items WHERE status = 'published' AND updated_at > ? ORDER BY updated_at DESC"
      )
        .bind(updatedAfter)
        .all()
    : await env.DB.prepare(
        "SELECT * FROM items WHERE status = 'published' ORDER BY updated_at DESC"
      ).all();

  const items = (rows.results || []).map((r) => ({
    ...r,
    tags: JSON.parse(r.tags_json || "[]"),
    meta: JSON.parse(r.meta_json || "{}"),
  }));

  return jsonResponse({ items });
}

export async function onRequestPost({ env, request }) {
  const auth = request.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) {
    return jsonResponse({ error: "Missing Bearer token" }, 401);
  }

  const rawToken = auth.slice(7).trim();
  const pepper = env.TOKEN_PEPPER || "";
  const tokenHash = await sha256Hex(`${rawToken}:${pepper}`);

  const tokenRow = await env.DB.prepare(
    "SELECT id, name, scopes_json, expires_at, revoked_at FROM api_tokens WHERE token_hash = ?"
  )
    .bind(tokenHash)
    .first();

  if (!tokenRow || tokenRow.revoked_at) {
    return jsonResponse({ error: "Invalid or revoked token" }, 401);
  }
  if (tokenRow.expires_at && Date.parse(tokenRow.expires_at) < Date.now()) {
    return jsonResponse({ error: "Token expired" }, 401);
  }

  const idemKey = request.headers.get("idempotency-key") || null;
  if (idemKey) {
    const existingLog = await env.DB.prepare(
      "SELECT slug, http_status FROM ingest_logs WHERE idempotency_key = ?"
    )
      .bind(idemKey)
      .first();
    if (existingLog) {
      return jsonResponse({ slug: existingLog.slug, deduplicated: true }, existingLog.http_status);
    }
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const { type, slug, title, summary = "", content_md = "", tags = [], meta = {}, agent_name } = body || {};
  if (!["note", "demo"].includes(type) || !slug || !title) {
    return jsonResponse({ error: "type (note|demo), slug, and title are required" }, 422);
  }
  if (!isSafeUrl(meta.demo_url) || !isSafeUrl(meta.repo_url)) {
    return jsonResponse({ error: "Invalid URL protocol in meta" }, 422);
  }

  const now = new Date().toISOString();
  const existing = await env.DB.prepare("SELECT id, version, created_at FROM items WHERE slug = ?")
    .bind(slug)
    .first();

  const id = existing?.id || crypto.randomUUID();
  const version = existing ? existing.version + 1 : 1;
  const createdAt = existing?.created_at || now;

  await env.DB.prepare(
    `INSERT INTO items (id, slug, type, title, summary, content_md, tags_json, meta_json, source, agent_name, status, version, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'agent', ?, 'published', ?, ?, ?)
     ON CONFLICT(slug) DO UPDATE SET
       type = excluded.type,
       title = excluded.title,
       summary = excluded.summary,
       content_md = excluded.content_md,
       tags_json = excluded.tags_json,
       meta_json = excluded.meta_json,
       agent_name = excluded.agent_name,
       version = excluded.version,
       updated_at = excluded.updated_at`
  )
    .bind(
      id,
      slug,
      type,
      title,
      summary,
      content_md,
      JSON.stringify(Array.isArray(tags) ? tags : []),
      JSON.stringify(meta || {}),
      agent_name || tokenRow.name,
      version,
      createdAt,
      now
    )
    .run();

  const status = existing ? 200 : 201;

  await env.DB.prepare("UPDATE api_tokens SET last_used_at = ? WHERE id = ?")
    .bind(now, tokenRow.id)
    .run();

  await env.DB.prepare(
    "INSERT INTO ingest_logs (id, token_id, idempotency_key, slug, http_status, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  )
    .bind(crypto.randomUUID(), tokenRow.id, idemKey, slug, status, now)
    .run();

  return jsonResponse({ id, slug, version, updated_at: now }, status);
}
