const views = {
  home: document.querySelector("#homeView"),
  share: document.querySelector("#shareView"),
  request: document.querySelector("#requestView")
};

const requestForm = document.querySelector("#requestForm");
const phoneInput = document.querySelector("#phoneInput");
const noteInput = document.querySelector("#noteInput");
const createdPanel = document.querySelector("#createdPanel");
const shareLinkInput = document.querySelector("#shareLinkInput");
const copyLinkButton = document.querySelector("#copyLinkButton");
const smsLink = document.querySelector("#smsLink");
const whatsAppLink = document.querySelector("#whatsAppLink");
const homeStatus = document.querySelector("#homeStatus");
const homeMapActions = document.querySelector("#homeMapActions");
const homeMapsButton = document.querySelector("#homeMapsButton");
const homeSatelliteButton = document.querySelector("#homeSatelliteButton");
const shareNote = document.querySelector("#shareNote");
const shareLocationButton = document.querySelector("#shareLocationButton");
const shareStatus = document.querySelector("#shareStatus");
const requestStatus = document.querySelector("#requestStatus");
const mapActions = document.querySelector("#mapActions");
const mapsButton = document.querySelector("#mapsButton");
const satelliteButton = document.querySelector("#satelliteButton");

let currentRequestId = null;
let currentRequesterToken = "";
let pollTimer = null;

function showView(name) {
  Object.entries(views).forEach(([viewName, element]) => {
    element.hidden = viewName !== name;
  });
}

function setStatus(element, message, mode = "") {
  element.className = `request-status ${mode}`.trim();
  element.innerHTML = message;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function googleMapsUrl(location) {
  const coordinates = encodeURIComponent(`${location.latitude},${location.longitude}`);
  return `https://www.google.com/maps/search/?api=1&query=${coordinates}`;
}

function satelliteMapsUrl(location) {
  const coordinates = encodeURIComponent(`${location.latitude},${location.longitude}`);
  return `https://www.google.com/maps/@?api=1&map_action=map&center=${coordinates}&zoom=19&basemap=satellite`;
}

function setMapLinks(mapLinkElements, location) {
  if (!mapLinkElements) {
    return;
  }

  mapLinkElements.container.hidden = false;
  mapLinkElements.pin.href = location.mapsUrl || googleMapsUrl(location);
  mapLinkElements.satellite.href = location.satelliteUrl || satelliteMapsUrl(location);
}

function hideMapLinks(mapLinkElements) {
  if (mapLinkElements) {
    mapLinkElements.container.hidden = true;
  }
}

function formatLocation(location) {
  const accuracy = location.accuracy ? `${Math.round(location.accuracy)} meters` : "not reported";
  const capturedAt = new Date(location.capturedAt).toLocaleString();
  return `
    <strong>Location shared</strong><br>
    Latitude: ${location.latitude.toFixed(6)}<br>
    Longitude: ${location.longitude.toFixed(6)}<br>
    Accuracy: ${accuracy}<br>
    Captured: ${capturedAt}
  `;
}

function formatPhoneDetails(request) {
  const countryDetail = request.countryCode
    ? `<br>Country code: +${escapeHtml(request.countryCode)}`
    : "";
  const countryLabel = request.countryLabel
    ? `<br>Region: ${escapeHtml(request.countryLabel)}`
    : "";
  return `<strong>${escapeHtml(request.phone)}</strong>${countryDetail}${countryLabel}`;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Request failed");
  }
  return payload;
}

function buildShareMessage(link, note) {
  const cleanNote = note ? `${note}\n\n` : "";
  return `${cleanNote}Please open this link and approve location sharing:\n${link}`;
}

