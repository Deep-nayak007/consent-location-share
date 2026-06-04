const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { URL } = require("url");

const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || "0.0.0.0";
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "requests.json");

const CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8"
};

const KNOWN_COUNTRY_CALLING_CODES = new Set([
  "1", "7",
  "20", "27", "30", "31", "32", "33", "34", "36", "39", "40", "41", "43", "44", "45", "46", "47", "48", "49",
  "51", "52", "53", "54", "55", "56", "57", "58", "60", "61", "62", "63", "64", "65", "66", "81", "82", "84",
  "86", "90", "91", "92", "93", "94", "95", "98",
  "211", "212", "213", "216", "218", "220", "221", "222", "223", "224", "225", "226", "227", "228", "229",
  "230", "231", "232", "233", "234", "235", "236", "237", "238", "239", "240", "241", "242", "243", "244",
  "245", "246", "247", "248", "249", "250", "251", "252", "253", "254", "255", "256", "257", "258", "260",
  "261", "262", "263", "264", "265", "266", "267", "268", "269", "290", "291", "297", "298", "299",
  "350", "351", "352", "353", "354", "355", "356", "357", "358", "359", "370", "371", "372", "373", "374",
  "375", "376", "377", "378", "379", "380", "381", "382", "383", "385", "386", "387", "389", "420", "421",
  "423", "500", "501", "502", "503", "504", "505", "506", "507", "508", "509", "590", "591", "592", "593",
  "594", "595", "596", "597", "598", "599", "670", "672", "673", "674", "675", "676", "677", "678", "679",
  "680", "681", "682", "683", "685", "686", "687", "688", "689", "690", "691", "692", "850", "852", "853",
  "855", "856", "880", "886", "960", "961", "962", "963", "964", "965", "966", "967", "968", "970", "971",
  "972", "973", "974", "975", "976", "977", "992", "993", "994", "995", "996", "998"
]);

const CALLING_CODE_LABELS = {
  "1": "NANP region",
  "7": "Russia / Kazakhstan",
  "20": "Egypt",
  "27": "South Africa",
  "44": "United Kingdom",
  "52": "Mexico",
  "61": "Australia",
  "81": "Japan",
  "86": "China",
  "91": "India",
  "971": "United Arab Emirates"
};

function ensureDataFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ requests: [] }, null, 2));
  }
}

function readStore() {
  ensureDataFile();
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (!Array.isArray(parsed.requests)) {
      return { requests: [] };
    }
    return parsed;
  } catch {
    return { requests: [] };
  }
}

function writeStore(store) {
  ensureDataFile();
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2));
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

function sendNotFound(response) {
  sendJson(response, 404, { error: "Not found" });
}

function findCountryCallingCode(digits) {
  for (let length = 3; length >= 1; length -= 1) {
    const candidate = digits.slice(0, length);
    if (KNOWN_COUNTRY_CALLING_CODES.has(candidate)) {
      return candidate;
    }
  }
  return "";
}

function parseInternationalPhone(phone) {
  const raw = String(phone || "").trim();
  const compact = raw.replace(/[()\-\s.]/g, "");
  if (!/^\+?\d+$/.test(compact) && !/^00\d+$/.test(compact)) {
    return null;
  }

  let digits = compact.startsWith("+") ? compact.slice(1) : compact;
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }

  if (!/^\d{8,15}$/.test(digits)) {
    return null;
  }

  const countryCode = findCountryCallingCode(digits);
  if (!countryCode) {
    return null;
  }

  const nationalNumber = digits.slice(countryCode.length);
  if (nationalNumber.length < 4) {
    return null;
  }

  return {
    e164: `+${countryCode}${nationalNumber}`,
    countryCode,
    countryLabel: CALLING_CODE_LABELS[countryCode] || `Country calling code +${countryCode}`,
    nationalNumber
  };
}

function buildMapUrls(latitude, longitude) {
  const encodedCoordinates = encodeURIComponent(`${latitude},${longitude}`);
  return {
    mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodedCoordinates}`,
    satelliteUrl: `https://www.google.com/maps/@?api=1&map_action=map&center=${encodedCoordinates}&zoom=19&basemap=satellite`
  };
}

function publicRequest(requestRecord, includeLocation = false) {
  return {
    id: requestRecord.id,
    phone: requestRecord.phone,
    countryCode: requestRecord.countryCode,
    countryLabel: requestRecord.countryLabel,
    nationalNumber: requestRecord.nationalNumber,
    note: requestRecord.note,
    status: requestRecord.status,
    createdAt: requestRecord.createdAt,
    updatedAt: requestRecord.updatedAt,
    location: includeLocation ? requestRecord.location : null
  };
}

function collectJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", chunk => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error("Request body is too large"));
        request.destroy();
      }
    });
    request.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    request.on("error", reject);
  });
}

function serveStatic(response, pathname) {
  const safePathname = pathname === "/" ? "/index.html" : pathname;
  const resolvedPath = path.normalize(path.join(PUBLIC_DIR, safePathname));

  if (!resolvedPath.startsWith(PUBLIC_DIR)) {
    sendNotFound(response);
    return;
  }

  fs.readFile(resolvedPath, (error, content) => {
    if (error) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (fallbackError, fallbackContent) => {
        if (fallbackError) {
          sendNotFound(response);
          return;
        }
        response.writeHead(200, { "Content-Type": CONTENT_TYPES[".html"] });
        response.end(fallbackContent);
      });
      return;
    }

    const extension = path.extname(resolvedPath);
    response.writeHead(200, {
      "Content-Type": CONTENT_TYPES[extension] || "application/octet-stream",
      "Cache-Control": extension === ".html" ? "no-store" : "public, max-age=3600"
    });
    response.end(content);
  });
}

function getRequestById(id) {
  const store = readStore();
  const record = store.requests.find(item => item.id === id);
  return { store, record };
}

async function handleApi(request, response, url) {
  if (request.method === "POST" && url.pathname === "/api/requests") {
    let payload;
    try {
      payload = await collectJson(request);
    } catch (error) {
      sendJson(response, 400, { error: error.message });
      return;
    }

    const parsedPhone = parseInternationalPhone(payload.phone);
    if (!parsedPhone) {
      sendJson(response, 400, { error: "Enter a valid international number, for example +15551234567 or +919876543210." });
      return;
    }

    const now = new Date().toISOString();
    const record = {
      id: crypto.randomUUID(),
      requesterToken: crypto.randomBytes(24).toString("hex"),
      phone: parsedPhone.e164,
      countryCode: parsedPhone.countryCode,
      countryLabel: parsedPhone.countryLabel,
      nationalNumber: parsedPhone.nationalNumber,
      note: String(payload.note || "").trim().slice(0, 140),
      status: "pending",
      createdAt: now,
      updatedAt: now,
      location: null
    };

    const store = readStore();
    store.requests.unshift(record);
    writeStore(store);

    sendJson(response, 201, {
      request: publicRequest(record),
      requesterToken: record.requesterToken
    });
    return;
  }

  const requestMatch = url.pathname.match(/^\/api\/requests\/([^/]+)$/);
  if (request.method === "GET" && requestMatch) {
    const { record } = getRequestById(requestMatch[1]);
    if (!record) {
      sendNotFound(response);
      return;
    }
    const requesterToken = url.searchParams.get("token");
    const includeLocation = requesterToken === record.requesterToken;
    sendJson(response, 200, { request: publicRequest(record, includeLocation) });
    return;
  }

  const locationMatch = url.pathname.match(/^\/api\/requests\/([^/]+)\/location$/);
  if (request.method === "POST" && locationMatch) {
    let payload;
    try {
      payload = await collectJson(request);
    } catch (error) {
      sendJson(response, 400, { error: error.message });
      return;
    }

    const latitude = Number(payload.latitude);
    const longitude = Number(payload.longitude);
    const accuracy = Number(payload.accuracy);

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      sendJson(response, 400, { error: "Location coordinates are invalid." });
      return;
    }

    const { store, record } = getRequestById(locationMatch[1]);
    if (!record) {
      sendNotFound(response);
      return;
    }

    const now = new Date().toISOString();
    record.status = "shared";
    record.updatedAt = now;
    record.location = {
      latitude,
      longitude,
      accuracy: Number.isFinite(accuracy) ? accuracy : null,
      capturedAt: now,
      ...buildMapUrls(latitude, longitude)
    };
    writeStore(store);

    sendJson(response, 200, { request: publicRequest(record, true) });
    return;
  }

  sendNotFound(response);
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

  if (request.method === "GET" && url.pathname === "/healthz") {
    sendJson(response, 200, { status: "ok" });
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    handleApi(request, response, url).catch(error => {
      sendJson(response, 500, { error: error.message || "Server error" });
    });
    return;
  }

  serveStatic(response, url.pathname);
});

server.listen(PORT, HOST, () => {
  ensureDataFile();
  console.log(`Consent location app running at http://${HOST}:${PORT}`);
});
