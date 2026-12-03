import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Filler,
  Tooltip,
} from "chart.js";
import { Bar, Line, Doughnut } from "react-chartjs-2";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Filler, Tooltip);
ChartJS.defaults.font.family = "Manrope, sans-serif";
ChartJS.defaults.color = "#5c7090";

const tooltip = {
  backgroundColor: "#14182c",
  titleColor: "#ffffff",
  bodyColor: "rgba(255,255,255,0.82)",
  titleFont: { family: "Manrope, sans-serif", size: 12, weight: "600" },
  bodyFont: { family: "Manrope, sans-serif", size: 12 },
  padding: 12,
  cornerRadius: 10,
  displayColors: true,
  boxPadding: 6,
  borderWidth: 0,
};

function axisScale(unit) {
  return {
    border: { display: false },
    grid: { color: "rgba(37, 99, 235, 0.08)", drawTicks: false },
    ticks: {
      padding: 8,
      maxTicksLimit: 5,
      callback: (value) => `${Number(value).toLocaleString("en-IN")}${unit ? ` ${unit}` : ""}`,
    },
  };
}

const categoryScale = {
  border: { display: false },
  grid: { display: false },
  ticks: { padding: 8, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 },
};

const barValues = {
  id: "rmsBarValues",
  afterDatasetsDraw(chart) {
    const flag = chart.options.plugins?.rmsBarValues;
    if (!flag || typeof flag !== "object") return;
    const { ctx } = chart;
    const dataset = chart.data.datasets[0];
    const meta = chart.getDatasetMeta(0);
    const horizontal = chart.options.indexAxis === "y";
    ctx.save();
    ctx.fillStyle = "#10243f";
    ctx.font = "600 11px Manrope, sans-serif";
    meta.data.forEach((element, index) => {
      const raw = Number(dataset.data[index]);
      if (!Number.isFinite(raw)) return;
      const digits = Number.isInteger(raw) ? 0 : Math.abs(raw) >= 10 ? 1 : Math.abs(raw) >= 1 ? 2 : 3;
      const text = `${raw.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}${flag.unit ? ` ${flag.unit}` : ""}`;
      const point = element.getProps(["x", "y"], true);
      if (horizontal) {
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(text, point.x + 8, point.y);
      } else {
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(text, point.x, point.y - 6);
      }
    });
    ctx.restore();
  },
};

ChartJS.register(barValues);

function fade(chart, top, bottom) {
  const { ctx, chartArea } = chart;
  if (!chartArea) return top;
  const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  return gradient;
}

export function RankBars({ labels, values, series, unit = "", color = "#2563eb" }) {
  return (
    <Bar
      data={{
        labels,
        datasets: [
          {
            label: series,
            data: values,
            borderRadius: 6,
            borderSkipped: false,
            maxBarThickness: 18,
            backgroundColor: color,
          },
        ],
      }}
      options={{
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        clip: false,
        layout: { padding: { right: 78, top: 4, bottom: 4 } },
        plugins: { legend: { display: false }, tooltip, rmsBarValues: { unit } },
        scales: {
          x: axisScale(unit),
          y: {
            border: { display: false },
            grid: { display: false },
            ticks: { padding: 6, color: "#10243f", font: { size: 12, weight: "600" } },
          },
        },
      }}
    />
  );
}

export function EnergyBars({ labels, values, full = false, todayIndex = -1, average = false }) {
  const dayScale = {
    offset: true,
    border: { display: false },
    grid: { display: false },
    ticks: {
      padding: 6,
      autoSkip: false,
      maxRotation: 0,
      minRotation: 0,
      align: "inner",
      font: { size: 11 },
    },
  };
  return (
    <Bar
      data={{
        labels,
        datasets: [
          {
            label: "Energy (kWh)",
            data: values,
            borderRadius: full ? 4 : 8,
            borderSkipped: false,
            maxBarThickness: full ? 18 : 36,
            backgroundColor: (context) => (
              context.dataIndex === todayIndex ? "#1e3a8a" : fade(context.chart, "#93c5fd", "#1d4ed8")
            ),
          },
          ...(average ? [{
            type: "line",
            label: "Average",
            data: values.map(() => values.reduce((sum, value) => sum + Number(value || 0), 0) / Math.max(values.length, 1)),
            borderColor: "#94A3B8",
            borderDash: [5, 4],
            borderWidth: 1.5,
            pointRadius: 0,
            fill: false,
          }] : []),
        ],
      }}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        animation: full ? false : undefined,
        clip: !full,
        layout: full ? { padding: { left: 4, right: 8, top: 8, bottom: 4 } } : { padding: { top: 22, right: 8 } },
        plugins: { legend: { display: false }, tooltip, rmsBarValues: full || values.length > 12 ? false : { unit: "kWh" } },
        scales: { x: full ? dayScale : categoryScale, y: axisScale("kWh") },
      }}
    />
  );
}

