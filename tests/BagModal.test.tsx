import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BagModal } from "../src/components/BagModal.tsx";
import type { PreparedPhoto } from "../src/api/imagePrep.ts";
import { fakeGateway, queryWrapper } from "./support/gateway.ts";

const mockPrepareBagPhoto = vi.fn<(file: Blob) => Promise<PreparedPhoto>>();

vi.mock("../src/api/imagePrep.ts", () => ({
  prepareBagPhoto: (file: Blob) => mockPrepareBagPhoto(file),
}));

beforeEach(() => {
  sessionStorage.clear();
  mockPrepareBagPhoto.mockReset();
  mockPrepareBagPhoto.mockResolvedValue({
    base64: "RkFLRUpQRUc=",
    previewUrl: "data:image/jpeg;base64,RkFLRUpQRUc=",
    bytes: 1200,
    width: 1200,
    height: 1600,
  });
});

function setupReadyStatus(gw: ReturnType<typeof fakeGateway>) {
  gw.on("GET /plugins/bag-lookup.reaplugin/status", () => ({
    json: { protocolVersion: 1, pluginVersion: "0.1.0", configured: true, model: "gemini-2.5-flash" },
  }));
}

describe("BagModal photo scan & rich dossier flow", () => {
  test("hides photo controls when plugin is absent and keeps manual entry working", async () => {
    const gw = fakeGateway();
    let createdBean: unknown;
    let createdBatch: unknown;
    gw.on("POST /beans", (body) => {
      createdBean = body;
      return { status: 201, json: { id: "bean-1", ...(body as object) } };
    });
    gw.on("POST /beans/bean-1/batches", (body) => {
      createdBatch = body;
      return { status: 201, json: { id: "batch-1", beanId: "bean-1", ...(body as object) } };
    });
    gw.on("PUT /workflow", () => ({ status: 200, json: {} }));

    const onClose = vi.fn();
    render(<BagModal onClose={onClose} />, { wrapper: queryWrapper() });

    await waitFor(() => expect(gw.calls).toContain("GET /plugins/bag-lookup.reaplugin/status"));
    expect(screen.queryByRole("region", { name: "Scan coffee bag" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Roaster"), { target: { value: "Sey" } });
    fireEvent.change(screen.getByLabelText("Coffee"), { target: { value: "Worka" } });
    fireEvent.change(screen.getByLabelText("Producer / Farm"), { target: { value: "Worka Co-op" } });
    fireEvent.change(screen.getByLabelText("Elevation (m)"), { target: { value: "1900-2100" } });
    fireEvent.click(screen.getByRole("button", { name: "Save & load bag" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(createdBean).toMatchObject({
      roaster: "Sey",
      name: "Worka",
      producer: "Worka Co-op",
      altitude: [1900, 2100],
    });
    expect(createdBatch).toBeTruthy();
  });

  test("shows setup hint when plugin is installed without an API key", async () => {
    const gw = fakeGateway();
    gw.on("GET /plugins/bag-lookup.reaplugin/status", () => ({
      json: { protocolVersion: 1, pluginVersion: "0.1.0", configured: false, model: "gemini-2.5-flash" },
    }));

    render(<BagModal onClose={() => {}} />, { wrapper: queryWrapper() });
    expect(await screen.findByText("Needs API key")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Bag Lookup/i }).getAttribute("href")).toContain(
      "/api/v1/plugins/settings.reaplugin/ui",
    );
  });

  test("scans photo, runs web lookup without writing to Decaid until Save, and protects user edits", async () => {
    const gw = fakeGateway();
    setupReadyStatus(gw);
    gw.on("POST /plugins/bag-lookup.reaplugin/read", () => ({
      json: {
        model: "gemini-2.5-flash",
        read: {
          roaster: "La Cabra",
          name: "El Vergel",
          country: "Colombia",
          region: "Tolima",
          producer: "Bayter Family",
          processing: "Washed",
          variety: ["Pink Bourbon"],
          altitude: [1550, 1750],
          roastLevel: "Light",
          roastDate: null,
          roastDateRaw: null,
          harvestDate: "2026",
          weight: 250,
          decaf: false,
          tastingNotes: "Blood orange, jasmine",
          bagNotes: "Bag back blurb.",
          confidence: "high",
          warnings: [],
        },
      },
    }));
    gw.on("POST /plugins/bag-lookup.reaplugin/lookup", () => ({
      json: {
        model: "gemini-2.5-flash",
        lookup: {
          match: "exact",
          country: "Colombia",
          region: "Tolima",
          producer: "Finca El Vergel",
          processing: "Natural",
          variety: ["Pink Bourbon"],
          altitude: [1500, 1600],
          roastLevel: "Light",
          harvestDate: "2025",
          tastingNotes: "Web notes",
          farmStory: "Full roaster farm story.",
          producerNotes: "36h fermentation.",
          roasterRecipe: { dose: 18, yield: 42, timeSeconds: 26, temperatureC: 93, restDays: 14, notes: "Rest 14 days." },
          sources: [{ title: "La Cabra — El Vergel", url: "https://lacabra.com/el-vergel" }],
          candidates: [],
          conflicts: [],
        },
      },
    }));

    let savedBeanPayload: unknown;
    let savedBatchPayload: unknown;
    gw.on("POST /beans", (body) => {
      savedBeanPayload = body;
      return { status: 201, json: { id: "bean-lacabra", ...(body as object) } };
    });
    gw.on("POST /beans/bean-lacabra/batches", (body) => {
      savedBatchPayload = body;
      return { status: 201, json: { id: "batch-lacabra", beanId: "bean-lacabra", ...(body as object) } };
    });
    gw.on("PUT /workflow", () => ({ status: 200, json: {} }));

    const onClose = vi.fn();
    render(<BagModal onClose={onClose} />, { wrapper: queryWrapper() });

    const takeInput = (await screen.findByLabelText("Take photo")) as HTMLInputElement;
    const libraryInput = screen.getByLabelText("Photo library") as HTMLInputElement;
    expect(takeInput.getAttribute("accept")).toBe("image/*");
    expect(takeInput.getAttribute("capture")).toBe("environment");
    expect(libraryInput.getAttribute("accept")).toBe("image/*");
    expect(libraryInput.multiple).toBe(true);
    expect(screen.queryByRole("button", { name: "Scan & fill" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Search web" })).toBeNull();
    expect(screen.getByText(/Photos are sent to Google Gemini/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Roast date"), { target: { value: "2026-12-02" } });

    const file = new File(["jpg"], "front.jpg", { type: "image/jpeg" });
    fireEvent.change(takeInput, { target: { files: [file] } });
    expect(await screen.findByAltText("Coffee bag photo 1")).toBeTruthy();
    expect((screen.getByLabelText("Photo library") as HTMLInputElement).multiple).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Scan & fill" }));

    await waitFor(() => expect((screen.getByLabelText("Roaster") as HTMLInputElement).value).toBe("La Cabra"));
    expect((screen.getByLabelText("Coffee") as HTMLInputElement).value).toBe("El Vergel");
    expect((screen.getByLabelText("Process") as HTMLInputElement).value).toBe("Washed");
    expect((screen.getByLabelText("Elevation (m)") as HTMLInputElement).value).toBe("1550–1750");
    expect((screen.getByLabelText("Roast date") as HTMLInputElement).value).toBe("2026-12-02");
    expect((screen.getByLabelText("Farm & origin story") as HTMLTextAreaElement).value).toBe("Full roaster farm story.");
    expect(screen.getByRole("link", { name: /La Cabra — El Vergel/i }).getAttribute("href")).toBe(
      "https://lacabra.com/el-vergel",
    );

    expect(gw.calls.some((c) => c.startsWith("POST /beans") || c.startsWith("PUT /workflow"))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Save & load bag" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());

    expect(savedBeanPayload).toMatchObject({
      roaster: "La Cabra",
      name: "El Vergel",
      producer: "Bayter Family",
      altitude: [1550, 1750],
      notes: "Blood orange, jasmine",
      extras: {
        cubby: {
          schema: 1,
          farmStory: "Full roaster farm story.",
          producerNotes: "36h fermentation.",
          roasterRecipe: { dose: 18, yield: 42, timeSeconds: 26, temperatureC: 93, restDays: 14, notes: "Rest 14 days." },
          sources: [{ title: "La Cabra — El Vergel", url: "https://lacabra.com/el-vergel" }],
        },
      },
    });
    expect(savedBatchPayload).toMatchObject({
      roastDate: "2026-12-02T00:00:00.000Z",
      harvestDate: "2026",
    });
  });

  test("multi-selects up to 2 library photos, caps overflow, replaces photo 1, and scans in order", async () => {
    const gw = fakeGateway();
    setupReadyStatus(gw);
    mockPrepareBagPhoto
      .mockResolvedValueOnce({ base64: "RlJPTlQx", previewUrl: "data:image/jpeg;base64,MQ==", bytes: 100, width: 100, height: 100 })
      .mockResolvedValueOnce({ base64: "QkFDSzA=", previewUrl: "data:image/jpeg;base64,Mg==", bytes: 100, width: 100, height: 100 })
      .mockResolvedValueOnce({ base64: "RlJPTlQy", previewUrl: "data:image/jpeg;base64,Mw==", bytes: 100, width: 100, height: 100 })
      .mockResolvedValueOnce({ base64: "QkFDSzE=", previewUrl: "data:image/jpeg;base64,NA==", bytes: 100, width: 100, height: 100 });

    let sentReadBody: unknown;
    gw.on("POST /plugins/bag-lookup.reaplugin/read", (body) => {
      sentReadBody = body;
      return {
        json: {
          model: "gemini-2.5-flash",
          read: { roaster: "Sey", name: "Worka", roastDate: null, warnings: ["Roast date missing on bottom"] },
        },
      };
    });
    gw.on("POST /plugins/bag-lookup.reaplugin/lookup", () => ({
      json: {
        model: "gemini-2.5-flash",
        lookup: { match: "none", sources: [], candidates: [], conflicts: [] },
      },
    }));

    render(<BagModal onClose={() => {}} />, { wrapper: queryWrapper() });

    fireEvent.change(await screen.findByLabelText("Photo library"), {
      target: {
        files: [
          new File(["f1"], "f1.jpg", { type: "image/jpeg" }),
          new File(["b1"], "b1.jpg", { type: "image/jpeg" }),
          new File(["extra"], "extra.jpg", { type: "image/jpeg" }),
        ],
      },
    });
    expect(await screen.findByAltText("Coffee bag photo 1")).toBeTruthy();
    expect(await screen.findByAltText("Coffee bag photo 2")).toBeTruthy();
    expect(screen.getByText("Using the first 2 photos.")).toBeTruthy();
    expect(screen.queryByLabelText("Take photo")).toBeNull();
    expect(screen.queryByLabelText("Photo library")).toBeNull();
    expect(mockPrepareBagPhoto).toHaveBeenCalledTimes(2);

    fireEvent.change(screen.getByLabelText("Replace photo 1"), {
      target: { files: [new File(["f2"], "f2.jpg", { type: "image/jpeg" })] },
    });
    await waitFor(() => expect(mockPrepareBagPhoto).toHaveBeenCalledTimes(3));

    fireEvent.click(screen.getByRole("button", { name: "Remove photo 2" }));
    expect((screen.getByLabelText("Photo library") as HTMLInputElement).multiple).toBe(false);
    fireEvent.change(screen.getByLabelText("Photo library"), {
      target: {
        files: [
          new File(["b2"], "b2.jpg", { type: "image/jpeg" }),
          new File(["b3"], "b3.jpg", { type: "image/jpeg" }),
        ],
      },
    });
    expect(await screen.findByAltText("Coffee bag photo 2")).toBeTruthy();
    expect(screen.getByText("Up to 2 photos — kept the first one.")).toBeTruthy();
    expect(mockPrepareBagPhoto).toHaveBeenCalledTimes(4);

    fireEvent.click(screen.getByRole("button", { name: "Scan & fill" }));
    await waitFor(() => expect(sentReadBody).toBeTruthy());

    expect(sentReadBody).toMatchObject({
      images: [
        { mimeType: "image/jpeg", data: "RlJPTlQy" },
        { mimeType: "image/jpeg", data: "QkFDSzE=" },
      ],
    });
    // Untouched today() roast date cleared to blank, and existing roast-date warning not duplicated.
    expect((screen.getByLabelText("Roast date") as HTMLInputElement).value).toBe("");
    expect(screen.getByText("Roast date missing on bottom")).toBeTruthy();
    expect(screen.queryByText(/Roast date wasn’t read/i)).toBeNull();
  });

  test("ignores stale scan response when photo is removed mid-flight and preserves live typing", async () => {
    const gw = fakeGateway();
    setupReadyStatus(gw);

    let resolveRead!: (val: { status: number; json: unknown }) => void;
    render(<BagModal onClose={() => {}} />, { wrapper: queryWrapper() });
    const takeInput = await screen.findByLabelText("Take photo");
    fireEvent.change(takeInput, { target: { files: [new File(["a"], "a.jpg", { type: "image/jpeg" })] } });
    await screen.findByAltText("Coffee bag photo 1");

    const prevFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/read")) {
        const result = await new Promise<{ status: number; json: unknown }>((r) => {
          resolveRead = r;
        });
        return new Response(JSON.stringify(result.json), {
          status: result.status,
          headers: { "Content-Type": "application/json" },
        });
      }
      return prevFetch(input, init);
    }) as typeof fetch;

    fireEvent.click(screen.getByRole("button", { name: "Scan & fill" }));
    await waitFor(() => expect(resolveRead).toBeTypeOf("function"));

    // First test: removing photo invalidates in-flight request.
    fireEvent.click(screen.getByRole("button", { name: "Remove photo 1" }));
    resolveRead({
      status: 200,
      json: { model: "gemini-2.5-flash", read: { roaster: "Stale Roaster", name: "Stale Coffee", warnings: [] } },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect((screen.getByLabelText("Roaster") as HTMLInputElement).value).toBe("");

    // Second test: live user typing during an active /read is preserved when /read finishes.
    fireEvent.change(await screen.findByLabelText("Take photo"), {
      target: { files: [new File(["b"], "b.jpg", { type: "image/jpeg" })] },
    });
    await screen.findByAltText("Coffee bag photo 1");
    fireEvent.click(screen.getByRole("button", { name: "Scan & fill" }));
    await waitFor(() => expect(resolveRead).toBeTypeOf("function"));

    fireEvent.change(screen.getByLabelText("Tasting notes"), { target: { value: "My own note" } });
    resolveRead({
      status: 200,
      json: {
        model: "gemini-2.5-flash",
        read: { roaster: "Tim Wendelboe", name: "Finca Tamana", tastingNotes: "Peach", warnings: [] },
      },
    });

    await waitFor(() => expect((screen.getByLabelText("Roaster") as HTMLInputElement).value).toBe("Tim Wendelboe"));
    expect((screen.getByLabelText("Tasting notes") as HTMLInputElement).value).toBe("My own note");
  });

  test("shows Search web when identity typed without photos, keeps read fields when web lookup fails, and renders safe likely candidates", async () => {
    const gw = fakeGateway();
    setupReadyStatus(gw);
    gw.on("POST /plugins/bag-lookup.reaplugin/read", () => ({
      json: {
        model: "gemini-2.5-flash",
        read: { roaster: "Misread Roaster", name: "Worka", processing: "Washed", warnings: [] },
      },
    }));
    gw.on("POST /plugins/bag-lookup.reaplugin/lookup", () => ({
      status: 502,
      json: { error: "Upstream timeout." },
    }));

    render(<BagModal onClose={() => {}} />, { wrapper: queryWrapper() });
    await screen.findByLabelText("Take photo");
    expect(screen.queryByRole("button", { name: "Search web" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Coffee"), { target: { value: "Worka" } });
    expect(screen.getByRole("button", { name: "Search web" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Scan & fill" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Take photo"), {
      target: { files: [new File(["a"], "a.jpg", { type: "image/jpeg" })] },
    });
    await screen.findByAltText("Coffee bag photo 1");
    fireEvent.click(screen.getByRole("button", { name: "Scan & fill" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("what was filled from the bag");
    expect((screen.getByLabelText("Process") as HTMLInputElement).value).toBe("Washed");

    // Manual Search web failure uses direct error without "what was filled from the bag".
    fireEvent.change(screen.getByLabelText("Roaster"), { target: { value: "Sey" } });
    fireEvent.click(screen.getByRole("button", { name: "Search web" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Upstream timeout."));

    // Next Search web succeeds with match: "likely" and replaces conflicts cleanly.
    let sentLookupBody: unknown;
    gw.on("POST /plugins/bag-lookup.reaplugin/lookup", (body) => {
      sentLookupBody = body;
      return {
        json: {
          model: "gemini-2.5-flash",
          lookup: {
            match: "likely",
            country: "Ethiopia",
            sources: [{ title: "Sey Worka", url: "https://seycoffee.com/worka" }],
            candidates: [
              { title: "Worka 2026", url: "https://seycoffee.com/worka-2026", why: "Current release" },
              { title: "Unsafe", url: "http://seycoffee.com/old", why: "Insecure" },
            ],
            conflicts: ["Web shows 2025 harvest; verify bag stamp."],
          },
        },
      };
    });

    fireEvent.click(screen.getByRole("button", { name: "Search web" }));
    expect(await screen.findByText(/probable match/i)).toBeTruthy();
    expect(sentLookupBody).toMatchObject({ roaster: "Sey", name: "Worka" });
    expect(screen.getByRole("link", { name: "Worka 2026" }).getAttribute("href")).toBe(
      "https://seycoffee.com/worka-2026",
    );
    expect(screen.queryByRole("link", { name: "Unsafe" })).toBeNull();

    // Re-running Search web replaces conflicts instead of duplicating them.
    fireEvent.click(screen.getByRole("button", { name: "Search web" }));
    await waitFor(() => expect(screen.getAllByText(/Web shows 2025 harvest/i)).toHaveLength(1));
  });

  test("partial-save recovery retries batch without recreating bean", async () => {
    const gw = fakeGateway();
    gw.on("GET /plugins/bag-lookup.reaplugin/status", () => ({ status: 404 }));
    gw.on("POST /beans", (body) => ({ status: 201, json: { id: "bean-partial", ...(body as object) } }));
    gw.on("POST /beans/bean-partial/batches", () => ({ status: 500 }));

    const onClose = vi.fn();
    render(<BagModal onClose={onClose} />, { wrapper: queryWrapper() });
    fireEvent.change(screen.getByLabelText("Roaster"), { target: { value: "Onyx" } });
    fireEvent.change(screen.getByLabelText("Coffee"), { target: { value: "Monarch" } });
    fireEvent.click(screen.getByRole("button", { name: "Save & load bag" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Coffee saved, but the roast wasn’t");
    expect((screen.getByLabelText("Roaster") as HTMLInputElement).disabled).toBe(true);

    gw.on("POST /beans/bean-partial/batches", (body) => ({
      status: 201,
      json: { id: "batch-partial", beanId: "bean-partial", ...(body as object) },
    }));
    gw.on("PUT /workflow", () => ({ status: 200, json: {} }));

    fireEvent.click(screen.getByRole("button", { name: "Save & load bag" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(gw.calls.filter((c) => c === "POST /beans")).toHaveLength(1);
    expect(gw.calls.filter((c) => c === "POST /beans/bean-partial/batches")).toHaveLength(2);
  });

  test("offers Add as new roast for duplicate bean and supports Retry loading if workflow fails", async () => {
    const gw = fakeGateway();
    gw.on("GET /plugins/bag-lookup.reaplugin/status", () => ({ status: 404 }));
    let batchBody: unknown;
    gw.on("POST /beans/bean-neon/batches", (body) => {
      batchBody = body;
      return { status: 201, json: { id: "batch-new", beanId: "bean-neon", ...(body as object) } };
    });
    gw.on("PUT /workflow", () => ({ status: 500 }));

    const onClose = vi.fn();
    render(
      <BagModal
        existingBeans={[{ bean: { id: "bean-neon", roaster: "September", name: "Neon Sorbet" }, batches: [] }]}
        onClose={onClose}
      />,
      { wrapper: queryWrapper() },
    );

    fireEvent.change(screen.getByLabelText("Roaster"), { target: { value: "september" } });
    fireEvent.change(screen.getByLabelText("Coffee"), { target: { value: "Neon Sorbet" } });
    fireEvent.change(screen.getByLabelText("Harvest"), { target: { value: "2026" } });

    const newRoastBtn = await screen.findByRole("button", { name: "Add as new roast" });
    fireEvent.click(newRoastBtn);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Saved, but not loaded");
    expect(batchBody).toMatchObject({ harvestDate: "2026" });

    gw.on("PUT /workflow", () => ({ status: 200, json: {} }));
    fireEvent.click(screen.getByRole("button", { name: "Retry loading" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(gw.calls.some((c) => c === "POST /beans")).toBe(false);
    expect(gw.calls.filter((c) => c === "POST /beans/bean-neon/batches")).toHaveLength(1);
  });

  test("edit mode preserves unrelated bean.extras keys and saves updated dossier", async () => {
    const gw = fakeGateway();
    let putBody: unknown;
    gw.on("PUT /beans/bean-1", (body) => {
      putBody = body;
      return { status: 200, json: { id: "bean-1" } };
    });
    gw.on("PUT /bean-batches/batch-1", () => ({ status: 200, json: {} }));

    const onClose = vi.fn();
    render(
      <BagModal
        bean={{
          id: "bean-1",
          roaster: "Sey",
          name: "Worka",
          extras: { thirdParty: { keep: true }, cubby: { schema: 1, farmStory: "Old story" } },
        }}
        batch={{ id: "batch-1", beanId: "bean-1", weightRemaining: 180 }}
        onClose={onClose}
      />,
      { wrapper: queryWrapper() },
    );

    const story = screen.getByLabelText("Farm & origin story") as HTMLTextAreaElement;
    expect(story.value).toBe("Old story");
    fireEvent.change(story, { target: { value: "Updated story" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(putBody).toMatchObject({
      extras: {
        thirdParty: { keep: true },
        cubby: { schema: 1, farmStory: "Updated story" },
      },
    });
  });

  test("restores sessionStorage draft across remount and clears on explicit close", async () => {
    const gw = fakeGateway();
    gw.on("GET /plugins/bag-lookup.reaplugin/status", () => ({ status: 404 }));

    const { unmount } = render(<BagModal onClose={() => {}} />, { wrapper: queryWrapper() });
    fireEvent.change(screen.getByLabelText("Roaster"), { target: { value: "Heart" } });
    unmount();

    const onClose = vi.fn();
    render(<BagModal onClose={onClose} />, { wrapper: queryWrapper() });
    expect((screen.getByLabelText("Roaster") as HTMLInputElement).value).toBe("Heart");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(sessionStorage.getItem("cubby:bag-draft")).toBeNull();
  });

  test("wraps form grid inside .bagform__stack inside fieldset and disables nested controls when saved", async () => {
    const gw = fakeGateway();
    gw.on("GET /plugins/bag-lookup.reaplugin/status", () => ({ status: 404 }));
    gw.on("POST /beans", (body) => ({ status: 201, json: { id: "bean-stack", ...(body as object) } }));
    gw.on("POST /beans/bean-stack/batches", (body) => ({
      status: 201,
      json: { id: "batch-stack", beanId: "bean-stack", ...(body as object) },
    }));
    gw.on("PUT /workflow", () => ({ status: 500 }));

    const { container } = render(<BagModal onClose={() => {}} />, { wrapper: queryWrapper() });

    const fieldset = container.querySelector("fieldset.bagform__fields") as HTMLFieldSetElement | null;
    expect(fieldset).toBeTruthy();
    expect(fieldset?.disabled).toBe(false);
    expect(fieldset?.querySelector(":scope > .bagform__stack > .bagform__grid")).toBeTruthy();
    expect(fieldset?.querySelector(":scope > .bagform__grid")).toBeNull();

    const roasterInput = screen.getByLabelText("Roaster") as HTMLInputElement;
    const roastDateInput = screen.getByLabelText("Roast date") as HTMLInputElement;
    expect(roasterInput.matches(":disabled")).toBe(false);

    fireEvent.change(roasterInput, { target: { value: "Sey" } });
    fireEvent.change(screen.getByLabelText("Coffee"), { target: { value: "Pink Bourbon" } });
    fireEvent.click(screen.getByRole("button", { name: "Save & load bag" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(fieldset?.disabled).toBe(true);
    expect(roasterInput.matches(":disabled")).toBe(true);
    expect(roastDateInput.matches(":disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Freeze bag" }).matches(":disabled")).toBe(true);
  });

  test("accepts exact gram weights like 283g (step=1) and hides photo scan on the Decaid tablet host", async () => {
    const gw = fakeGateway();
    setupReadyStatus(gw);
    let savedBatch: unknown;
    gw.on("POST /beans", (body) => ({ status: 201, json: { id: "bean-283", ...(body as object) } }));
    gw.on("POST /beans/bean-283/batches", (body) => {
      savedBatch = body;
      return { status: 201, json: { id: "batch-283", beanId: "bean-283", ...(body as object) } };
    });
    gw.on("PUT /workflow", () => ({ status: 200, json: {} }));

    const prevHost = window.__DECENT_HOST__;
    window.__DECENT_HOST__ = true;
    try {
      const onClose = vi.fn();
      render(<BagModal onClose={onClose} />, { wrapper: queryWrapper() });

      const weightInput = screen.getByLabelText("Bag weight (g)") as HTMLInputElement;
      expect(weightInput.step).toBe("1");
      fireEvent.change(screen.getByLabelText("Roaster"), { target: { value: "Heart" } });
      fireEvent.change(screen.getByLabelText("Coffee"), { target: { value: "Stereo" } });
      fireEvent.change(weightInput, { target: { value: "283" } });
      expect(weightInput.checkValidity()).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: "Save & load bag" }));
      await waitFor(() => expect(onClose).toHaveBeenCalledOnce());

      expect(savedBatch).toMatchObject({ weight: 283 });
      expect(screen.queryByRole("region", { name: "Scan coffee bag" })).toBeNull();
      expect(gw.calls).not.toContain("GET /plugins/bag-lookup.reaplugin/status");
    } finally {
      window.__DECENT_HOST__ = prevHost;
    }
  });

  async function scanForArchive(configured = true) {
    const gw = fakeGateway();
    setupReadyStatus(gw);
    gw.on("GET /plugins/packaging-archive.reaplugin/status", () => ({ json: { configured } }));
    gw.on("POST /plugins/bag-lookup.reaplugin/read", () => ({
      json: { model: "m", read: { roaster: "La Cabra", name: "El Vergel", country: "Colombia", warnings: [] } },
    }));
    const lookup = {
      json: {
        model: "m",
        lookup: {
          match: "exact", roasterCountry: "Denmark", processing: "Washed", variety: ["Pink Bourbon"],
          sources: [], candidates: [], conflicts: [],
        },
      },
    };
    gw.on("POST /plugins/bag-lookup.reaplugin/lookup", () => lookup);
    gw.on("POST /beans", () => ({ status: 201, json: { id: "bean-0001" } }));
    gw.on("POST /beans/bean-0001/batches", () => ({
      status: 201, json: { id: "batch-1", beanId: "bean-0001" },
    }));
    gw.on("PUT /workflow", () => ({ status: 200, json: {} }));
    const shot = { previewUrl: "data:,", bytes: 1, width: 1, height: 1 };
    mockPrepareBagPhoto
      .mockResolvedValueOnce({ ...shot, base64: "RlJPTlQ=" })
      .mockResolvedValueOnce({ ...shot, base64: "QkFDSw==" });

    const onClose = vi.fn();
    render(<BagModal onClose={onClose} />, { wrapper: queryWrapper() });
    fireEvent.change(await screen.findByLabelText("Photo library"), {
      target: { files: [new File(["a"], "front.jpg"), new File(["b"], "back.jpg")] },
    });
    await screen.findByLabelText("Replace photo 2");
    return { gw, onClose, lookup };
  }

  async function saveScan() {
    fireEvent.click(await screen.findByRole("button", { name: "Scan & fill" }));
    await screen.findByText("Filled from bag & roaster page.");
    fireEvent.click(screen.getByRole("button", { name: "Save & load bag" }));
  }

  test("closes after saving when the archive is unconfigured", async () => {
    const { gw, onClose } = await scanForArchive(false);
    await saveScan();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(screen.queryByText(/archive/i)).toBeNull();
    expect(gw.calls).not.toContain("POST /plugins/packaging-archive.reaplugin/add");
  });

  test("ignores a country returned after the roaster changed", async () => {
    const { gw, lookup } = await scanForArchive();
    gw.on("POST /plugins/bag-lookup.reaplugin/lookup", () => {
      fireEvent.change(screen.getByLabelText("Roaster"), { target: { value: "Sey" } });
      return lookup;
    });
    await saveScan();
    await screen.findByText("Sey — El Vergel");
    expect(screen.queryByText(/Roasted in Denmark/)).toBeNull();
  });

  test("keeps the dialog open during add and allows retry after a plugin error", async () => {
    const { gw, onClose } = await scanForArchive();
    await saveScan();
    const add = await screen.findByRole("button", { name: "Add to archive" });
    let respond: ((response: Response) => void) | undefined;
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() =>
      new Promise<Response>((resolve) => { respond = resolve; }),
    );
    fireEvent.click(add);
    await screen.findByText("Adding…");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByLabelText("Close").matches(":disabled")).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    if (!respond) throw new Error("Add request never started");
    respond(Response.json({ error: "Archive full" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Archive full");
    expect(add.matches(":disabled")).toBe(false);
    gw.on("POST /plugins/packaging-archive.reaplugin/add", () => ({ json: { rebuilding: false } }));
    fireEvent.click(add);
    await screen.findByText(/^Added, but your site/);
  });

  test("offers a saved scan to the archive, sends the picked photo with looked-up facts, and can undo", async () => {
    const { gw, onClose } = await scanForArchive();
    const add = vi.fn(() => ({ json: { rebuilding: true } }));
    gw.on("POST /plugins/packaging-archive.reaplugin/add", add);
    const remove = vi.fn(() => ({ json: { rebuilding: true } }));
    gw.on("POST /plugins/packaging-archive.reaplugin/remove", remove);
    await saveScan();
    await screen.findByRole("heading", { name: "Add to your packaging archive?" });
    expect(onClose).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Photo 1" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Photo 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Add to archive" }));

    await screen.findByText(/^Added\. It should be on your site/);
    expect(add).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      id: "bean-0001", photo: "QkFDSw==", roaster: "La Cabra", name: "El Vergel",
      roasterCountry: "Denmark", country: "Colombia", processing: "Washed", variety: ["Pink Bourbon"],
    }));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await screen.findByText(/^Removed\./);
    expect(remove).toHaveBeenCalledExactlyOnceWith({ id: "bean-0001" });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
