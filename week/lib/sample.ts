import { createCalendar, type CalendarInput } from "./calendar";

// Fictional credits and a closed date. These scenes have no fetch targets.
function sample<T extends string>(
  id: T,
  name: string,
  area: string,
  fast = false,
) {
  return {
    id,
    name,
    area,
    provider: "Asheville Live illustrations",
    url: "sample://" + id,
    fast,
    partner: false,
  };
}
export const sampleViews = [
  sample("ridge", "Morning ridge", "High country"),
  sample("city", "City skyline", "Central district"),
  sample("market", "Market Square", "Downtown", true),
  sample("horizon", "Western horizon", "North ridge"),
  sample("winter", "Snow line", "North range"),
  sample("terrace", "Sunset terrace", "West valley", true),
  sample("spruce", "Spruce forest", "South range", true),
  sample("cascade", "Cascade trail", "River valley"),
  { ...sample("lookout", "Hillside lookout", "West ridge"), maxAgeMinutes: 30 },
];

export const sampleInput: CalendarInput = {
  first: Date.UTC(2024, 0, 15, 12),
  roster: sampleViews.map(
    ({ id, name, area, provider, url, fast, partner }) => ({
      id,
      name,
      area,
      provider,
      url,
      fast,
      partner,
    }),
  ),
  demo: true,
};
export const sampleCalendar = createCalendar(sampleInput);
