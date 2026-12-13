const { randomBytes } = require("node:crypto");
const { sign } = require("../../server/schoolSession");

const origin = "https://campus.example.test";

function schoolAccount(t) {
  const env = {
    AUTH_ORIGIN: origin,
    AUTH_SESSION_SECRET: randomBytes(32).toString("hex"),
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
  };
  for (const [name, value] of Object.entries(env)) {
    const original = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (original === undefined) delete process.env[name];
      else process.env[name] = original;
    });
  }
  return (id, schoolDomain = "handong.ac.kr", expiresAt = Date.now() + 60000) => {
    const value = sign({ user: { id }, schoolDomain, expiresAt }, env.AUTH_SESSION_SECRET);
    return `__Host-campus-school-session=${value}`;
  };
}

module.exports = { origin, schoolAccount };
