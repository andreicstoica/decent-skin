import { useQueryClient } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import { useSaveMachineSettings } from "../src/api/useDecaidSettings";
import { fakeGateway, queryWrapper } from "./support/gateway";

test("confirmed USB disable updates the boolean while preserving other settings", async () => {
  const gw = fakeGateway();
  gw.on("POST /machine/settings", () => ({ status: 204 }));
  const { result } = renderHook(() => ({ client: useQueryClient(), save: useSaveMachineSettings() }),
    { wrapper: queryWrapper() });
  const key = ["machine-settings"];
  result.current.client.setQueryData(key, { usb: true, fan: 50 });
  await act(() => result.current.save.mutateAsync({ usb: "disable" }));
  expect(result.current.client.getQueryData(key)).toEqual({ usb: false, fan: 50 });
});
