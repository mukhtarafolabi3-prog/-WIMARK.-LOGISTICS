const token = window.localStorage.getItem("wimrak_token")
  || window.sessionStorage.getItem("wimrak_token");
const user = JSON.parse(
  window.localStorage.getItem("wimrak_user")
  || window.sessionStorage.getItem("wimrak_user")
  || "null"
);

if (!token || !user || user.role !== "admin") {
  window.location.href = "login.html";
}

let drivers = [];
let passengers = [];
let rides = [];
let payments = [];
let map;
let socket;
const markers = new Map();

function formatCurrency(amount) {
  return `₦${Number(amount || 0).toLocaleString()}`;
}

function showMessage(text, isError = false) {
  const box = document.getElementById("message");
  box.style.display = "block";
  box.style.color = isError ? "#c62828" : "#198754";
  box.textContent = text;
}

async function loadDashboard() {
  try {
    const [stats, driverResult, userResult, rideResult, paymentResult] =
      await Promise.all([
        window.wimrakApi.request("/admin/stats"),
        window.wimrakApi.request("/admin/drivers"),
        window.wimrakApi.request("/admin/users"),
        window.wimrakApi.request("/admin/rides"),
        window.wimrakApi.request("/admin/payments")
      ]);

    drivers = driverResult.drivers;
    passengers = userResult.users.filter(item => item.role === "passenger");
    rides = rideResult.rides;
    payments = paymentResult.payments;

    document.getElementById("passengerCount").textContent =
      stats.stats.passengers;
    document.getElementById("driverCount").textContent =
      stats.stats.drivers;
    document.getElementById("rideCount").textContent =
      stats.stats.rides;
    document.getElementById("revenue").textContent =
      formatCurrency(stats.stats.revenue);

    renderDrivers();
    renderPassengers();
    renderRides();
    renderPayments();
    initializeTracking();
  } catch (error) {
    showMessage(error.message, true);
  }
}

function renderDrivers(search = "") {
  const filtered = drivers.filter(driver =>
    driver.full_name.toLowerCase().includes(search.toLowerCase())
    || driver.phone.includes(search)
  );

  document.getElementById("driverTable").innerHTML =
    filtered.map(driver => `
      <tr>
        <td>${driver.full_name}</td>
        <td>${driver.phone}</td>
        <td>${driver.vehicle_type || "Not submitted"} ${driver.make || ""}</td>
        <td>${driver.plate_number || "Not submitted"}</td>
        <td><span class="status">${driver.verification_status}</span></td>
        <td>
          ${driver.verification_status === "pending"
            ? `
              <button class="action-btn approve-btn"
                onclick="verifyDriver(${driver.user_id}, 'approved')">Approve</button>
              <button class="action-btn reject-btn"
                onclick="verifyDriver(${driver.user_id}, 'rejected')">Reject</button>
            `
            : `<button class="action-btn view-btn"
                onclick="verifyDriver(${driver.user_id}, 'pending')">Reset</button>`}
        </td>
      </tr>
    `).join("") || '<tr><td colspan="6">No drivers found.</td></tr>';
}

window.verifyDriver = async (driverId, status) => {
  const notes = status === "rejected"
    ? window.prompt("Reason for rejection:")
    : null;

  try {
    await window.wimrakApi.request(`/admin/drivers/${driverId}/verify`, {
      method: "PATCH",
      body: JSON.stringify({ status, notes })
    });
    showMessage(`Driver ${status}.`);
    await loadDashboard();
  } catch (error) {
    showMessage(error.message, true);
  }
};

function renderPassengers(search = "") {
  const filtered = passengers.filter(passenger =>
    passenger.full_name.toLowerCase().includes(search.toLowerCase())
    || passenger.phone.includes(search)
    || passenger.email.toLowerCase().includes(search.toLowerCase())
  );

  document.getElementById("passengerTable").innerHTML =
    filtered.map(passenger => `
      <tr>
        <td>${passenger.full_name}</td>
        <td>${passenger.phone}</td>
        <td>${passenger.email}</td>
        <td><span class="status">${passenger.status}</span></td>
        <td>
          <button class="action-btn reject-btn"
            onclick="toggleUserStatus(${passenger.id}, '${passenger.status}')">
            ${passenger.status === "active" ? "Suspend" : "Activate"}
          </button>
        </td>
      </tr>
    `).join("") || '<tr><td colspan="5">No passengers found.</td></tr>';
}

window.toggleUserStatus = async (userId, currentStatus) => {
  const status = currentStatus === "active" ? "suspended" : "active";

  try {
    await window.wimrakApi.request(`/admin/users/${userId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
    showMessage(`Account ${status}.`);
    await loadDashboard();
  } catch (error) {
    showMessage(error.message, true);
  }
};

function renderRides(filter = "All") {
  const filtered = rides.filter(ride =>
    filter === "All" || ride.status === filter
  );

  document.getElementById("rideTable").innerHTML =
    filtered.map(ride => `
      <tr>
        <td>${ride.passenger_name}</td>
        <td>${ride.pickup_address}</td>
        <td>${ride.destination_address}</td>
        <td>${formatCurrency(ride.proposed_fare)}</td>
        <td><span class="status">${ride.status}</span></td>
      </tr>
    `).join("") || '<tr><td colspan="5">No ride requests found.</td></tr>';
}

window.filterRides = (filter, button) => {
  document.querySelectorAll(".tab-btn").forEach(item =>
    item.classList.remove("active")
  );
  button.classList.add("active");
  renderRides(filter);
};

function renderPayments() {
  document.getElementById("paymentTable").innerHTML =
    payments.map(payment => `
      <tr>
        <td>${payment.id}</td>
        <td>${payment.passenger_name}</td>
        <td>${formatCurrency(payment.amount)}</td>
        <td>${payment.method}</td>
        <td><span class="status">${payment.status}</span></td>
      </tr>
    `).join("") || '<tr><td colspan="5">No payments found.</td></tr>';
}

document.getElementById("driverSearch").addEventListener("input", function() {
  renderDrivers(this.value);
});

document.getElementById("passengerSearch").addEventListener("input", function() {
  renderPassengers(this.value);
});

function initializeTracking() {
  if (!map) {
    map = L.map("adminMap").setView([7.3775, 3.9470], 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors"
    }).addTo(map);
  }

  window.wimrakApi.request("/locations/active")
    .then(result => {
      result.locations.forEach(updateMarker);
    })
    .catch(error => showMessage(error.message, true));

  const apiUrl = window.WIMRAK_API_URL || window.location.origin;

  if (!socket) {
    socket = window.io(apiUrl, { auth: { token } });
    socket.emit("join-admin");
    socket.on("driver-location", updateMarker);
  }
}

function updateMarker(location) {
  const driverId = location.driverId || location.driver_id;
  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);

  if (!driverId || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return;
  }

  if (markers.has(driverId)) {
    markers.get(driverId).setLatLng([latitude, longitude]);
  } else {
    markers.set(
      driverId,
      L.marker([latitude, longitude])
        .addTo(map)
        .bindPopup(location.driver_name || `Driver ${driverId}`)
    );
  }

  map.setView([latitude, longitude], 13);
}

window.logout = () => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.location.href = "login.html";
};

loadDashboard();
