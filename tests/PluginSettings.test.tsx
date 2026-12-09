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
];

describe("PluginSettings", () => {
  test("lists installed plugins with status/source and toggles enable/disable", async () => {
    const gw = fakeGateway();
    let loaded = false;
    gw.on("GET /plugins", () => ({
      json: samplePlugins.map((p) => (p.id === "visualizer.reaplugin" ? { ...p, loaded } : p)),
    }));
    gw.on("POST /plugins/visualizer.reaplugin/enable", () => {
      loaded = true;
      return { status: 200, json: { message: "enabled", id: "visualizer.reaplugin" } };
    });

    render(<PluginSettings />, { wrapper: queryWrapper() });

    expect(await screen.findByText("Bag Lookup")).toBeTruthy();
    expect(screen.getByText(/v0\.1\.1 · andreicstoica\/decent-skin@plugin-dist/)).toBeTruthy();
    expect(screen.getByText("Visualizer")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Enable Visualizer" }));
    await waitFor(() => expect(gw.calls).toContain("POST /plugins/visualizer.reaplugin/enable"));
    expect(await screen.findByRole("button", { name: "Disable Visualizer" })).toBeTruthy();
  });

  test("edits plugin settings, keeps untouched secure credentials omitted, and supports clearing secure keys", async () => {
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

    // Update model only -> must NOT send geminiApiKey in patch.
    fireEvent.change(modelInput, { target: { value: "gemini-3.8-flash" } });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => expect(postedPatches).toHaveLength(1));
    expect(postedPatches[0]).toEqual({ model: "gemini-3.8-flash" });

    // Enter a new Gemini API key -> sends trimmed key and clears password input afterward.
    const keyInput = screen.getByLabelText("Gemini API key") as HTMLInputElement;
    fireEvent.change(keyInput, { target: { value: "  AIzaNewKey999  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => expect(postedPatches).toHaveLength(2));
    expect(postedPatches[1]).toEqual({ geminiApiKey: "AIzaNewKey999" });
    await waitFor(() => expect(keyInput.value).toBe(""));

    // Clear the stored API key -> sends null and updates badge to Not set.
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    await waitFor(() => expect(postedPatches).toHaveLength(3));
    expect(postedPatches[2]).toEqual({ geminiApiKey: null });
    expect(await screen.findByText("Not set")).toBeTruthy();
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
    fireEvent.click(screen.getByRole("button", { name: "Save settings" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Decaid blocked saving plugin settings");
  });
});
