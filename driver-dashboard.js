const token = window.localStorage.getItem("wimrak_token")
  || window.sessionStorage.getItem("wimrak_token");
const user = JSON.parse(
  window.localStorage.getItem("wimrak_user")
  || window.sessionStorage.getItem("wimrak_user")
  || "null"
);

if (!token || !user || user.role !== "driver") {
  window.location.href = "login.html";
}

let profile = null;
let requests = [];
let rides = [];
let activeTrip = null;
let socket;
let map;
let driverMarker;
let watchId = null;

const onlineToggle = document.getElementById("onlineToggle");
const message = document.getElementById("message");

function formatCurrency(amount) {
  return `₦${Number(amount || 0).toLocaleString()}`;
}

function showMessage(text, isError = false) {
  message.style.display = "block";
  message.style.color = isError ? "#c62828" : "#198754";
  message.textContent = text;
}

function showLocationMessage(text, isError = false) {
  const box = document.getElementById("locationStatus");
  box.style.display = "block";
  box.style.color = isError ? "#c62828" : "#198754";
  box.textContent = text;
}

async function loadDashboard() {
  try {
    const [profileResult, ridesResult, earningsResult] =
      await Promise.all([
        window.wimrakApi.request("/drivers/me"),
        window.wimrakApi.request("/rides"),
        window.wimrakApi.request("/drivers/earnings")
      ]);

    profile = profileResult.driver;
    rides = ridesResult.rides;
    activeTrip = rides.find(ride =>
      !["Completed", "Cancelled"].includes(ride.status)
    );

    requests = [];

    if (profile.verification_status === "approved" && profile.is_online) {
      const requestsResult =
        await window.wimrakApi.request("/drivers/requests");
      requests = requestsResult.rides;
    }

    onlineToggle.checked = Boolean(profile.is_online);
    onlineToggle.disabled =
      profile.verification_status !== "approved";
    renderProfile();
    renderRequests();
    renderActiveTrip();
    renderHistory();
    renderEarnings(earningsResult.earnings);
  } catch (error) {
    showMessage(error.message, true);
  }
}

function renderProfile() {
  document.querySelector(".trip-info").innerHTML = `
    <p><strong>Name:</strong> ${profile.full_name}</p>
    <p><strong>Account:</strong> Driver</p>
    <p><strong>Approval Status:</strong>
      <span class="status">${profile.verification_status}</span>
    </p>
    <p><strong>Availability:</strong>
      <span id="availabilityLabel">${profile.is_online ? "Online" : "Offline"}</span>
    </p>
  `;

  document.getElementById("onlineText").textContent =
    profile.is_online ? "You're Online" : "You're Offline";
}

function renderRequests() {
  const container = document.getElementById("requestList");
  document.getElementById("availableRequests").textContent =
    profile?.is_online ? requests.length : 0;

  if (!profile?.is_online) {
    container.innerHTML =
      '<p class="empty">You are offline. Switch online to receive ride requests.</p>';
    return;
  }

  if (!requests.length) {
    container.innerHTML =
      '<p class="empty">No available ride requests at the moment.</p>';
    return;
  }

  container.innerHTML = requests.map(ride => `
    <div class="request-card">
      <h3>${ride.passenger_name}</h3>
      <p><strong>Pickup:</strong> ${ride.pickup_address}</p>
      <p><strong>Destination:</strong> ${ride.destination_address}</p>
      <p><strong>Vehicle:</strong> ${ride.vehicle_type}</p>
      <p><strong>Passengers:</strong> ${ride.passengers}</p>
      <div class="request-fare">${formatCurrency(ride.proposed_fare)}</div>
      <span class="status">Passenger's Fare</span>
      <div class="request-actions">
        <button class="btn accept-btn" onclick="acceptRide(${ride.id})">
          Accept Fare
        </button>
        <button class="btn offer-btn" onclick="toggleOffer(${ride.id})">
          Make Counter Offer
        </button>
      </div>
      <div class="offer-input" id="offer-${ride.id}">
        <input type="number" id="amount-${ride.id}" min="100"
          placeholder="Enter your proposed fare">
        <button class="btn offer-btn" onclick="submitOffer(${ride.id})">
          Send Offer
        </button>
      </div>
    </div>
  `).join("");
}

function renderActiveTrip() {
  const container = document.getElementById("activeTripContent");

  if (!activeTrip) {
    container.innerHTML =
      '<p class="empty">You currently have no active trip.</p>';
    stopLocationSharing();
    return;
  }

  const nextStatus = {
    Accepted: "Driver Coming",
    "Driver Coming": "Arrived",
    Arrived: "Ongoing",
    Ongoing: "Completed"
  }[activeTrip.status];

  const buttonText = {
    "Driver Coming": "Start Heading to Pickup",
    Arrived: "Mark Arrived",
    Ongoing: "Start Trip",
    Completed: "Complete Trip"
  }[nextStatus];

  container.innerHTML = `
    <div class="trip-info">
      <p><strong>Passenger:</strong> ${activeTrip.passenger_name}</p>
      <p><strong>Pickup:</strong> ${activeTrip.pickup_address}</p>
      <p><strong>Destination:</strong> ${activeTrip.destination_address}</p>
      <p><strong>Fare:</strong> ${formatCurrency(activeTrip.proposed_fare)}</p>
      <span class="status">${activeTrip.status}</span>
      ${nextStatus
        ? `<button class="btn accept-btn" onclick="updateRideStatus('${nextStatus}')">
             ${buttonText}
           </button>`
        : ""}
    </div>
  `;

  initializeMap(activeTrip);
  startLocationSharing(activeTrip);
}

