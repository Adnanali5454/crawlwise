import { afterEach, describe, expect, it } from "vitest"
import { assertPublicUrl, BlockedHostError, isPrivateAddress } from "@/lib/audit/fetcher"

describe("SSRF guard", () => {
  afterEach(() => { delete process.env.ALLOW_PRIVATE_HOSTS })

  it("knows private and reserved addresses", () => {
    for (const ip of ["10.0.0.1", "127.0.0.1", "169.254.169.254", "172.16.5.5", "192.168.1.1", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe"]) {
      expect(isPrivateAddress(ip), ip).toBe(true)
    }
    for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111"]) {
      expect(isPrivateAddress(ip), ip).toBe(false)
    }
  })

  it("refuses private hosts, bad schemes and credentials", async () => {
    for (const url of ["http://127.0.0.1/", "http://localhost:3000/", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://169.254.169.254/latest/meta-data", "http://metadata.google.internal/", "ftp://example.com/", "file:///etc/passwd", "https://user:pw@example.com/", "not a url"]) {
      await expect(assertPublicUrl(url), url).rejects.toBeInstanceOf(BlockedHostError)
    }
  })

  it("accepts public IP literals without a DNS lookup", async () => {
    await expect(assertPublicUrl("https://1.1.1.1/")).resolves.toBeInstanceOf(URL)
  })

  it("can be switched off for local testing", async () => {
    process.env.ALLOW_PRIVATE_HOSTS = "true"
    await expect(assertPublicUrl("http://127.0.0.1:8080/")).resolves.toBeInstanceOf(URL)
  })
})
