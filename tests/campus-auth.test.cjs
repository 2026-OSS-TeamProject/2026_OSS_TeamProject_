const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { createServer } = require("node:http");
const { once } = require("node:events");
const { test } = require("node:test");
const auth = require("../api/auth");

test("Google callback issues a session that survives another request and clears on logout", async (t) => {
  const request = global.fetch;
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    req.query = Object.fromEntries(url.searchParams);
    res.status = (statusCode) => { res.statusCode = statusCode; return res; };
    res.json = (body) => res.end(JSON.stringify(body));
    return auth(req, res);
  }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/auth`;
  const origin = "https://campus.example.test";
  const env = {
    AUTH_ORIGIN: origin,
    AUTH_SESSION_SECRET: "a-local-test-secret-with-at-least-32-characters",
    GOOGLE_CLIENT_ID: "test-client",
    VERCEL: "1",
    VERCEL_ENV: "production",
  };
  for (const [key, value] of Object.entries(env)) {
    const original = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
  }
  const originalSecret = process.env.GOOGLE_CLIENT_SECRET;
  t.after(() => {
    if (originalSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = originalSecret;
  });
  delete process.env.GOOGLE_CLIENT_SECRET;
  assert.deepEqual(await (await request(base)).json(), { enabled: false, user: null });

  process.env.GOOGLE_CLIENT_SECRET = "test-secret";
  const start = await request(`${base}?action=login`, { redirect: "manual" });
  assert.equal(start.status, 303);
  const authorize = new URL(start.headers.get("location"));
  assert.equal(authorize.origin, "https://accounts.google.com");
  assert.equal(authorize.searchParams.get("redirect_uri"), `${origin}/api/auth?action=callback`);
  assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
  const loginCookie = start.headers.get("set-cookie");
  assert.match(loginCookie, /^__Host-campus-login=/);
  assert.match(loginCookie, /HttpOnly; SameSite=Lax; Max-Age=600; Secure/);
  const headers = { cookie: loginCookie.split(";")[0] };

  const google = t.mock.method(global, "fetch", async (url, options) => {
    if (url === "https://oauth2.googleapis.com/token") {
      assert.equal(options.body.get("code"), "test-code");
      assert.equal(options.body.get("redirect_uri"), authorize.searchParams.get("redirect_uri"));
      const challenge = createHash("sha256").update(options.body.get("code_verifier")).digest("base64url");
      assert.equal(challenge, authorize.searchParams.get("code_challenge"));
      return Response.json({ access_token: "test-token" });
    }

    assert.equal(url, "https://openidconnect.googleapis.com/v1/userinfo");
    assert.equal(options.headers.Authorization, "Bearer test-token");
    return Response.json({ sub: "google-user", name: "예찬" });
  });

  const callback = `${base}?action=callback&code=test-code&state=`;
  const rejected = await request(`${callback}wrong`, { headers, redirect: "manual" });
  assert.equal(rejected.headers.get("location"), "/campus?auth=failed");
  assert.equal(google.mock.callCount(), 0);

  const signedIn = await request(callback + authorize.searchParams.get("state"), { headers, redirect: "manual" });
  assert.equal(signedIn.headers.get("location"), "/campus");
  const sessionCookie = signedIn.headers.getSetCookie()[0];
  assert.match(sessionCookie, /^__Host-campus-session=.*; HttpOnly; SameSite=Lax; Max-Age=604800; Secure$/);
  const session = sessionCookie.split(";")[0];
  const profile = await request(base, { headers: { cookie: session } });
  assert.equal(profile.headers.get("cache-control"), "no-store");
  assert.deepEqual(await profile.json(), { enabled: true, user: { id: "google-user", name: "예찬" } });

  const modified = await request(base, { headers: { cookie: `${session}x` } });
  assert.deepEqual(await modified.json(), { enabled: true, user: null });

  const logout = `${base}?action=logout`;
  assert.equal((await request(logout)).status, 405);
  assert.equal((await request(logout, { method: "POST", headers: { origin: "https://other.example.test" } })).status, 403);
  const signedOut = await request(logout, { method: "POST", headers: { origin, cookie: session } });
  assert.equal(signedOut.status, 204);
  assert.match(signedOut.headers.getSetCookie()[0], /^__Host-campus-session=; .*Max-Age=0/);
  assert.deepEqual(await (await request(base)).json(), { enabled: true, user: null });

  process.env.AUTH_ORIGIN = "http://localhost:3000";
  assert.deepEqual(await (await request(base)).json(), { enabled: false, user: null });
  process.env.VERCEL_ENV = "development";
  assert.deepEqual(await (await request(base)).json(), { enabled: true, user: null });
});
