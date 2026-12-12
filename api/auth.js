const { createHash, randomBytes } = require("node:crypto");
const { jwtDecode } = require("jwt-decode");
const { SCHOOL_EMAIL_DOMAIN, schoolAuthConfig, schoolUser, sign, readCookie } = require("../server/schoolSession");

const LOGIN_TTL = 10 * 60;
const SESSION_TTL = 7 * 24 * 60 * 60;
const SCHOOL_WORKSPACE_DOMAINS = [SCHOOL_EMAIL_DOMAIN, "handong.edu"];

function cookie(name, value, maxAge, secure) {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

function redirect(res, location) {
  res.setHeader("Location", location);
  return res.status(303).end();
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");

  const { AUTH_SESSION_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  const config = schoolAuthConfig();
  const { enabled, origin, secure, sessionName } = config;
  const { action, state, code } = req.query;

  if (!["GET", "POST"].includes(req.method) || (req.method === "POST") !== (action === "logout")) {
    res.setHeader("Allow", action === "logout" ? "POST" : "GET");
    return res.status(405).end();
  }

  if (!enabled) {
    if (action === undefined) return res.status(200).json({ enabled: false, user: null });
    return res.status(503).end();
  }

  const loginName = secure ? "__Host-campus-login" : "campus-login";
  const callback = `${origin.origin}/api/auth?action=callback`;
  const clearLogin = cookie(loginName, "", 0, secure);

  if (action === undefined) {
    return res.status(200).json({ enabled: true, user: schoolUser(req, config) });
  }

  if (action === "logout") {
    if (req.headers.origin !== origin.origin) return res.status(403).end();
    res.setHeader("Set-Cookie", [cookie(sessionName, "", 0, secure), clearLogin]);
    return res.status(204).end();
  }

  if (action === "login") {
    const loginState = randomBytes(32).toString("base64url");
    const nonce = randomBytes(32).toString("base64url");
    const verifier = randomBytes(32).toString("base64url");
    const returnToReviews = req.query.returnTo === "reviews";
    const ticket = sign({ state: loginState, nonce, verifier, returnToReviews, expiresAt: Date.now() + LOGIN_TTL * 1000 }, AUTH_SESSION_SECRET);
    const params = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: callback,
      response_type: "code",
      scope: "openid email",
      prompt: "select_account",
      state: loginState,
      nonce,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    });

    res.setHeader("Set-Cookie", cookie(loginName, ticket, LOGIN_TTL, secure));
    return redirect(res, `https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  }

  if (action !== "callback") return res.status(404).end();

  res.setHeader("Set-Cookie", clearLogin);
  const ticket = readCookie(req, loginName, AUTH_SESSION_SECRET);
  if (!ticket || state !== ticket.state || typeof code !== "string" || !code) {
    return redirect(res, "/campus?auth=failed");
  }

  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: callback,
        grant_type: "authorization_code",
        code_verifier: ticket.verifier,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!tokenResponse.ok) return redirect(res, "/campus?auth=failed");
    const { id_token: idToken } = await tokenResponse.json();
    // OIDC permits relying on TLS for tokens received directly from the fixed token endpoint.
    const { iss, aud, azp, exp, nonce, sub, email, email_verified, hd } = jwtDecode(idToken);
    if (!["https://accounts.google.com", "accounts.google.com"].includes(iss)
      || aud !== GOOGLE_CLIENT_ID || (azp !== undefined && azp !== GOOGLE_CLIENT_ID)
      || !Number.isFinite(exp) || exp * 1000 <= Date.now() || nonce !== ticket.nonce
      || typeof sub !== "string" || !sub || sub.length > 255) {
      return redirect(res, "/campus?auth=failed");
    }

    const emailDomain = typeof email === "string" && /^[^@\s]+@[^@\s]+$/.test(email)
      ? email.split("@")[1].toLowerCase() : null;
    if (email_verified !== true || emailDomain !== SCHOOL_EMAIL_DOMAIN || !SCHOOL_WORKSPACE_DOMAINS.includes(hd)) {
      return redirect(res, "/campus?auth=school-required");
    }

    const user = { id: sub };
    const session = sign({ user, schoolDomain: emailDomain, expiresAt: Date.now() + SESSION_TTL * 1000 }, AUTH_SESSION_SECRET);
    res.setHeader("Set-Cookie", [cookie(sessionName, session, SESSION_TTL, secure), clearLogin]);
    return redirect(res, ticket.returnToReviews ? "/campus/reviews" : "/campus");
  } catch {
    return redirect(res, "/campus?auth=failed");
  }
};
