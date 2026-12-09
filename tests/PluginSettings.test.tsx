import { describe, expect, test } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PluginSettings } from "../src/components/PluginSettings.tsx";
import { fakeGateway, queryWrapper } from "./support/gateway.ts";

const samplePlugins = [
  {
    id: "bag-lookup.reaplugin",
    name: "Bag Lookup",
    author: "Andrei Stoica",
    description: "Reads coffee bag photos and looks up roaster origin notes using Google Gemini.",
    version: "0.1.1",
    permissions: ["log", "api"],
    loaded: true,
    autoLoad: true,
    source: { kind: "github_branch", repo: "andreicstoica/decent-skin", branch: "plugin-dist" },
    settings: {
      geminiApiKey: {
        type: "string",
        label: "Gemini API key",
        description: "Stored securely on this device.",
        secure: true,
      },
      model: {
        type: "string",
        label: "Gemini model",
        default: "gemini-4-hydrogen",
      },
      dailyLimit: {
        type: "number",
        label: "Daily request limit",
        default: 20,
      },
    },
  },
  {
    id: "visualizer.reaplugin",
    name: "Visualizer",
    description: "Syncs espresso shots.",
    version: "1.5.11",
    permissions: ["log", "api"],
    loaded: false,
    autoLoad: false,
    source: null,
    settings: {
      AutoUpload: {
        type: "boolean",
        label: "Upload shots automatically",
        default: false,
      },
      Mode: {
        type: "enum",
        label: "Sync mode",
        values: ["manual", "auto"],
        default: "manual",
      },
    },
  },
  {
    id: "time-to-ready.reaplugin",
    name: "Time to Ready",
    description: "Estimates heat-up time.",
    version: "1.0.0",
    permissions: ["log", "emit"],
    loaded: true,
    autoLoad: true,
    source: null,
  },
];

