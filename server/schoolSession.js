const { createHmac, timingSafeEqual } = require("node:crypto");

const SCHOOL_DOMAINS = ["handong.ac.kr", "handong.edu"];

function sign(value, secret) {
  const payload = Buffer.from(JSON.stringify(value)).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function readCookie(req, name, secret) {
  const cookie = req.headers?.cookie?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  if (!cookie) return null;

  const value = cookie.slice(name.length + 1);
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra !== undefined) return null;

  const expected = Buffer.from(createHmac("sha256", secret).update(payload).digest("base64url"));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  return data.expiresAt > Date.now() ? data : null;
}

function schoolAuthConfig() {
  const { AUTH_ORIGIN, AUTH_SESSION_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  const origin = URL.canParse(AUTH_ORIGIN ?? "") ? new URL(AUTH_ORIGIN) : null;
  const secure = origin?.protocol === "https:";
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(origin?.hostname);
  const local = process.env.VERCEL_ENV === "development" || process.env.VERCEL !== "1";
  const enabled = Boolean(origin && AUTH_ORIGIN === origin.origin
    && (secure || (origin.protocol === "http:" && loopback && local))
    && AUTH_SESSION_SECRET?.length >= 32 && GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);
  const sessionName = secure ? "__Host-campus-school-session" : "campus-school-session";
  return { enabled, secure, origin, sessionName };
}

function schoolUser(req, config) {
  if (!config.enabled) return null;
  const session = readCookie(req, config.sessionName, process.env.AUTH_SESSION_SECRET);
  const id = session?.user?.id;
  if (!SCHOOL_DOMAINS.includes(session?.schoolDomain) || typeof id !== "string" || !id || id.length > 255) return null;
  return { id };
}

module.exports = { SCHOOL_DOMAINS, schoolAuthConfig, schoolUser, sign, readCookie };
