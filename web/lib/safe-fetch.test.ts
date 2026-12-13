import { describe, expect, it, vi } from "vitest";

import { assertPublicUrl, fetchJobText, isPrivateAddress, JobLinkError } from "./safe-fetch";

const publicDns = async () => ["93.184.216.34"];

describe("isPrivateAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.10",
    "169.254.169.254", // cloud metadata service
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fc00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "not-an-ip",
  ])("blocks %s", (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each(["8.8.8.8", "93.184.216.34", "172.32.0.1", "2606:4700::1111"])("allows public %s", (ip) => {
    expect(isPrivateAddress(ip)).toBe(false);
  });
});

describe("assertPublicUrl", () => {
  it("accepts a normal https job link", async () => {
    const url = await assertPublicUrl("https://careers.example.pk/jobs/1", publicDns);
    expect(url.hostname).toBe("careers.example.pk");
  });

  it.each([
    ["file:///etc/passwd", "Only http and https"],
    ["ftp://example.com/job", "Only http and https"],
    ["https://user:pass@example.com/", "username or password"],
    ["https://example.com:8080/", "unusual ports"],
    ["not a url", "valid link"],
    ["http://127.0.0.1/admin", "private address"],
    ["http://[::1]/", "private address"],
  ])("rejects %s", async (raw, message) => {
    await expect(assertPublicUrl(raw, publicDns)).rejects.toThrow(message);
  });

  it("rejects a hostname that resolves to a private address", async () => {
    await expect(assertPublicUrl("https://sneaky.example.com", async () => ["10.0.0.5"])).rejects.toThrow(
      "private address",
    );
  });

  it("rejects a hostname that doesn't exist", async () => {
    await expect(assertPublicUrl("https://nothing.invalid", async () => [])).rejects.toThrow("couldn't find");
  });
});

describe("fetchJobText", () => {
  const html = (body: string, init: ResponseInit = {}) =>
    new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, ...init });

  it("returns the readable text of a job page", async () => {
    const fetchImpl = vi.fn(async () => html("<h1>Data Analyst</h1><p>Lahore. Send CV to jobs@abc.pk</p>"));
    const result = await fetchJobText("https://abc.pk/jobs/1", { fetchImpl, resolve: publicDns });
    expect(result.text).toBe("Data Analyst\nLahore. Send CV to jobs@abc.pk");
  });

  it("follows a safe redirect", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: "/jobs/2" } }))
      .mockResolvedValueOnce(html("<p>Moved job</p>"));
    const result = await fetchJobText("https://abc.pk/jobs/1", { fetchImpl, resolve: publicDns });
    expect(result).toEqual({ url: "https://abc.pk/jobs/2", text: "Moved job" });
  });

  it("refuses a redirect to an internal address", async () => {
    const fetchImpl = vi.fn(
      async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } }),
    );
    await expect(fetchJobText("https://abc.pk/jobs/1", { fetchImpl, resolve: publicDns })).rejects.toThrow(
      "private address",
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("stops after too many redirects", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 302, headers: { location: "/again" } }));
    await expect(fetchJobText("https://abc.pk/", { fetchImpl, resolve: publicDns })).rejects.toThrow(
      "too many times",
    );
  });

  it("explains when a site blocks us (e.g. LinkedIn)", async () => {
    const fetchImpl = vi.fn(async () => new Response("denied", { status: 403 }));
    await expect(fetchJobText("https://linkedin.com/jobs/1", { fetchImpl, resolve: publicDns })).rejects.toThrow(
      JobLinkError,
    );
  });

  it("rejects files that aren't web pages", async () => {
    const fetchImpl = vi.fn(async () => new Response("%PDF", { headers: { "content-type": "application/pdf" } }));
    await expect(fetchJobText("https://abc.pk/job.pdf", { fetchImpl, resolve: publicDns })).rejects.toThrow(
      "isn't a web page",
    );
  });
});
