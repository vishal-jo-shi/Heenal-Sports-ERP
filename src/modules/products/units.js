const MAX_PACK_SIZE = 100000;
const MAX_STOCK_QUANTITY = 2147483647;
const MAX_PRICE_CENTS = 9999999999;

export function normalizeBaseUnit(value) {
  const baseUnit = String(value ?? "").trim();
  if (!baseUnit || baseUnit.length > 50) {
    throw new Error("Enter a base unit label no longer than 50 characters (for example, pairs or balls).");
  }
  return baseUnit;
}

export function normalizePackOptions(value, { allowIds = false } = {}) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 20) {
    throw new Error("Provide no more than 20 valid pack options.");
  }

  const names = new Set();
  const sizes = new Set();
  return value.map((option, index) => {
    const packName = String(option?.pack_name ?? "").trim();
    const unitsPerPack = Number(option?.units_per_pack);
    const rawPrice = option?.selling_price;
    const sellingPrice = rawPrice == null || String(rawPrice).trim() === ""
      ? null
      : Number(rawPrice);
    const normalizedName = packName.toLocaleLowerCase();

    if (!packName || packName.length > 80) {
      throw new Error(`Pack option ${index + 1} needs a name up to 80 characters.`);
    }
    if (!Number.isSafeInteger(unitsPerPack) || unitsPerPack < 2 || unitsPerPack > MAX_PACK_SIZE) {
      throw new Error(`Pack option "${packName}" must contain between 2 and ${MAX_PACK_SIZE} base units.`);
    }
    if (sellingPrice !== null &&
        (!Number.isFinite(sellingPrice) || sellingPrice < 0 ||
         Math.round(sellingPrice * 100) > MAX_PRICE_CENTS)) {
      throw new Error(`Pack option "${packName}" needs a valid non-negative selling price.`);
    }
    if (names.has(normalizedName)) {
      throw new Error(`Pack option name "${packName}" is duplicated.`);
    }
    if (sizes.has(unitsPerPack)) {
      throw new Error(`Only one pack option can contain ${unitsPerPack} base units.`);
    }

    const result = {
      pack_name: packName,
      units_per_pack: unitsPerPack,
      selling_price: sellingPrice
    };
    if (allowIds && option?.id != null && String(option.id).trim() !== "") {
      const id = Number(option.id);
      if (!Number.isSafeInteger(id) || id < 1) {
        throw new Error(`Pack option ${index + 1} has an invalid identifier.`);
      }
      result.id = id;
    }
    names.add(normalizedName);
    sizes.add(unitsPerPack);
    return result;
  });
}

export function convertToBaseUnits(quantityValue, unitsPerSaleUnitValue = 1) {
  const quantity = Number(quantityValue);
  const unitsPerSaleUnit = Number(unitsPerSaleUnitValue);
  if (!Number.isSafeInteger(quantity) || quantity < 1 ||
      !Number.isSafeInteger(unitsPerSaleUnit) || unitsPerSaleUnit < 1) {
    throw new Error("Quantity must be a positive whole number.");
  }

  const baseUnits = quantity * unitsPerSaleUnit;
  if (!Number.isSafeInteger(baseUnits) || baseUnits > MAX_STOCK_QUANTITY) {
    throw new Error("Converted quantity exceeds the maximum supported stock amount.");
  }
  return baseUnits;
}

export function centsForSaleUnit(basePriceValue, packOption = null) {
  const basePrice = Number(basePriceValue);
  const basePriceCents = Math.round(basePrice * 100);
  const unitsPerSaleUnit = packOption ? Number(packOption.units_per_pack) : 1;
  const overridePrice = packOption?.selling_price;
  const cents = overridePrice == null
    ? basePriceCents * unitsPerSaleUnit
    : Math.round(Number(overridePrice) * 100);
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > MAX_PRICE_CENTS) {
    throw new Error("The selected selling unit has an invalid price.");
  }
  return cents;
}
