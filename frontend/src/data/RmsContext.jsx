import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { useAuth } from "./AuthContext";
import { districtName, emptySummary } from "./rmsData";

const RmsContext = createContext(null);

function todayISO() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

const EMPTY_FLEET = { date: todayISO(), source: "api", live: false, plants: [], trend: [] };

function presentPlant(plant) {
  const current = plant?.consumer?.district_name || "";
  const name = districtName(current);
  if (!plant?.consumer || name === current) return plant;
  return { ...plant, consumer: { ...plant.consumer, district_name: name } };
}

function presentPlants(list) {
  return (list || []).map(presentPlant);
}

export function RmsProvider({ children }) {
  const { user } = useAuth();
  const [plants, setPlants] = useState([]);
  const [plantsReady, setPlantsReady] = useState(false);
  const [live, setLive] = useState(false);
  const [reportDate, setReportDateState] = useState(todayISO);
  const [fleet, setFleet] = useState(EMPTY_FLEET);
  const [fleetReady, setFleetReady] = useState(false);
  const [fleetError, setFleetError] = useState("");
  const [clock, setClock] = useState({ refreshAt: null, intervalMinutes: 30, syncEnabled: true, syncRunning: false, catchingUp: false });
  const [refreshToken, setRefreshToken] = useState(0);
  const requestRef = useRef(0);
  const reportDateRef = useRef(reportDate);
  const clockRef = useRef(clock);
  const refreshing = useRef(false);
  const refreshedAt = useRef(0);
  reportDateRef.current = reportDate;
  clockRef.current = clock;

  const applyClock = useCallback((data) => {
    if (!data || data.refreshAt === undefined && data.syncEnabled === undefined) return;
    setClock({
      refreshAt: data.refreshAt || null,
      intervalMinutes: Number(data.intervalMinutes) || 30,
      syncEnabled: data.syncEnabled !== false,
      syncRunning: Boolean(data.syncRunning),
      catchingUp: Boolean(data.catchingUp),
    });
  }, []);

  const loadFleet = useCallback(async (date, options = {}) => {
    const id = ++requestRef.current;
    if (!options.quiet) {
      setFleetReady(false);
      setFleetError("");
    }
    try {
      const data = await api(`/api/generation?date=${encodeURIComponent(date)}&trend=1`);
      if (requestRef.current !== id) return data;
      setFleet(data);
      setLive(Boolean(data.live));
      setReportDateState(data.date || date);
      applyClock(data);
      if (options.quiet) setRefreshToken((value) => value + 1);
      return data;
    } catch (err) {
      if (requestRef.current === id) {
        if (options.quiet) {
          setClock((current) => ({ ...current, refreshAt: new Date(Date.now() + 30000).toISOString(), syncRunning: false }));
        } else {
          setFleetError(err.message);
        }
      }
      throw err;
    } finally {
      if (requestRef.current === id) setFleetReady(true);
    }
  }, [applyClock]);

  const loadCurve = useCallback((consumerId, date) => api(`/api/plants/${encodeURIComponent(consumerId)}/generation?date=${encodeURIComponent(date)}`), []);

  const setReportDate = useCallback((date) => {
    setReportDateState(date);
    return loadFleet(date);
  }, [loadFleet]);

  useEffect(() => {
    if (!user) {
      requestRef.current += 1;
      setPlants([]);
      setPlantsReady(false);
      setLive(false);
      setFleet(EMPTY_FLEET);
      setFleetError("");
      setClock({ refreshAt: null, intervalMinutes: 30, syncEnabled: true, syncRunning: false, catchingUp: false });
      setReportDateState(todayISO());
      return;
    }
    let active = true;
    setPlantsReady(false);
    api("/api/plants")
      .then(async (data) => {
        if (!active) return;
        setPlants(presentPlants(data.plants));
        const date = todayISO();
        setLive(Boolean(data.live));
        setReportDateState(date);
        await loadFleet(date);
      })
      .catch((err) => {
        if (active) setFleetError(err.message);
      })
      .finally(() => {
        if (active) setPlantsReady(true);
      });
    return () => {
      active = false;
    };
  }, [user, loadFleet]);

  useEffect(() => {
    if (!user) return undefined;
    const onSync = (event) => {
      const sync = event.detail || {};
      const minutes = Math.min(180, Math.max(15, Math.round(Number(sync.intervalMinutes) || 30)));
      const enabled = sync.enabled !== false;
      const waitMs = minutes * 60 * 1000;
      const last = Date.parse(sync.lastRunAt || "") || Date.now();
      let refreshAt = last + waitMs;
      if (enabled && refreshAt <= Date.now()) refreshAt = Date.now() + waitMs;
      setClock({
        refreshAt: enabled ? new Date(refreshAt).toISOString() : null,
        intervalMinutes: minutes,
        syncEnabled: enabled,
        syncRunning: Boolean(sync.running),
        catchingUp: false,
      });
    };
    window.addEventListener("klk-sync-interval", onSync);
    return () => window.removeEventListener("klk-sync-interval", onSync);
  }, [user]);

  useEffect(() => {
    if (!user) return undefined;
    const id = window.setInterval(() => {
      const current = clockRef.current;
      if (!current.syncEnabled || refreshing.current) return;
      const since = Date.now() - refreshedAt.current;
      const due = current.refreshAt && Date.parse(current.refreshAt) <= Date.now();
      if (!due || since < 15000) return;
      refreshing.current = true;
      loadFleet(reportDateRef.current, { quiet: true }).catch(() => {}).finally(() => {
        refreshedAt.current = Date.now();
        refreshing.current = false;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [user, loadFleet]);

  const value = useMemo(() => {
    const readings = new Map((fleet.plants || []).map((row) => [row.consumer_id, row]));

    const summaryFor = (plant) => {
      const reading = readings.get(plant.consumer.consumer_id);
      const summary = reading?.summary && fleet.date === reportDate ? { ...reading.summary } : emptySummary();
      if (reading && fleet.date === reportDate && reading.manual_energy_kwh != null) summary.manual_energy_kwh = reading.manual_energy_kwh;
      return summary;
    };

    const viewPlant = (plant) => {
      const reading = readings.get(plant.consumer.consumer_id);
      if (!reading || fleet.date !== reportDate) return plant;
      return {
        ...plant,
        dtu: reading.dtu,
        inverters: reading.inverters || [],
        deviceMode: reading.deviceMode || plant.deviceMode,
        registration: {
          status: reading.status || plant.registration?.status || "",
          message: reading.message || plant.registration?.message || "",
          error_code: reading.error_code || "",
        },
      };
    };

    const savePlant = async (plant) => {
      const exists = plants.some((item) => item.consumer.consumer_id === plant.consumer.consumer_id);
      const data = exists
        ? await api(`/api/plants/${encodeURIComponent(plant.consumer.consumer_id)}`, { method: "PUT", body: plant })
        : await api("/api/plants", { method: "POST", body: plant });
      if (data.deleted) {
        setPlants((list) => list.filter((item) => item.consumer.consumer_id !== plant.consumer.consumer_id));
        return null;
      }
      const saved = presentPlant(data.plant);
      setPlants((list) => {
        const index = list.findIndex((item) => item.consumer.consumer_id === saved.consumer.consumer_id);
        if (index === -1) return [saved, ...list];
        const next = list.slice();
        next[index] = saved;
        return next;
      });
      loadFleet(reportDateRef.current).catch(() => {});
      return data.plant;
    };

    const removePlant = async (consumerId) => {
      await api(`/api/plants/${encodeURIComponent(consumerId)}`, { method: "DELETE" });
      setPlants((list) => list.filter((item) => item.consumer.consumer_id !== consumerId));
      loadFleet(reportDateRef.current).catch(() => {});
    };

    const importPlants = async (payload) => {
      const data = await api("/api/plants/import", { method: "POST", body: payload });
      const fresh = await api("/api/plants");
      setPlants(presentPlants(fresh.plants));
      setLive(Boolean(fresh.live));
      loadFleet(reportDateRef.current).catch(() => {});
      return data;
    };

    const nextSid = () => {
      const highest = plants.reduce((max, item) => Math.max(max, Number(item.sid) || 0), 100);
      return String(highest + 1);
    };

    return {
      plants,
      plantsReady,
      live,
      reportDate,
      setReportDate,
      fleet,
      fleetReady,
      fleetError,
      summaryFor,
      viewPlant,
      savePlant,
      removePlant,
      importPlants,
      loadCurve,
      nextSid,
      refreshAt: clock.refreshAt,
      intervalMinutes: clock.intervalMinutes,
      syncEnabled: clock.syncEnabled,
      syncRunning: clock.syncRunning,
      catchingUp: clock.catchingUp,
      refreshToken,
    };
  }, [plants, plantsReady, live, reportDate, setReportDate, fleet, fleetReady, fleetError, loadFleet, loadCurve, clock, refreshToken]);

  return <RmsContext.Provider value={value}>{children}</RmsContext.Provider>;
}

export function useRms() {
  const value = useContext(RmsContext);
  if (!value) throw new Error("useRms must be used inside RmsProvider");
  return value;
}
