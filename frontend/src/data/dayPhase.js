export function sunNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour").value);
  const minute = Number(parts.find((part) => part.type === "minute").value);
  const minutes = hour * 60 + minute;
  const start = 6 * 60;
  const end = 18 * 60 + 30;
  const progress = Math.min(1, Math.max(0, (minutes - start) / (end - start)));
  const phase = minutes < start || minutes > end ? "night" : progress < 0.18 ? "dawn" : progress > 0.82 ? "dusk" : "day";
  const along = minutes < start ? 0 : minutes > end ? 1 : progress;
  const x = 8 + along * 84;
  const y = 78 - Math.sin(along * Math.PI) * 58;
  const path = Array.from({ length: 33 }, (_, index) => {
    const step = index / 32;
    const px = 8 + step * 84;
    const py = 78 - Math.sin(step * Math.PI) * 58;
    return `${index === 0 ? "M" : "L"} ${px.toFixed(2)} ${py.toFixed(2)}`;
  }).join(" ");
  return { phase, x, y, path, parked: minutes < start || minutes > end };
}
