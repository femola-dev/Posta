import { describe, expect, it } from "vitest";

import { archivedBuildHost, compareVersions, latestPostaVersion, postaVersions, readArchivedBuildRedirect, readRunningBuild, resolveBuildUrl, publicReleaseNotes } from "./versions";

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

  it("numbers every release 0.MAJOR.MINOR.FIX until launch", () => {
    // Posta hasn't launched: everything is version 0, and launch is 1.0.0.0 (see "Versioning" in CHANGELOG.md).
    for (const entry of postaVersions) expect(entry.version).toMatch(/^0\.\d+\.\d+\.\d+$/u);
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

describe("public release notes", () => {
  it("lists only the newest releases, newest first, without developer names", () => {
    const notes = publicReleaseNotes();
    expect(notes).toHaveLength(5);
    expect(notes[0]!.version).toBe(latestPostaVersion);
    for (const note of notes) expect(note.summary).not.toMatch(/Toolcraft|Iconify|Mediabunny|IndexedDB|Figma|Phosphor|\/app\//u);
  });
});
