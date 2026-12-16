import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

// The pages are tested elsewhere; here only whether the app opens.
vi.mock("../src/pages/DrillMap/DrillMap", () => ({ default: () => <h1>Exploration Map page</h1> }));
vi.mock("../src/pages/TechnoMap/TechnoMap", () => ({ default: () => <h1>Techno Map page</h1> }));
vi.mock("../src/components/NewYearGreeting/NewYearGreeting", () => ({ default: () => null }));

import App from "../src/App";
import { checkWebsiteAccess } from "../src/services/websiteAccess";

function respond(status, body) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
    String(url).endsWith("/api/me")
      ? new Response(JSON.stringify(body), { status })
      : new Response(null, { status: 200 }),
  );
}

const member = { username: "jdoe", account: "BDOM\\jdoe", domain: "BDOM", lastVerified: null };

describe("website access by AD group", () => {
  beforeEach(() => {
    window.localStorage.removeItem("website-access");
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens the app for a member of an allowed group", async () => {
    respond(200, { ...member, isAuthorized: true });

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Exploration Map page" })).toBeTruthy();
  });

  it("shows Access denied, with the account, to a user outside the groups", async () => {
    respond(200, { ...member, account: "BDOM\\other", isAuthorized: false });

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeTruthy();
    expect(screen.getByText("BDOM\\other")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Exploration Map page" })).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("treats a backend without the group check (no isAuthorized) as allowed", async () => {
    respond(200, member);

    await expect(checkWebsiteAccess()).resolves.toEqual({ status: "allowed", userName: "BDOM\\jdoe", source: "backend" });
  });

  it("asks the API with Windows credentials", async () => {
    const fetchSpy = respond(200, member);

    await checkWebsiteAccess();

    expect(fetchSpy).toHaveBeenCalledWith(expect.stringMatching(/\/api\/me$/), expect.objectContaining({ credentials: "include" }));
  });

  it("uses the last backend answer while the backend cannot be reached", async () => {
    const fetchSpy = respond(200, { ...member, account: "BDOM\\other", isAuthorized: false });
    await checkWebsiteAccess();

    fetchSpy.mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(checkWebsiteAccess()).resolves.toEqual({ status: "denied", userName: "BDOM\\other", source: "cache" });
  });

  it("opens an allowed user's app from the saved answer when offline", async () => {
    const fetchSpy = respond(200, { ...member, isAuthorized: true });
    await checkWebsiteAccess();
    fetchSpy.mockRejectedValue(new TypeError("Failed to fetch"));

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Exploration Map page" })).toBeTruthy();
  });

  it("asks a never-verified user to check again, and retries", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Can't verify your Windows account" })).toBeTruthy();

    fetchSpy.mockImplementation(async () => Response.json({ ...member, isAuthorized: true }));
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));

    expect(await screen.findByRole("heading", { name: "Exploration Map page" })).toBeTruthy();
  });

  it("treats a 401 (no Windows sign-in) like an unreachable backend", async () => {
    respond(401, null);

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Can't verify your Windows account" })).toBeTruthy();
  });
});