describe("PluginSettings", () => {
  test("uses InUseBadge for loaded plugins, omits redundant pills/buttons, and toggles enable/disable", async () => {
    const gw = fakeGateway();
    let loaded = false;
    gw.on("GET /plugins", () => ({
      json: samplePlugins.map((p) => (p.id === "visualizer.reaplugin" ? { ...p, loaded } : p)),
    }));
    gw.on("POST /plugins/visualizer.reaplugin/enable", () => {
      loaded = true;
      return { status: 200, json: { message: "enabled", id: "visualizer.reaplugin" } };
    });

    const { container } = render(<PluginSettings />, { wrapper: queryWrapper() });

    expect(await screen.findByText("Bag Lookup")).toBeTruthy();
    expect(screen.getByText(/v0\.1\.1 · andreicstoica\/decent-skin@plugin-dist/)).toBeTruthy();
    expect(screen.getByText("Visualizer")).toBeTruthy();
    expect(screen.getByText("Time to Ready")).toBeTruthy();

    // Standard InUseBadge for the two loaded plugins; no "Loaded" or "Off" tags; no Settings/Details button when plugin has no settings.
    expect(container.querySelectorAll(".inuse-badge")).toHaveLength(2);
    expect(screen.queryByText("Loaded")).toBeNull();
    expect(screen.queryByText("Off")).toBeNull();
    expect(screen.queryByRole("button", { name: /Details/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Settings for Time to Ready/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Enable Visualizer" }));
    await waitFor(() => expect(gw.calls).toContain("POST /plugins/visualizer.reaplugin/enable"));
    expect(await screen.findByRole("button", { name: "Disable Visualizer" })).toBeTruthy();
    expect(container.querySelectorAll(".inuse-badge")).toHaveLength(3);
  });

  test("edits plugin settings without clutter, keeps untouched secure keys omitted, and supports clearing secure keys", async () => {
    const gw = fakeGateway();
    let stored: Record<string, unknown> = {
      geminiApiKey: { isSet: true },
      model: "gemini-4-hydrogen",
      dailyLimit: 20,
    };
    const postedPatches: Record<string, unknown>[] = [];

    gw.on("GET /plugins", () => ({ json: samplePlugins }));
    gw.on("GET /plugins/bag-lookup.reaplugin/settings", () => ({ json: stored }));
    gw.on("POST /plugins/bag-lookup.reaplugin/settings", (body) => {
      const patch = body as Record<string, unknown>;
      postedPatches.push(patch);
      const next = { ...stored };
      for (const [k, v] of Object.entries(patch)) {
        if (k === "geminiApiKey") {
          next[k] = { isSet: typeof v === "string" && v.length > 0 };
        } else if (v === null) {
          delete next[k];
        } else {
          next[k] = v;
        }
      }
      stored = next;
      return { status: 200, json: stored };
    });

    render(<PluginSettings />, { wrapper: queryWrapper() });
    fireEvent.click(await screen.findByRole("button", { name: "Settings for Bag Lookup" }));

    const modelInput = (await screen.findByLabelText("Gemini model")) as HTMLInputElement;
    expect(modelInput.value).toBe("gemini-4-hydrogen");
    expect(screen.getByText("Saved")).toBeTruthy();
    expect(screen.queryByText("bag-lookup.reaplugin")).toBeNull();
    expect(screen.queryByText("by Andrei Stoica")).toBeNull();

    // Update model only -> must NOT send geminiApiKey in patch.
    fireEvent.change(modelInput, { target: { value: "gemini-3.8-flash" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(postedPatches).toHaveLength(1));
    expect(postedPatches[0]).toEqual({ model: "gemini-3.8-flash" });

    // Enter a new Gemini API key -> sends trimmed key and clears password input afterward.
    const keyInput = screen.getByLabelText("Gemini API key") as HTMLInputElement;
    fireEvent.change(keyInput, { target: { value: "  AIzaNewKey999  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(postedPatches).toHaveLength(2));
    expect(postedPatches[1]).toEqual({ geminiApiKey: "AIzaNewKey999" });
    await waitFor(() => expect(keyInput.value).toBe(""));

    // Clear the stored API key -> sends null and removes the Saved marker (no "Not set" noise).
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(postedPatches).toHaveLength(3));
    expect(postedPatches[2]).toEqual({ geminiApiKey: null });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Clear" })).toBeNull());
    expect(screen.queryByText("Not set")).toBeNull();
  });

  test("renders boolean and enum settings and surfaces 403 launcher-blocked error", async () => {
    const gw = fakeGateway();
    gw.on("GET /plugins", () => ({ json: samplePlugins }));
    gw.on("GET /plugins/visualizer.reaplugin/settings", () => ({
      json: { AutoUpload: false, Mode: "manual" },
    }));
    gw.on("POST /plugins/visualizer.reaplugin/settings", () => ({
      status: 403,
      json: { error: "Forbidden" },
    }));

    render(<PluginSettings />, { wrapper: queryWrapper() });
    fireEvent.click(await screen.findByRole("button", { name: "Settings for Visualizer" }));

    const modeSelect = (await screen.findByLabelText("Sync mode")) as HTMLSelectElement;
    expect(modeSelect.value).toBe("manual");

    fireEvent.click(screen.getByRole("button", { name: "On" }));
    fireEvent.change(modeSelect, { target: { value: "auto" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Decaid blocked saving plugin settings");
  });

  test("checks for plugin updates and reports updated plugins and errors", async () => {
    const gw = fakeGateway();
    gw.on("GET /plugins", () => ({ json: samplePlugins }));
    gw.on("POST /plugins/update", () => ({
      status: 200,
      json: {
        message: "Plugin update check complete",
        results: [{ item: "bag-lookup.reaplugin", status: "updated" }],
      },
    }));

    render(<PluginSettings />, { wrapper: queryWrapper() });
    await screen.findByText("Bag Lookup");

    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));
    expect(await screen.findByText("Updated Bag Lookup.")).toBeTruthy();

    gw.on("POST /plugins/update", () => ({
      status: 403,
      json: { error: "Forbidden" },
    }));
    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));
    expect(await screen.findByText(/Decaid blocked this check/i)).toBeTruthy();
  });
});
