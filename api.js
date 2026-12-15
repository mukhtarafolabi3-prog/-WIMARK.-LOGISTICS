window.WIMRAK_API_URL =
  window.WIMRAK_API_URL || "https://wimrak-api-production.up.railway.app";

window.wimrakApi = {
  async request(path, options = {}) {
    const baseUrl = (window.WIMRAK_API_URL || "").replace(/\/+$/, "");
    const token = window.localStorage.getItem("wimrak_token")
      || window.sessionStorage.getItem("wimrak_token");
    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {})
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${baseUrl}/api${path}`, {
      ...options,
      headers
    });

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error("The API returned an invalid response.");
    }

    if (!response.ok) {
      throw new Error(data.message || "The request failed.");
    }

    return data;
  }
};