const dayScale = {
  border: { display: false },
  grid: { display: false },
  ticks: {
    padding: 8,
    autoSkip: false,
    maxRotation: 0,
    minRotation: 0,
    font: { size: 11 },
  },
};

export function TrendArea({ labels, values, series, color, day = false, unit = "", dark = false, sparse = false }) {
  const hourTick = sparse ? {
    autoSkip: false,
    maxRotation: 0,
    callback(value) {
      const label = this.getLabelForValue(value);
      return typeof label === "string" && label.endsWith(":00") ? label : "";
    },
  } : {};
  return (
    <Line
      data={{
        labels,
        datasets: [
          {
            label: series,
            data: values,
            borderColor: color,
            borderWidth: 2,
            tension: sparse ? 0.35 : 0.42,
            fill: true,
            pointRadius: 0,
            pointHoverRadius: 4,
            pointHoverBackgroundColor: "#fff",
            pointHoverBorderColor: color,
            pointHoverBorderWidth: 2,
            backgroundColor: (context) => fade(context.chart, `${color}22`, `${color}00`),
            spanGaps: false,
          },
        ],
      }}
      options={{
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        layout: day ? { padding: { left: 16, right: 18, top: 8, bottom: 0 } } : { padding: { top: 8, right: 8, left: 0, bottom: 0 } },
        plugins: { legend: { display: false }, tooltip, rmsBarValues: false },
        scales: {
          x: {
            ...(day ? dayScale : categoryScale),
            ticks: {
              ...(day ? dayScale : categoryScale).ticks,
              ...hourTick,
              color: dark ? "rgba(255,255,255,0.72)" : "#94a3b8",
            },
          },
          y: {
            ...axisScale(sparse ? "" : unit),
            grid: { color: dark ? "rgba(255,255,255,0.1)" : "rgba(148, 163, 184, 0.28)", drawTicks: false },
            ticks: {
              ...axisScale(sparse ? "" : unit).ticks,
              maxTicksLimit: sparse ? 4 : 5,
              color: dark ? "rgba(255,255,255,0.72)" : "#94a3b8",
            },
          },
        },
      }}
    />
  );
}

const centerLabel = {
  id: "rmsCenter",
  afterDraw(chart) {
    const label = chart.options.plugins?.rmsCenter;
    const { ctx, chartArea } = chart;
    if (!label || !chartArea) return;
    const x = (chartArea.left + chartArea.right) / 2;
    const y = (chartArea.top + chartArea.bottom) / 2;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#15182b";
    ctx.font = "600 28px Manrope, sans-serif";
    ctx.fillText(String(label.value ?? ""), x, y - 8);
    ctx.fillStyle = "#8b90a8";
    ctx.font = "500 11px Manrope, sans-serif";
    ctx.fillText(label.caption || "", x, y + 16);
    ctx.restore();
  },
};

ChartJS.register(centerLabel);

export function StatusDonut({ segments, center, caption }) {
  return (
    <div className="rms-donut">
      <div style={{ height: 230 }}>
        <Doughnut
          data={{
            labels: segments.map((item) => item.label),
            datasets: [
              {
                data: segments.map((item) => item.value),
                backgroundColor: segments.map((item) => item.color),
                borderWidth: 4,
                borderColor: "#fff",
                hoverOffset: 4,
              },
            ],
          }}
          options={{
            responsive: true,
            maintainAspectRatio: false,
            cutout: "72%",
            plugins: { legend: { display: false }, tooltip, rmsCenter: { value: center, caption } },
          }}
        />
      </div>
      <ul className="rms-legend">
        {segments.map((item) => (
          <li key={item.label}>
            <i style={{ background: item.color }} />
            <span>{item.label}</span>
            <strong>{item.value}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