function renderHistory() {
  const history = rides.filter(ride => ride.status === "Completed");
  const container = document.getElementById("tripHistory");
  document.getElementById("totalTrips").textContent = rides.length;
  document.getElementById("completedTrips").textContent = history.length;

  if (!history.length) {
    container.innerHTML =
      '<p class="empty">Your completed trips will appear here.</p>';
    return;
  }

  container.innerHTML = history.map(ride => `
    <div class="request-card">
      <h3>${ride.pickup_address} → ${ride.destination_address}</h3>
      <p>Passenger: ${ride.passenger_name}</p>
      <p class="request-fare">${formatCurrency(ride.proposed_fare)}</p>
      <span class="status">Completed</span>
    </div>
  `).join("");
}

function renderEarnings(earnings) {
  document.getElementById("totalEarnings").textContent =
    formatCurrency(earnings.gross_earnings);
}

onlineToggle.addEventListener("change", async () => {
  const isOnline = onlineToggle.checked;

  try {
    await window.wimrakApi.request("/drivers/availability", {
      method: "PATCH",
      body: JSON.stringify({ is_online: isOnline })
    });
    profile.is_online = isOnline;
    renderProfile();
    await loadDashboard();
  } catch (error) {
    onlineToggle.checked = !isOnline;
    showMessage(error.message, true);
  }
});

window.acceptRide = async rideId => {
  try {
    await window.wimrakApi.request(`/rides/${rideId}/accept`, {
      method: "POST"
    });
    showMessage("Ride accepted.");
    await loadDashboard();
  } catch (error) {
    showMessage(error.message, true);
  }
};

window.toggleOffer = rideId => {
  const box = document.getElementById(`offer-${rideId}`);
  box.style.display = box.style.display === "block" ? "none" : "block";
};

window.submitOffer = async rideId => {
  const amount = Number(document.getElementById(`amount-${rideId}`).value);

  if (!Number.isFinite(amount) || amount < 100) {
    showMessage("Enter a valid counteroffer.", true);
    return;
  }

  try {
    await window.wimrakApi.request(`/rides/${rideId}/offers`, {
      method: "POST",
      body: JSON.stringify({ offered_fare: amount })
    });
    showMessage("Counteroffer submitted.");
    await loadDashboard();
  } catch (error) {
    showMessage(error.message, true);
  }
};

window.updateRideStatus = async status => {
  if (!activeTrip) return;

  try {
    await window.wimrakApi.request(`/rides/${activeTrip.id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
    showMessage(`Ride status updated to ${status}.`);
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

function initializeMap(ride) {
  if (!map) {
    map = L.map("driverMap").setView([7.3775, 3.9470], 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors"
    }).addTo(map);
  }

  geocodeAddress(ride.pickup_address).then(pickup => {
    if (pickup) L.marker(pickup).addTo(map).bindPopup("Pickup");
  });

  geocodeAddress(ride.destination_address).then(destination => {
    if (destination) L.marker(destination).addTo(map).bindPopup("Destination");
  });
}

async function geocodeAddress(address) {
  const response = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(address)}`
  );
  const results = await response.json();

  if (!results.length) return null;
  return [Number(results[0].lat), Number(results[0].lon)];
}

function startLocationSharing(ride) {
  if (watchId !== null || !navigator.geolocation) return;

  const apiUrl = window.WIMRAK_API_URL || window.location.origin;

  if (!socket) {
    socket = window.io(apiUrl, { auth: { token } });
  }

  socket.emit("join-ride", ride.id);

  watchId = navigator.geolocation.watchPosition(
    async position => {
      const payload = {
        rideId: ride.id,
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy
      };

      socket.emit("driver-location", payload);

      try {
        await window.wimrakApi.request("/locations", {
          method: "POST",
          body: JSON.stringify({
            ride_id: ride.id,
            latitude: payload.latitude,
            longitude: payload.longitude,
            accuracy: payload.accuracy
          })
        });
      } catch {
        // Socket location remains available if the REST fallback fails.
      }

      if (!driverMarker) {
        driverMarker = L.marker([payload.latitude, payload.longitude])
          .addTo(map)
          .bindPopup("Your location");
      } else {
        driverMarker.setLatLng([payload.latitude, payload.longitude]);
      }

      map.setView([payload.latitude, payload.longitude], 15);
      showLocationMessage("Live location sharing is active.");
    },
    error => {
      showLocationMessage(
        error.code === 1
          ? "Location permission is required for live tracking."
          : "Unable to read your location.",
        true
      );
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
  );
}

function stopLocationSharing() {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }

  document.getElementById("locationStatus").style.display = "none";
}

loadDashboard();
