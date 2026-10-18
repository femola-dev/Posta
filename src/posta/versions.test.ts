import { describe, expect, it } from "vitest";

import {
  archivedBuildHost,
  compareVersions,
  latestPostaVersion,
  postaVersions,
  readArchivedBuildRedirect,
  readRunningBuild,
  resolveBuildUrl,
} from "./versions";

const latestHost = { hostname: "localhost", port: "3002", protocol: "http:" };
const archiveHost = { hostname: "v1-1.localhost", port: "3002", protocol: "http:" };

describe("posta versions", () => {
  it("lists releases in order with unique numbers", () => {
    const numbers = postaVersions.map((entry) => entry.version);
    expect(numbers).toEqual([...numbers].sort(compareVersions));
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(latestPostaVersion).toBe(numbers.at(-1));
    expect(["2", "1.1", "10", "1"].sort(compareVersions)).toEqual(["1", "1.1", "2", "10"]);
  });

  it("reads the running build from the Vite base URL", () => {
    expect(readRunningBuild("/")).toBe("latest");
    expect(readRunningBuild("/builds/v3/")).toBe("3");
    expect(readRunningBuild("/builds/v1.1/")).toBe("1.1");
    expect(readRunningBuild("/something/")).toBe("latest");
  });

  it("stays put when the target is the running build", () => {
    expect(resolveBuildUrl("latest", "latest", latestHost)).toBeNull();
    expect(resolveBuildUrl(latestPostaVersion, "latest", latestHost)).toBeNull();
    expect(resolveBuildUrl("1", "1", archiveHost)).toBeNull();
  });

  it("opens each frozen build on its own host and Latest on the latest host", () => {
    expect(resolveBuildUrl("1", "1.1", archiveHost)).toBe("http://v1.localhost:3002/builds/v1/index.html");
    expect(resolveBuildUrl("1", "latest", latestHost)).toBe("http://v1.localhost:3002/builds/v1/index.html");
    expect(resolveBuildUrl("4.7", "latest", latestHost)).toBe("http://v4-7.localhost:3002/builds/v4.7/index.html");
    // `npm run dev` prints 127.0.0.1; frozen builds still get their own host.
    expect(resolveBuildUrl("1", "latest", { ...latestHost, hostname: "127.0.0.1" })).toBe("http://v1.localhost:3002/builds/v1/index.html");
    expect(resolveBuildUrl("latest", "1", archiveHost)).toBe("http://localhost:3002/");
    expect(resolveBuildUrl("latest", "1", { ...archiveHost, port: "" })).toBe("http://localhost/");
    expect(new Set(postaVersions.map((entry) => archivedBuildHost(entry.version))).size).toBe(postaVersions.length);
    expect(postaVersions.map((entry) => archivedBuildHost(entry.version))).not.toContain("localhost");
  });

  it("keeps the same host away from localhost", () => {
    const deployed = { hostname: "posta.example", port: "", protocol: "https:" };
    expect(resolveBuildUrl("latest", "1", deployed)).toBe("https://posta.example/");
    expect(resolveBuildUrl("1", "latest", deployed)).toBe("https://posta.example/builds/v1/index.html");
  });

  it("sends a reloaded frozen-build URL back to the frozen file", () => {
    expect(readArchivedBuildRedirect("/", "/builds/v1/")).toBe("/builds/v1/index.html");
    expect(readArchivedBuildRedirect("/", "/builds/v1.1/")).toBe("/builds/v1.1/index.html");
    expect(readArchivedBuildRedirect("/", "/")).toBeNull();
    expect(readArchivedBuildRedirect("/builds/v1/", "/builds/v1/")).toBeNull();
  });
});
