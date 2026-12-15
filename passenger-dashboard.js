const token = window.localStorage.getItem("wimrak_token")
  || window.sessionStorage.getItem("wimrak_token");
const user = JSON.parse(
  window.localStorage.getItem("wimrak_user")
  || window.sessionStorage.getItem("wimrak_user")
  || "null"
);

if (!token || !user || user.role !== "passenger") {
  window.location.href = "login.html";
}

let rides = [];
let activeRide = null;
let map;
let driverMarker;
let socket;

const bookingForm = document.getElementById("bookingForm");
const message = document.getElementById("message");

function formatCurrency(amount) {
  return `₦${Number(amount || 0).toLocaleString()}`;
}

function showMessage(text, isError = false) {
  message.style.display = "block";
  message.style.color = isError ? "#c62828" : "#198754";
  message.textContent = text;
}

function getActiveRide() {
  return rides.find(ride =>
    !["Completed", "Cancelled"].includes(ride.status)
  );
}

function renderDashboard() {
  activeRide = getActiveRide();

  document.getElementById("totalRides").textContent = rides.length;
  document.getElementById("activeRides").textContent =
    activeRide ? 1 : 0;

  const completed = rides.filter(ride => ride.status === "Completed").length;
  document.querySelectorAll(".stat-card h2")[2].textContent = completed;

  renderCurrentRide();
  renderHistory();

  if (activeRide) {
    loadOffers(activeRide.id);
    connectTracking(activeRide);
  } else {
    document.getElementById("offers").innerHTML =
      '<h2>Driver Offers</h2><p class="empty">No active ride request.</p>';
  }
}

function renderCurrentRide() {
  const container = document.getElementById("currentRequest");

  if (!activeRide) {
    container.innerHTML =
      '<p class="empty">You don\'t have an active ride request.</p>';
    return;
  }

  container.innerHTML = `
    <div class="ride-card">
      <h3>${activeRide.pickup_address} → ${activeRide.destination_address}</h3>
      <p>Vehicle: ${activeRide.vehicle_type}</p>
      <p>Passengers: ${activeRide.passengers}</p>
      <div class="fare">${formatCurrency(activeRide.proposed_fare)}</div>
      <span class="status">${activeRide.status}</span>
      <p id="trackingInfo"></p>
    </div>
    ${["Requested", "Offer Received", "Accepted"].includes(activeRide.status)
      ? `<button class="small-btn" onclick="cancelRide(${activeRide.id})">
          Cancel Request
         </button>`
      : ""}
  `;
}

function renderHistory() {
  const history = rides.filter(ride =>
    ["Completed", "Cancelled"].includes(ride.status)
  );
  const container = document.getElementById("rideHistory");

  if (!history.length) {
    container.innerHTML =
      '<p class="empty">Your previous rides will appear here.</p>';
    return;
  }

  container.innerHTML = history.map(ride => `
    <div class="ride-card">
      <h3>${ride.pickup_address} → ${ride.destination_address}</h3>
      <p>Fare: ${formatCurrency(ride.proposed_fare)}</p>
      <span class="status">${ride.status}</span>
    </div>
  `).join("");
}

async function loadDashboard() {
  try {
    const result = await window.wimrakApi.request("/rides");
    rides = result.rides;
    renderDashboard();
  } catch (error) {
    showMessage(error.message, true);
  }
}

