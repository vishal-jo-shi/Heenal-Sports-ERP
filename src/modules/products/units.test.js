import assert from "node:assert/strict";
import test from "node:test";
import {
  centsForSaleUnit,
  convertToBaseUnits,
  normalizeBaseUnit,
  normalizePackOptions
} from "./units.js";

test("pack options normalize optional prices and preserve the package factor", () => {
  assert.deepEqual(normalizePackOptions([
    { pack_name: "Box of 12", units_per_pack: "12", selling_price: "" }
  ]), [{
    pack_name: "Box of 12",
    units_per_pack: 12,
    selling_price: null
  }]);
});

test("pack options reject duplicate sizes and fractional quantities", () => {
  assert.throws(() => normalizePackOptions([
    { pack_name: "Small box", units_per_pack: 6 },
    { pack_name: "Large box", units_per_pack: 6 }
  ]), /Only one pack option/);
  assert.throws(() => normalizePackOptions([
    { pack_name: "Half pack", units_per_pack: 1.5 }
  ]), /must contain/);
});

test("receiving and transfer quantities convert to base units safely", () => {
  assert.equal(convertToBaseUnits(3, 12), 36);
  assert.throws(() => convertToBaseUnits(2147483647, 2), /maximum supported/);
});

test("pack pricing uses a price override or the base-price multiplication fallback", () => {
  assert.equal(centsForSaleUnit("15.25", { units_per_pack: 12, selling_price: null }), 18300);
  assert.equal(centsForSaleUnit("15.25", { units_per_pack: 12, selling_price: "169.99" }), 16999);
});

test("base unit labels must be non-empty", () => {
  assert.equal(normalizeBaseUnit(" pairs "), "pairs");
  assert.throws(() => normalizeBaseUnit(" "), /base unit label/);
});
