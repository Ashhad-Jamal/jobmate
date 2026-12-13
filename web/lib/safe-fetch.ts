// Read a job page from a link the user pasted, safely.
//
// Our server opens a URL chosen by the user, so an attacker could paste an
// internal address (http://localhost, http://169.254.169.254 cloud metadata,
// 10.x office network...) to make our server reach places it shouldn't. This
// attack is called SSRF. We only allow public web addresses, check every
// redirect, and limit time and size.

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import { htmlToText } from "./job-text";

const TIMEOUT_MS = 8_000;
const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 3;

export class JobLinkError extends Error {}

type Resolver = (hostname: string) => Promise<string[]>;

const defaultResolver: Resolver = async (hostname) =>
  (await lookup(hostname, { all: true })).map((entry) => entry.address);

/** Throws JobLinkError unless the URL is a normal public http(s) address. */
export async function assertPublicUrl(raw: string, resolve: Resolver = defaultResolver): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new JobLinkError("That doesn't look like a valid link.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new JobLinkError("Only http and https links are supported.");
  }
  if (url.username || url.password) {
    throw new JobLinkError("Links with a username or password are not allowed.");
  }
  if (url.port && url.port !== "80" && url.port !== "443") {
    throw new JobLinkError("Links to unusual ports are not allowed.");
  }

  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : await resolve(host).catch(() => []);
  if (addresses.length === 0) {
    throw new JobLinkError("We couldn't find that website.");
  }
  if (addresses.some(isPrivateAddress)) {
    throw new JobLinkError("That link points to a private address.");
  }
  return url;
}

/** True for loopback, private, link-local and other non-public addresses. */
export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return isPrivateIPv4(address);
  if (version === 6) return isPrivateIPv6(address);
  return true; // not an IP at all: treat as unsafe
}

function isPrivateIPv4(address: string): boolean {
  const [a, b] = address.split(".").map(Number);
  return (
    a === 0 || // "this network"
    a === 10 || // private
    a === 127 || // loopback
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, cloud metadata
    (a === 172 && b >= 16 && b <= 31) || // private
    (a === 192 && b === 168) || // private
    (a === 192 && b === 0) || // IETF reserved
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    a >= 224 // multicast and reserved
  );
}

function isPrivateIPv6(address: string): boolean {
  const ip = address.toLowerCase();
  if (ip === "::" || ip === "::1") return true;
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIPv4(mapped[1]);
  if (ip.startsWith("::ffff:")) return true; // hex-form mapped IPv4: refuse rather than parse
  return (
    /^f[cd]/.test(ip) || // unique local fc00::/7
    /^fe[89ab]/.test(ip) || // link-local fe80::/10
    ip.startsWith("ff") // multicast
  );
}

/** Fetch a job page and return its readable text. */
export async function fetchJobText(
  raw: string,
  { fetchImpl = fetch, resolve = defaultResolver }: { fetchImpl?: typeof fetch; resolve?: Resolver } = {},
): Promise<{ url: string; text: string }> {
  let url = await assertPublicUrl(raw, resolve);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        redirect: "manual", // follow redirects ourselves so each hop is checked
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { "User-Agent": "JobMate/1.0 (job link reader)", Accept: "text/html,text/plain" },
      });
    } catch {
      throw new JobLinkError("We couldn't open that link.");
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new JobLinkError("That link redirects somewhere we can't follow.");
      url = await assertPublicUrl(new URL(location, url).toString(), resolve);
      continue;
    }
    if (!response.ok) {
      throw new JobLinkError(`That site refused the request (error ${response.status}).`);
    }

    const type = response.headers.get("content-type") ?? "";
    if (!type.includes("text/html") && !type.includes("text/plain")) {
      throw new JobLinkError("That link isn't a web page.");
    }
    const body = await readLimited(response);
    const text = type.includes("text/html") ? htmlToText(body) : body;
    return { url: url.toString(), text };
  }
  throw new JobLinkError("That link redirects too many times.");
}

async function readLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  return new TextDecoder().decode(Buffer.concat(chunks).subarray(0, MAX_BYTES));
}
