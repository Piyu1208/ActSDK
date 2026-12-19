import axios from 'axios';
import { tavily } from "@tavily/core";
// --------------------------------------- Weather Tool ------------------------------------------------------
const WEATHER_CODES = {
    0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
    45: 'Fog', 48: 'Rime fog',
    51: 'Light drizzle', 53: 'Moderate drizzle', 55: 'Dense drizzle',
    56: 'Light freezing drizzle', 57: 'Dense freezing drizzle',
    61: 'Slight rain', 63: 'Moderate rain', 65: 'Heavy rain',
    66: 'Light freezing rain', 67: 'Heavy freezing rain',
    71: 'Slight snow', 73: 'Moderate snow', 75: 'Heavy snow', 77: 'Snow grains',
    80: 'Slight rain showers', 81: 'Moderate rain showers', 82: 'Violent rain showers',
    85: 'Slight snow showers', 86: 'Heavy snow showers',
    95: 'Thunderstorm', 96: 'Thunderstorm with slight hail', 99: 'Thunderstorm with heavy hail',
};
const http = axios.create({ timeout: 8000 });
export const weatherTool = {
    name: 'fetchWeather',
    description: 'fetches realtime weather data',
    doc: 'fetchWeather(cityName: string): Real time response',
    async executor(input) {
        const city = input.trim();
        if (!city)
            return 'Error: no city name provided.';
        try {
            const { data: geo } = await http.get('https://geocoding-api.open-meteo.com/v1/search', { params: { name: city, count: 1, language: 'en', format: 'json' } });
            const place = geo.results?.[0];
            if (!place)
                return `Error: could not find a city named "${city}".`;
            const { data: wx } = await http.get('https://api.open-meteo.com/v1/forecast', {
                params: {
                    latitude: place.latitude,
                    longitude: place.longitude,
                    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
                    timezone: 'auto',
                },
            });
            const { current: c, current_units: u } = wx;
            const condition = WEATHER_CODES[c.weather_code] ?? 'Unknown conditions';
            const location = [place.name, place.admin1, place.country].filter(Boolean).join(', ');
            return `Weather in ${location}: ${condition}, ${c.temperature_2m}${u.temperature_2m} ` +
                `(feels like ${c.apparent_temperature}${u.apparent_temperature}), ` +
                `humidity ${c.relative_humidity_2m}${u.relative_humidity_2m}, ` +
                `wind ${c.wind_speed_10m} ${u.wind_speed_10m}.`;
        }
        catch (err) {
            const reason = axios.isAxiosError(err)
                ? err.response ? `HTTP ${err.response.status}` : err.message
                : err instanceof Error ? err.message : String(err);
            return `Error: failed to fetch weather for "${city}": ${reason}`;
        }
    },
};
export function createWebSearchTool(options = {}) {
    return {
        name: 'webSearch',
        description: 'Searches the web and fetches results.',
        doc: 'webSearch(input: string): Response',
        async executor(query) {
            // Read the key at call time so the consumer's env is already loaded
            const apiKey = options.apiKey ?? process.env.TAVILY_API_KEY;
            if (!apiKey)
                throw new Error('actionsdk: TAVILY_API_KEY is not set.');
            const tvly = tavily({ apiKey });
            const response = await tvly.search(query);
            return JSON.stringify(response);
        }
    };
}
/** Ready-made instance that reads TAVILY_API_KEY. Use createWebSearchTool({ apiKey }) to pass a key directly. */
export const webSearchTool = createWebSearchTool();
