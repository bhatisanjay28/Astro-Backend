import { describe, expect, test } from "bun:test";
import { newVersionIsLive, versionIsLive } from "../scripts/deploy-worker";

const versionList = (id: string) => ({ items: [{ id }] });
const serving = (...ids: Array<[string, number]>) => ({
  deployments: [{ versions: ids.map(([version_id, percentage]) => ({ version_id, percentage })) }],
});

describe("deploy-worker — is the deployed version live", () => {
  test("live when the uploaded version serves 100 % in the newest deployment", () => {
    expect(versionIsLive(serving(["new", 100]), "new")).toBe(true);
  });

  test("not live while the uploaded version gets only part of the traffic", () => {
    expect(versionIsLive(serving(["previous", 90], ["new", 10]), "new")).toBe(false);
  });

  test("not live without a version id or on empty and malformed answers", () => {
    expect(versionIsLive(serving(["new", 100]), null)).toBe(false);
    expect(versionIsLive({}, "new")).toBe(false);
    expect(versionIsLive({ deployments: [] }, "new")).toBe(false);
    expect(versionIsLive({ deployments: [{ versions: [] }] }, "new")).toBe(false);
  });
});

describe("deploy-worker — is a new version live (wrangler reported no version id)", () => {
  test("live when a version other than the previous one serves (deploy created despite the error)", () => {
    expect(newVersionIsLive(versionList("new"), serving(["new", 100]), "previous")).toBe(true);
  });

  test("not live when the upload succeeded but the previous version still serves (15 December)", () => {
    expect(newVersionIsLive(versionList("new"), serving(["previous", 100]), "previous")).toBe(
      false,
    );
  });

  test("not live when nothing new was uploaded — a failure before the upload never passes", () => {
    expect(newVersionIsLive(versionList("previous"), serving(["previous", 100]), "previous")).toBe(
      false,
    );
  });

  test("not live on empty answers or without a previous id to compare with", () => {
    expect(newVersionIsLive({}, {}, "previous")).toBe(false);
    expect(newVersionIsLive({ items: [] }, { deployments: [] }, "previous")).toBe(false);
    expect(newVersionIsLive(versionList("new"), serving(["new", 100]), null)).toBe(false);
  });
});
