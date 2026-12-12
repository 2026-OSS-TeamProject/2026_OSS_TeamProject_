const assert = require("node:assert/strict");
const { createHash, createHmac } = require("node:crypto");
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
  assert.equal(authorize.searchParams.get("scope"), "openid email");
  const loginCookie = start.headers.get("set-cookie");
  assert.match(loginCookie, /^__Host-campus-login=/);
  assert.match(loginCookie, /HttpOnly; SameSite=Lax; Max-Age=600; Secure/);
  const headers = { cookie: loginCookie.split(";")[0] };

  const schoolClaims = {
    iss: "https://accounts.google.com",
    aud: "test-client",
    exp: Math.floor(Date.now() / 1000) + 600,
    nonce: authorize.searchParams.get("nonce"),
    sub: "google-user",
    email: "student@handong.ac.kr",
    email_verified: true,
    hd: "handong.ac.kr",
  };
  let claims = schoolClaims;
  let challengeForLogin = authorize.searchParams.get("code_challenge");
  const google = t.mock.method(global, "fetch", async (url, options) => {
    assert.equal(url, "https://oauth2.googleapis.com/token");
    assert.equal(options.body.get("code"), "test-code");
    assert.equal(options.body.get("redirect_uri"), authorize.searchParams.get("redirect_uri"));
    const challenge = createHash("sha256").update(options.body.get("code_verifier")).digest("base64url");
    assert.equal(challenge, challengeForLogin);
    const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
    return Response.json({ id_token: `e30.${payload}.test-signature` });
  });

  const callback = `${base}?action=callback&code=test-code&state=`;
  const rejected = await request(`${callback}wrong`, { headers, redirect: "manual" });
  assert.equal(rejected.headers.get("location"), "/campus?auth=failed");
  assert.equal(google.mock.callCount(), 0);

  const validCallback = callback + authorize.searchParams.get("state");
  for (const changes of [
    { email: "student@gmail.com", hd: undefined },
    { email: "student@handong.edu" },
    { email: "student@handong.ac.kr.example" },
    { email_verified: false },
    { hd: undefined },
    { hd: "example.com" },
  ]) {
    claims = { ...schoolClaims, ...changes };
    const denied = await request(validCallback, { headers, redirect: "manual" });
    assert.equal(denied.headers.get("location"), "/campus?auth=school-required", JSON.stringify(changes));
    assert.equal(denied.headers.getSetCookie().length, 1);
  }

  for (const changes of [
    { iss: "https://example.com" },
    { aud: "other-app" },
    { azp: "other-app" },
    { exp: 0 },
    { nonce: "unexpected" },
  ]) {
    claims = { ...schoolClaims, ...changes };
    const denied = await request(validCallback, { headers, redirect: "manual" });
    assert.equal(denied.headers.get("location"), "/campus?auth=failed", JSON.stringify(changes));
    assert.equal(denied.headers.getSetCookie().length, 1);
  }

  claims = { ...schoolClaims, hd: "handong.edu" };
  const signedIn = await request(validCallback, { headers, redirect: "manual" });
  assert.equal(signedIn.headers.get("location"), "/campus");
  const sessionCookie = signedIn.headers.getSetCookie()[0];
  assert.match(sessionCookie, /^__Host-campus-school-session=.*; HttpOnly; SameSite=Lax; Max-Age=604800; Secure$/);
  const session = sessionCookie.split(";")[0];
  const profile = await request(base, { headers: { cookie: session } });
  assert.equal(profile.headers.get("cache-control"), "no-store");
  assert.deepEqual(await profile.json(), { enabled: true, user: { id: "google-user" } });

  const fromReviews = await request(`${base}?action=login&returnTo=reviews`, { redirect: "manual" });
  const params = new URL(fromReviews.headers.get("location")).searchParams;
  challengeForLogin = params.get("code_challenge");
  claims = { ...schoolClaims, nonce: params.get("nonce") };
  const back = await request(callback + params.get("state"), {
    headers: { cookie: fromReviews.headers.get("set-cookie").split(";")[0] }, redirect: "manual",
  });
  assert.equal(back.headers.get("location"), "/campus/reviews");

  const legacyPayload = Buffer.from(JSON.stringify({
    user: { id: "personal-user", name: "개인 계정" },
    expiresAt: Date.now() + 60_000,
  })).toString("base64url");
  const legacySignature = createHmac("sha256", env.AUTH_SESSION_SECRET).update(legacyPayload).digest("base64url");
  const previousSession = await request(base, {
    headers: { cookie: `__Host-campus-school-session=${legacyPayload}.${legacySignature}` },
  });
  assert.deepEqual(await previousSession.json(), { enabled: true, user: null });

  const modified = await request(base, { headers: { cookie: `${session}x` } });
  assert.deepEqual(await modified.json(), { enabled: true, user: null });

  const logout = `${base}?action=logout`;
  assert.equal((await request(logout)).status, 405);
  assert.equal((await request(logout, { method: "POST", headers: { origin: "https://other.example.test" } })).status, 403);
  const signedOut = await request(logout, { method: "POST", headers: { origin, cookie: session } });
  assert.equal(signedOut.status, 204);
  assert.match(signedOut.headers.getSetCookie()[0], /^__Host-campus-school-session=; .*Max-Age=0/);
  assert.deepEqual(await (await request(base)).json(), { enabled: true, user: null });

  process.env.AUTH_ORIGIN = "http://localhost:3000";
  assert.deepEqual(await (await request(base)).json(), { enabled: false, user: null });
  process.env.VERCEL_ENV = "development";
  assert.deepEqual(await (await request(base)).json(), { enabled: true, user: null });
});