bookingForm.addEventListener("submit", async event => {
  event.preventDefault();

  if (getActiveRide()) {
    showMessage("Cancel your active ride before booking another.", true);
    return;
  }

  const pickup = document.getElementById("pickup").value.trim();
  const destination = document.getElementById("destination").value.trim();

  if (pickup.toLowerCase() === destination.toLowerCase()) {
    showMessage("Pickup and destination must be different.", true);
    return;
  }

  const submitButton = bookingForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  showMessage("Creating ride request...");

  try {
    await window.wimrakApi.request("/rides", {
      method: "POST",
      body: JSON.stringify({
        pickup,
        destination,
        vehicle_type: document.getElementById("vehicle").value,
        passengers: Number(document.getElementById("passengers").value),
        proposed_fare: Number(document.getElementById("fare").value)
      })
    });

    showMessage("Ride request created.");
    bookingForm.reset();
    await loadDashboard();
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

async function loadOffers(rideId) {
  try {
    const result = await window.wimrakApi.request(`/rides/${rideId}/offers`);
    const container = document.getElementById("offers");

    if (!result.offers.length) {
      container.innerHTML =
        '<h2>Driver Offers</h2><p class="empty">Waiting for driver offers.</p>';
      return;
    }

    container.innerHTML = `
      <h2>Driver Offers</h2>
      ${result.offers.map(offer => `
        <div class="ride-card">
          <h3>${offer.driver_name}</h3>
          <p>${offer.vehicle_type || "Vehicle"} ${offer.make || ""} ${offer.model || ""}</p>
          <p>Colour: ${offer.colour || "Not provided"}</p>
          <p>Plate: ${offer.plate_number || "Not provided"}</p>
          <div class="fare">${formatCurrency(offer.offered_fare)}</div>
          <button class="small-btn" onclick="acceptOffer(${rideId}, ${offer.id})">
            Accept Offer
          </button>
        </div>
      `).join("")}
    `;
  } catch (error) {
    showMessage(error.message, true);
  }
}

window.acceptOffer = async (rideId, offerId) => {
  try {
    await window.wimrakApi.request(
      `/rides/${rideId}/offers/${offerId}/accept`,
      { method: "POST" }
    );
    showMessage("Driver offer accepted.");
    await loadDashboard();
  } catch (error) {
    showMessage(error.message, true);
  }
};

window.cancelRide = async rideId => {
  if (!window.confirm("Cancel this ride request?")) return;

  try {
    await window.wimrakApi.request(`/rides/${rideId}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason: "Cancelled by passenger" })
    });
    showMessage("Ride cancelled.");
    await loadDashboard();
  } catch (error) {
    showMessage(error.message, true);
  }
};

window.logout = () => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.location.href = "login.html";
};

function initializeMap() {
  if (map) return;

  map = L.map("trackingMap").setView([7.3775, 3.9470], 12);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors"
  }).addTo(map);
}

async function geocodeAddress(address) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(address)}`;
  const response = await fetch(url, {
    headers: { "Accept-Language": "en" }
  });
  const results = await response.json();

  if (!results.length) return null;

  return [Number(results[0].lat), Number(results[0].lon)];
}

async function connectTracking(ride) {
  initializeMap();

  if (!ride.assigned_driver_id) {
    map.setView([7.3775, 3.9470], 12);
    return;
  }

  const apiUrl = window.WIMRAK_API_URL || window.location.origin;

  if (!socket) {
    socket = window.io(apiUrl, { auth: { token } });
  }

  socket.emit("join-ride", ride.id);
  socket.off("driver-location");
  socket.on("driver-location", location => {
    if (location.rideId !== ride.id) return;

    if (!driverMarker) {
      driverMarker = L.marker([location.latitude, location.longitude])
        .addTo(map)
        .bindPopup("Assigned driver");
    } else {
      driverMarker.setLatLng([location.latitude, location.longitude]);
    }

    map.setView([location.latitude, location.longitude], 15);
  });

  const pickup = ride.pickup_latitude
    ? [Number(ride.pickup_latitude), Number(ride.pickup_longitude)]
    : await geocodeAddress(ride.pickup_address);
  const destination = ride.destination_latitude
    ? [Number(ride.destination_latitude), Number(ride.destination_longitude)]
    : await geocodeAddress(ride.destination_address);

  if (pickup) L.marker(pickup).addTo(map).bindPopup("Pickup");
  if (destination) L.marker(destination).addTo(map).bindPopup("Destination");

  if (pickup && destination) {
    const bounds = L.latLngBounds([pickup, destination]);
    map.fitBounds(bounds, { padding: [30, 30] });
  }
}

loadDashboard();
