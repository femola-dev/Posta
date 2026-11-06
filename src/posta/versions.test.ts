import { describe, expect, it } from "vitest";

import { archivedBuildHost, compareVersions, latestPostaVersion, postaVersions, readArchivedBuildRedirect, readRunningBuild, resolveBuildUrl, displayVersion } from "./versions";

const latestHost = { hostname: "localhost", port: "3002", protocol: "http:" };
const archiveHost = { hostname: "v0-1-0-0.localhost", port: "3002", protocol: "http:" };

describe("posta versions", () => {
  it("lists releases in order with unique numbers", () => {
    const numbers = postaVersions.map((entry) => entry.version);
    expect(numbers).toEqual([...numbers].sort(compareVersions));
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(latestPostaVersion).toBe(numbers.at(-1));
    expect(["0.3.10.0", "0.3.9.0", "0.3.10.1", "0.0.0.0"].sort(compareVersions)).toEqual(["0.0.0.0", "0.3.9.0", "0.3.10.0", "0.3.10.1"]);
  });

  it("numbers releases 0.MAJOR.MINOR.FIX before launch and launches at 1.0.0.0", () => {
    // See "Versioning" in CHANGELOG.md: version 0 until the public release, which is 1.0.0.0.
    const launch = postaVersions.findIndex((entry) => entry.version === "1.0.0.0");
    expect(launch).toBeGreaterThan(0);
    for (const entry of postaVersions.slice(0, launch)) expect(entry.version).toMatch(/^0\.\d+\.\d+\.\d+$/u);
    for (const entry of postaVersions.slice(launch)) expect(entry.version).toMatch(/^[1-9]\d*\.\d+\.\d+\.\d+$/u);
  });

  it("reads the running build from the Vite base URL", () => {
    expect(readRunningBuild("/")).toBe("latest");
    expect(readRunningBuild("/builds/v0.3.10.0/")).toBe("0.3.10.0");
    expect(readRunningBuild("/builds/v0.1.0.0/")).toBe("0.1.0.0");
    expect(readRunningBuild("/something/")).toBe("latest");
  });

  it("stays put when the target is the running build", () => {
    expect(resolveBuildUrl("latest", "latest", latestHost)).toBeNull();
    expect(resolveBuildUrl(latestPostaVersion, "latest", latestHost)).toBeNull();
    expect(resolveBuildUrl("0.0.0.0", "0.0.0.0", archiveHost)).toBeNull();
  });

  it("opens each frozen build on its own host and Latest on the latest host", () => {
    expect(resolveBuildUrl("0.0.0.0", "0.1.0.0", archiveHost)).toBe("http://v0-0-0-0.localhost:3002/builds/v0.0.0.0/index.html");
    expect(resolveBuildUrl("0.0.0.0", "latest", latestHost)).toBe("http://v0-0-0-0.localhost:3002/builds/v0.0.0.0/index.html");
    expect(resolveBuildUrl("0.3.7.0", "latest", latestHost)).toBe("http://v0-3-7-0.localhost:3002/builds/v0.3.7.0/index.html");
    // `npm run dev` prints 127.0.0.1; frozen builds still get their own host.
    expect(resolveBuildUrl("0.0.0.0", "latest", { ...latestHost, hostname: "127.0.0.1" })).toBe("http://v0-0-0-0.localhost:3002/builds/v0.0.0.0/index.html");
    expect(resolveBuildUrl("latest", "0.0.0.0", archiveHost)).toBe("http://localhost:3002/app/");
    expect(resolveBuildUrl("latest", "0.0.0.0", { ...archiveHost, port: "" })).toBe("http://localhost/app/");
    expect(new Set(postaVersions.map((entry) => archivedBuildHost(entry.version))).size).toBe(postaVersions.length);
    expect(postaVersions.map((entry) => archivedBuildHost(entry.version))).not.toContain("localhost");
  });

  it("keeps the same host away from localhost", () => {
    const deployed = { hostname: "posta.example", port: "", protocol: "https:" };
    expect(resolveBuildUrl("latest", "0.0.0.0", deployed)).toBe("https://posta.example/app/");
    expect(resolveBuildUrl("0.0.0.0", "latest", deployed)).toBe("https://posta.example/builds/v0.0.0.0/index.html");
  });

  it("sends a reloaded frozen-build URL back to the frozen file", () => {
    expect(readArchivedBuildRedirect("/", "/builds/v0.0.0.0/")).toBe("/builds/v0.0.0.0/index.html");
    expect(readArchivedBuildRedirect("/", "/builds/v0.3.10.0/")).toBe("/builds/v0.3.10.0/index.html");
    expect(readArchivedBuildRedirect("/", "/")).toBeNull();
    expect(readArchivedBuildRedirect("/builds/v0.0.0.0/", "/builds/v0.0.0.0/")).toBeNull();
  });
});

describe("the version the app shows", () => {
  it("drops trailing zero parts but keeps major.minor", () => {
    expect(displayVersion("1.0.0.0")).toBe("1.0");
    expect(displayVersion("1.2.0.0")).toBe("1.2");
    expect(displayVersion("1.2.1.0")).toBe("1.2.1");
    expect(displayVersion("1.2.1.3")).toBe("1.2.1.3");
  });

  it("is v1.0 at the public release", () => {
    expect(latestPostaVersion).toBe("1.0.0.0");
    expect(displayVersion(latestPostaVersion)).toBe("1.0");
  });
});
