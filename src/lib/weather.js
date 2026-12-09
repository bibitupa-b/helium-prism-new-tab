// Privacy-first optional Weather widget via Open-Meteo (zero API keys, zero geolocation).
// Performs zero network requests when disabled or when no city is configured.

const WEATHER_CACHE_KEY = "helium-prism-weather-cache";
const CACHE_TTL_MS = 30 * 60 * 1000;
const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";

const WMO_LABELS = {
  0: "Clear",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Fog",
  51: "Drizzle",
  53: "Drizzle",
  55: "Drizzle",
  56: "Freezing drizzle",
  57: "Freezing drizzle",
  61: "Rain",
  63: "Rain",
  65: "Heavy rain",
  66: "Freezing rain",
  67: "Freezing rain",
  71: "Snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Showers",
  81: "Showers",
  82: "Heavy showers",
  85: "Snow showers",
  86: "Heavy snow showers",
  95: "Storm",
  96: "Storm",
  99: "Storm",
};

export function describeWeather(code) {
  return Object.hasOwn(WMO_LABELS, code) ? WMO_LABELS[code] : "Clear";
}

function readCache() {
  try {
    const parsed = JSON.parse(localStorage.getItem(WEATHER_CACHE_KEY));

    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function writeCache(entry) {
  try {
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(entry));
  } catch {
    /* Ignore storage errors. */
  }
}

async function fetchWeatherForCity(city, unit) {
  const geoRes = await fetch(
    `${GEOCODE_URL}?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
  );

  if (!geoRes.ok) {
    return null;
  }

  const geoData = await geoRes.json();
  const place = geoData?.results?.[0];

  if (!place || !Number.isFinite(place.latitude) || !Number.isFinite(place.longitude)) {
    return null;
  }

  const tempUnit = unit === "F" ? "fahrenheit" : "celsius";
  const forecastRes = await fetch(
    `${FORECAST_URL}?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code&temperature_unit=${tempUnit}`,
  );

  if (!forecastRes.ok) {
    return null;
  }

  const forecastData = await forecastRes.json();
  const current = forecastData?.current;
  if (!current || !Number.isFinite(current.temperature_2m)) {
    return null;
  }

  return {
    city: city.trim().toLowerCase(),
    displayName: place.name || city.trim(),
    unit,
    temp: Math.round(current.temperature_2m),
    label: describeWeather(current.weather_code),
    fetchedAt: Date.now(),
  };
}

export function createWeather({ element, getPreferences }) {
  let requestId = 0;

  function hide() {
    element.hidden = true;
    element.textContent = "";
  }

  function render(entry) {
    const symbol = entry.unit === "F" ? "°F" : "°C";
    element.textContent = `${entry.temp}${symbol} ${entry.label}`;
    element.title = `${entry.displayName}: ${entry.temp}${symbol} ${entry.label}`;
    element.hidden = false;
  }

  async function update() {
    const prefs = getPreferences();
    const city = (prefs.weatherCity || "").trim();
    const unit = prefs.weatherUnit === "F" ? "F" : "C";

    if (!prefs.showWeather || !city) {
      hide();
      return;
    }

    const normalizedCity = city.toLowerCase();
    const cached = readCache();

    if (
      cached &&
      cached.city === normalizedCity &&
      cached.unit === unit &&
      Date.now() - cached.fetchedAt < CACHE_TTL_MS
    ) {
      render(cached);
      return;
    }

    // Show stale cache for same city while refreshing, or stay clean while loading.
    if (cached && cached.city === normalizedCity && cached.unit === unit) {
      render(cached);
    }

    const currentRequest = ++requestId;

    try {
      const fresh = await fetchWeatherForCity(city, unit);

      if (currentRequest !== requestId) {
        return;
      }

      if (fresh) {
        writeCache(fresh);
        render(fresh);
      } else if (!cached || cached.city !== normalizedCity) {
        hide();
      }
    } catch {
      if (currentRequest === requestId && (!cached || cached.city !== normalizedCity)) {
        hide();
      }
    }
  }

  return { update };
}