function updateOutboundLinks(phone, link, note) {
  const message = buildShareMessage(link, note);
  const encodedMessage = encodeURIComponent(message);
  const digitsOnly = phone.replace(/\D/g, "");

  smsLink.href = `sms:${encodeURIComponent(phone)}?&body=${encodedMessage}`;
  whatsAppLink.href = digitsOnly
    ? `https://wa.me/${digitsOnly}?text=${encodedMessage}`
    : `https://wa.me/?text=${encodedMessage}`;
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

async function renderRequestStatus(id, element, token = "", mapLinkElements = null) {
  const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : "";
  const { request } = await api(`/api/requests/${id}${tokenQuery}`);

  if (request.status === "shared" && request.location) {
    setStatus(element, formatLocation(request.location), "success");
    setMapLinks(mapLinkElements, request.location);
    stopPolling();
    return request;
  }

  hideMapLinks(mapLinkElements);
  setStatus(element, `<strong>Waiting for consent</strong><br>${formatPhoneDetails(request)}`);
  return request;
}

function startPolling(id, element, token = "", mapLinkElements = null) {
  stopPolling();
  renderRequestStatus(id, element, token, mapLinkElements).catch(error => setStatus(element, escapeHtml(error.message), "error"));
  pollTimer = setInterval(() => {
    renderRequestStatus(id, element, token, mapLinkElements).catch(error => setStatus(element, escapeHtml(error.message), "error"));
  }, 4000);
}

function getIdFromPath(prefix) {
  const parts = window.location.pathname.split("/").filter(Boolean);
  return parts[0] === prefix ? parts[1] : null;
}

async function initShareView(id) {
  showView("share");
  currentRequestId = id;

  try {
    const { request } = await api(`/api/requests/${id}`);
    shareNote.textContent = request.note || "A location share was requested for this phone number.";
    if (request.status === "shared") {
      setStatus(shareStatus, "Location has already been shared.", "success");
    } else {
      setStatus(shareStatus, "Ready when you are.");
    }
  } catch (error) {
    setStatus(shareStatus, escapeHtml(error.message), "error");
    shareLocationButton.disabled = true;
  }
}

function getBrowserLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("This browser does not support location sharing."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      position => resolve(position),
      error => {
        const messages = {
          1: "Location permission was denied.",
          2: "Location is unavailable right now.",
          3: "Location request timed out."
        };
        reject(new Error(messages[error.code] || "Location request failed."));
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000
      }
    );
  });
}

requestForm.addEventListener("submit", async event => {
  event.preventDefault();
  const phone = phoneInput.value.trim();
  const note = noteInput.value.trim();

  setStatus(homeStatus, "Creating request...");
  createdPanel.hidden = false;

  try {
    const { request, requesterToken } = await api("/api/requests", {
      method: "POST",
      body: JSON.stringify({ phone, note })
    });

    const shareLink = `${window.location.origin}/share/${request.id}`;
    const statusLink = `${window.location.origin}/request/${request.id}?token=${encodeURIComponent(requesterToken)}`;

    shareLinkInput.value = shareLink;
    updateOutboundLinks(request.phone, shareLink, request.note);
    window.history.replaceState(null, "", `/request/${request.id}?token=${encodeURIComponent(requesterToken)}`);
    currentRequestId = request.id;
    currentRequesterToken = requesterToken;
    hideMapLinks({ container: homeMapActions });
    setStatus(homeStatus, `<strong>Request created</strong><br>${formatPhoneDetails(request)}<br><a href="${statusLink}">${statusLink}</a>`);
    startPolling(request.id, homeStatus, requesterToken, {
      container: homeMapActions,
      pin: homeMapsButton,
      satellite: homeSatelliteButton
    });
  } catch (error) {
    setStatus(homeStatus, escapeHtml(error.message), "error");
  }
});

copyLinkButton.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(shareLinkInput.value);
    copyLinkButton.textContent = "Copied";
    setTimeout(() => {
      copyLinkButton.textContent = "Copy";
    }, 1400);
  } catch {
    shareLinkInput.select();
    document.execCommand("copy");
  }
});

shareLocationButton.addEventListener("click", async () => {
  if (!currentRequestId) {
    return;
  }

  shareLocationButton.disabled = true;
  setStatus(shareStatus, "Requesting your browser location...");

  try {
    const position = await getBrowserLocation();
    const { request } = await api(`/api/requests/${currentRequestId}/location`, {
      method: "POST",
      body: JSON.stringify({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy
      })
    });

    setStatus(shareStatus, formatLocation(request.location), "success");
    window.location.href = request.location.satelliteUrl || satelliteMapsUrl(request.location);
  } catch (error) {
    shareLocationButton.disabled = false;
    setStatus(shareStatus, escapeHtml(error.message), "error");
  }
});

function init() {
  const shareId = getIdFromPath("share");
  const requestId = getIdFromPath("request");

  if (shareId) {
    initShareView(shareId);
    return;
  }

  if (requestId) {
    showView("request");
    currentRequestId = requestId;
    currentRequesterToken = new URLSearchParams(window.location.search).get("token") || "";
    hideMapLinks({ container: mapActions });
    startPolling(requestId, requestStatus, currentRequesterToken, {
      container: mapActions,
      pin: mapsButton,
      satellite: satelliteButton
    });
    return;
  }

  showView("home");
  setStatus(homeStatus, "Create a request to begin.");
}

init();
