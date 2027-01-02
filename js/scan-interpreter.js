const AI_LABELS = {
  "00": "SSCC",
  "01": "GTIN",
  "02": "Contained item GTIN",
  "10": "Lot or batch",
  "11": "Production date",
  "13": "Packaging date",
  "15": "Best-before date",
  "17": "Expiration date",
  "20": "Product variant",
  "21": "Serial number",
  "30": "Count",
  "37": "Trade-item count"
};

const FIXED_AI_LENGTHS = {
  "00": 18,
  "01": 14,
  "02": 14,
  "11": 6,
  "13": 6,
  "15": 6,
  "17": 6,
  "20": 2
};

export function isValidGtin(value) {
  if (typeof value !== "string" || !/^\d+$/.test(value) || ![8, 12, 13, 14].includes(value.length)) return false;
  const digits = value.split("").map(Number);
  let sum = 0;
  let weight = 3;
  for (let index = digits.length - 2; index >= 0; index--) {
    sum += digits[index] * weight;
    weight = weight === 3 ? 1 : 3;
  }
  return (10 - (sum % 10)) % 10 === digits[digits.length - 1];
}

function isKnownAi(ai) {
  return Object.prototype.hasOwnProperty.call(AI_LABELS, ai) || /^310\d$/.test(ai);
}

function fieldLabel(ai) {
  if (/^310\d$/.test(ai)) return "Net weight in kilograms";
  return AI_LABELS[ai] || "GS1 field";
}

function addField(fields, ai, value) {
  if (!isKnownAi(ai)) return;
  fields["AI " + ai + " — " + fieldLabel(ai)] = value;
}

function parseParenthesized(value) {
  const matches = Array.from(value.matchAll(/\((\d{2,4})\)/g));
  if (!matches.length) return null;
  const fields = {};
  matches.forEach(function (match, index) {
    const start = match.index + match[0].length;
    const end = index + 1 < matches.length ? matches[index + 1].index : value.length;
    addField(fields, match[1], value.slice(start, end).replace(/[\u001d]/g, "").trim());
  });
  return fields;
}

function parseRawGs1(value) {
  if (!/^(?:00|01|02|10|11|13|15|17|20|21|30|37|310\d)/.test(value)) return null;
  const fields = {};
  let index = 0;
  while (index < value.length) {
    if (value.charCodeAt(index) === 29) {
      index++;
      continue;
    }
    const ai = /^310\d/.test(value.slice(index, index + 4))
      ? value.slice(index, index + 4)
      : Object.keys(AI_LABELS).sort(function (a, b) { return b.length - a.length; })
        .find(function (candidate) { return value.startsWith(candidate, index); });
    if (!ai || !isKnownAi(ai)) break;
    index += ai.length;
    const length = FIXED_AI_LENGTHS[ai] || (ai === "3100" || /^310\d$/.test(ai) ? 6 : null);
    let end;
    if (length) {
      end = index + length;
      if (end > value.length) break;
    } else {
      const separator = value.indexOf("\u001d", index);
      end = separator < 0 ? value.length : separator;
    }
    addField(fields, ai, value.slice(index, end));
    index = end;
  }
  return Object.keys(fields).length ? fields : null;
}

export function interpretScan(rawValue) {
  const rawCode = String(rawValue == null ? "" : rawValue).trim();
  const data = rawCode.replace(/^\](?:C1|d2)/i, "");
  const fields = parseParenthesized(data) || parseRawGs1(data) || {};
  const gtinField = Object.entries(fields).find(function (entry) {
    return /^AI (?:01|02) — /.test(entry[0]) && isValidGtin(entry[1]);
  });
  if (gtinField) {
    return { rawCode: rawCode, lookupCode: gtinField[1], fields: fields };
  }
  if (isValidGtin(data)) {
    return { rawCode: rawCode, lookupCode: data, fields: fields };
  }
  return { rawCode: rawCode, lookupCode: "", fields: fields };
}

