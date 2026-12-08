import { afterEach, describe, expect, test, vi } from "vitest";
import { prepareBagPhoto } from "../src/api/imagePrep.ts";

describe("prepareBagPhoto", () => {
  const realImage = globalThis.Image;
  const realCreateObjectURL = URL.createObjectURL;
  const realRevokeObjectURL = URL.revokeObjectURL;

  afterEach(() => {
    globalThis.Image = realImage;
    URL.createObjectURL = realCreateObjectURL;
    URL.revokeObjectURL = realRevokeObjectURL;
    vi.restoreAllMocks();
  });

  function setupDomMocks({
    width,
    height,
    failLoad = false,
    sizeForAttempt,
  }: {
    width: number;
    height: number;
    failLoad?: boolean;
    sizeForAttempt: (w: number, h: number, quality: number) => number;
  }) {
    const createObjectURL = vi.fn(() => "blob:mock-photo");
    const revokeObjectURL = vi.fn();
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;

    class MockImage {
      naturalWidth = width;
      naturalHeight = height;
      width = width;
      height = height;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => {
          if (failLoad) this.onerror?.();
          else this.onload?.();
        });
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    const attempts: Array<{ w: number; h: number; quality: number }> = [];
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ({
      drawImage,
    }) as unknown as CanvasRenderingContext2D);

    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
      this: HTMLCanvasElement,
      cb: BlobCallback,
      _type?: string,
      quality?: number,
    ) {
      const q = typeof quality === "number" ? quality : 0.82;
      attempts.push({ w: this.width, h: this.height, quality: q });
      const size = sizeForAttempt(this.width, this.height, q);
      cb(new Blob([new Uint8Array(size)], { type: "image/jpeg" }));
    });

    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
      "data:image/jpeg;base64,VEhVTUI=",
    );

    return { createObjectURL, revokeObjectURL, attempts, drawImage };
  }

  test("scales large image to 1600px, generates thumbnail, strips data URL prefix, and revokes object URL", async () => {
    const { revokeObjectURL, attempts, drawImage } = setupDomMocks({
      width: 3200,
      height: 2400,
      sizeForAttempt: () => 120_000,
    });

    const res = await prepareBagPhoto(new Blob(["raw"], { type: "image/jpeg" }));
    expect(attempts).toEqual([{ w: 1600, h: 1200, quality: 0.82 }]);
    expect(res.width).toBe(1600);
    expect(res.height).toBe(1200);
    expect(res.bytes).toBe(120_000);
    expect(res.base64.length).toBeGreaterThan(0);
    expect(res.base64).not.toContain("data:image");
    expect(res.previewUrl).toBe("data:image/jpeg;base64,VEhVTUI=");
    expect(drawImage).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-photo");
  });

  test("steps quality down and falls back to 1200px when image stays over maxBytes", async () => {
    const { attempts, revokeObjectURL } = setupDomMocks({
      width: 2400,
      height: 1800,
      sizeForAttempt: (w, _h, q) => (w === 1600 ? 400_000 : q > 0.5 ? 360_000 : 210_000),
    });

    const res = await prepareBagPhoto(new Blob(["big"]), 340_000);
    expect(attempts.map((a) => [a.w, a.quality])).toEqual([
      [1600, 0.82],
      [1600, 0.72],
      [1600, 0.62],
      [1600, 0.5],
      [1200, 0.62],
      [1200, 0.48],
    ]);
    expect(res.width).toBe(1200);
    expect(res.height).toBe(900);
    expect(res.bytes).toBe(210_000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-photo");
  });

  test("rejects clearly and revokes object URL on decode failure, empty dimensions, or unshrinkable file", async () => {
    const failedDecode = setupDomMocks({
      width: 1000,
      height: 1000,
      failLoad: true,
      sizeForAttempt: () => 100,
    });
    await expect(prepareBagPhoto(new Blob(["bad"]))).rejects.toThrow("Could not read that photo");
    expect(failedDecode.revokeObjectURL).toHaveBeenCalledWith("blob:mock-photo");

    const zeroDims = setupDomMocks({
      width: 0,
      height: 0,
      sizeForAttempt: () => 100,
    });
    await expect(prepareBagPhoto(new Blob(["zero"]))).rejects.toThrow("empty dimensions");
    expect(zeroDims.revokeObjectURL).toHaveBeenCalledWith("blob:mock-photo");

    const huge = setupDomMocks({
      width: 2000,
      height: 2000,
      sizeForAttempt: () => 500_000,
    });
    await expect(prepareBagPhoto(new Blob(["huge"]), 340_000)).rejects.toThrow("too large");
    expect(huge.revokeObjectURL).toHaveBeenCalledWith("blob:mock-photo");
  });
});
