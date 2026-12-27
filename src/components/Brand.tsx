import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useCatalog } from "./Catalog";
import { timeFormat } from "@/lib/directory";

export function Wordmark({ home }: { home: () => void }) {
  return (
    <button className="wordmark" onClick={home} aria-label="Asheville Live home">
      <svg width="50" height="36" viewBox="0 0 54 36" aria-hidden="true" fill="none">
        <path
          d="M2 28 19.8 6 29 17.2 35.4 9.2 51.5 28H43L35.4 19 28.4 27.6 19.8 17 10.8 28Z"
          fill="currentColor"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="1.5"
        />
        <circle cx="44" cy="5" r="3.2" fill="currentColor" />
      </svg>
      <span>
        Asheville<span className="accent"> Live</span>
      </span>
    </button>
  );
}

interface Report {
  temp: number;
  summary: string;
  at: string;
  night: boolean;
}
function WeatherIcon({ summary, night }: Report) {
  const s = summary.toLowerCase();
  const Icon = /thunder/.test(s)
    ? CloudLightning
    : /snow|flurr|ice/.test(s)
      ? CloudSnow
      : /rain|drizzle|shower/.test(s)
        ? CloudRain
        : /fog|haze|mist/.test(s)
          ? CloudFog
          : /overcast|mostly cloudy/.test(s)
            ? Cloud
            : /fair|clear|sunny/.test(s)
              ? night
                ? Moon
                : Sun
              : night
                ? CloudMoon
                : CloudSun;
  return <Icon aria-hidden="true" size={20} className={night ? "moon" : "sun"} />;
}
const clockFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
export function LocalInfo() {
  const { weather, demo } = useCatalog();
  const [now, setNow] = useState<number | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const tick = () => setNow(Date.now());
    const fetchWeather = () =>
      fetch("/api/weather", { signal: controller.signal })
        .then((r) => r.json())
        .then(setReport)
        .catch(() => {});
    tick();
    if (weather) void fetchWeather();
    const timer = setInterval(tick, 1000);
    const reload = weather ? setInterval(fetchWeather, 600000) : undefined;
    return () => {
      clearInterval(timer);
      clearInterval(reload);
      controller.abort();
    };
  }, [weather]);
  const tz = now ? timeFormat.formatToParts(now).find((p) => p.type === "timeZoneName")?.value : "ET";
  return (
    <div className="local-info">
      {demo && (
        <span className="sample-chip" title="Illustrated demo">
          <span>Illustrated </span>demo
        </span>
      )}
      {report && now && now - Date.parse(report.at) < 10800000 && (
        <a
          className="weather"
          href="https://www.weather.gov/wrh/timeseries?site=KAVL"
          target="_blank"
          rel="noreferrer"
          title={
            "Asheville Regional Airport · " +
            report.summary +
            " · " +
            timeFormat.format(new Date(report.at))
          }
        >
          <WeatherIcon {...report} />
          <span>{report.temp}°F</span>
          <span className="conditions">{report.summary}</span>
        </a>
      )}
      <div className="local-time" aria-label="Asheville local time">
        <span className="signal-dot" />
        <time>{now ? clockFormat.format(now) : "--:--:--"}</time> <span className="zone">{tz}</span>
      </div>
    </div>
  );
}