async function lookupOpenLibrary(code, fetcher) {
  if (code.length !== 13 || !/^97[89]/.test(code)) return null;
  const response = await fetcher("https://openlibrary.org/api/books?bibkeys=ISBN:" +
    encodeURIComponent(code) + "&format=json&jscmd=data", { headers: { Accept: "application/json" } });
  if (response.status === 404) {
    return { name: "Open Library", status: "not-found", retrievedAt: new Date().toISOString(), message: "Not found (HTTP 404)", data: {} };
  }
  if (!response.ok) throw new Error("Open Library returned HTTP " + response.status);
  const books = await response.json();
  const book = books["ISBN:" + code];
  if (!book) {
    return { name: "Open Library", status: "not-found", retrievedAt: new Date().toISOString(), message: "No book record found", data: {} };
  }
  return {
    name: "Open Library",
    status: "found",
    retrievedAt: new Date().toISOString(),
    data: {
      Title: book.title,
      Authors: (book.authors || []).map(function (author) { return author.name; }).join(", "),
      Publishers: (book.publishers || []).map(function (publisher) { return publisher.name; }).join(", "),
      "Publish date": book.publish_date,
      Subjects: (book.subjects || []).slice(0, 12).map(function (subject) { return subject.name; }).join(", ")
    },
    product: { variety: book.title || "", displayName: book.title || "" }
  };
}

async function lookupOpenFoodFacts(code, fetcher) {
  const endpoint = "https://world.openfoodfacts.org/api/v2/product/" + encodeURIComponent(code) +
    ".json?fields=product_name,product_name_en,generic_name,brands,quantity,categories,ingredients_text,image_url,nutrition_grade_fr";
  const response = await fetcher(endpoint, { headers: { Accept: "application/json" } });
  if (response.status === 404) {
    return { name: "Open Food Facts", status: "not-found", retrievedAt: new Date().toISOString(), message: "Not found in Open Food Facts (HTTP 404)", data: {} };
  }
  if (!response.ok) throw new Error("Open Food Facts returned HTTP " + response.status);
  const payload = await response.json();
  if (payload.status !== 1 || !payload.product) {
    return { name: "Open Food Facts", status: "not-found", retrievedAt: new Date().toISOString(), message: "Not found in Open Food Facts", data: {} };
  }
  const item = payload.product;
  return {
    name: "Open Food Facts",
    status: "found",
    retrievedAt: new Date().toISOString(),
    data: {
      Categories: item.categories,
      Ingredients: item.ingredients_text,
      "Nutrition grade": item.nutrition_grade_fr,
      Image: item.image_url
    },
    product: {
      brand: item.brands || "",
      variety: item.generic_name || item.product_name_en || item.product_name || "",
      size: item.quantity || "",
      displayName: item.product_name || item.product_name_en || ""
    }
  };
}

async function lookupSource(name, lookup) {
  try {
    return await lookup();
  } catch (error) {
    return {
      name: name,
      status: "error",
      retrievedAt: new Date().toISOString(),
      message: error.name + ": " + error.message,
      data: {}
    };
  }
}

export function lookupSourceNames(code) {
  const names = [];
  if (code.length === 13 && /^97[89]/.test(code)) names.push("Open Library");
  names.push("Open Food Facts");
  return names;
}

export async function lookupProduct(code, fetcher, attemptedSources) {
  if (!isValidGtin(code)) throw new TypeError("Only valid GTIN-8, GTIN-12, GTIN-13, or GTIN-14 codes can be looked up");
  const request = fetcher || fetch;
  const attempted = new Set(attemptedSources || []);
  const sources = [];
  if (lookupSourceNames(code).includes("Open Library") && !attempted.has("Open Library")) {
    const source = await lookupSource("Open Library", function () { return lookupOpenLibrary(code, request); });
    if (source) sources.push(source);
  }
  if (!attempted.has("Open Food Facts")) {
    sources.push(await lookupSource("Open Food Facts", function () { return lookupOpenFoodFacts(code, request); }));
  }
  const product = {};
  sources.forEach(function (source) {
    if (source.product) Object.assign(product, source.product);
  });
  return { sources: sources, product: product };
}
