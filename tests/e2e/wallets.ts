import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createServer as createHttp2, type ServerHttp2Stream } from "node:http2";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = join(tmpdir(), "backin");
const [key, cert] = [join(dir, "wallet.key"), join(dir, "wallet.crt")];
export const [GOOGLE, APPLE] = ["http://127.0.0.1:4010", "http://127.0.0.1:4011"];
export const PASS_TYPE = "pass.ie.backin.test";

/** Settings with a certificate made on this machine, so the tests need no account at Apple or Google. */
export function walletEnv() {
  mkdirSync(dir, { recursive: true });
  if (!existsSync(cert)) {
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "3650", "-subj", "/CN=BackIn test", "-keyout", key, "-out", cert], { stdio: "ignore" });
  }
  const [k, c] = [readFileSync(key, "utf8"), readFileSync(cert)];
  return {
    APPLE_TEAM_ID: "TEAM123456", APPLE_PASS_TYPE_ID: PASS_TYPE, APPLE_PASS_CERT: c.toString("base64"), APPLE_PASS_KEY: Buffer.from(k).toString("base64"), APPLE_PUSH_URL: APPLE,
    GOOGLE_ISSUER_ID: "3388000000000000000",
    GOOGLE_SERVICE_ACCOUNT: Buffer.from(JSON.stringify({ client_email: "test@example.com", private_key: k })).toString("base64"),
    GOOGLE_API_URL: GOOGLE,
  };
}

type Call = { method: string; path: string; body: Record<string, unknown> };

/** Stand-ins for Google's API and Apple's push service. They remember what they were sent. */
export async function standIns() {
  const google: Call[] = [];
  const pushes: { path: string; topic: unknown; body: string }[] = [];
  const made = new Set<string>();
  const state = { googleDown: false };
  const web = createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    const reply = (code: number, body: object = {}) => response.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    if (state.googleDown) return reply(503);
    if (request.url === "/token") return reply(200, { access_token: "test" });
    const body = JSON.parse(text);
    google.push({ method: request.method!, path: request.url!.replace("/walletobjects/v1/", ""), body });
    if (request.method === "POST" && made.has(body.id)) return reply(409);
    made.add(body.id);
    reply(200);
  });
  const push = createHttp2();
  push.on("stream", async (stream: ServerHttp2Stream, headers) => {
    let body = "";
    for await (const chunk of stream) body += chunk;
    pushes.push({ path: headers[":path"]!, topic: headers["apns-topic"], body });
    stream.respond({ ":status": 200 });
    stream.end();
  });
  await Promise.all([new Promise<void>((ok) => web.listen(4010, "127.0.0.1", ok)), new Promise<void>((ok) => push.listen(4011, "127.0.0.1", ok))]);
  return { google, pushes, state, close: () => (web.close(), push.close()) };
}
