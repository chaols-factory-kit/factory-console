import { describe, expect, it } from "vitest";
import type { Place } from "./model.ts";
import { shipText } from "./ship.ts";

const place = (ship?: Place["ship"]): Place => ({ box: "上線", ...(ship ? { ship } : {}) }) as Place;

describe("shipText", () => {
  it.each([
    ["waiting", "等上線"],
    ["running", "上線中"],
    ["failed", "上線沒成功，看留言"],
  ] as const)("%s 寫 %s", (ship, text) => {
    expect(shipText(place(ship))).toBe(text);
  });

  it("沒有這個欄位、沒有位置：null", () => {
    expect(shipText(place())).toBeNull();
    expect(shipText(null)).toBeNull();
    expect(shipText(undefined)).toBeNull();
  });
});
