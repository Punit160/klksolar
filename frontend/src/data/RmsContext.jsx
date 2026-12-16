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
  const requestRef = useRef(0);
  const reportDateRef = useRef(reportDate);
  reportDateRef.current = reportDate;

  const loadFleet = useCallback(async (date) => {
    const id = ++requestRef.current;
    setFleetReady(false);
    setFleetError("");
    try {
      const data = await api(`/api/generation?date=${encodeURIComponent(date)}&trend=1`);
      if (requestRef.current !== id) return data;
      setFleet(data);
      setLive(Boolean(data.live));
      setReportDateState(data.date || date);
      return data;
    } catch (err) {
      if (requestRef.current === id) setFleetError(err.message);
      throw err;
    } finally {
      if (requestRef.current === id) setFleetReady(true);
    }
  }, []);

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
    };
  }, [plants, plantsReady, live, reportDate, setReportDate, fleet, fleetReady, fleetError, loadFleet, loadCurve]);

  return <RmsContext.Provider value={value}>{children}</RmsContext.Provider>;
}

export function useRms() {
  const value = useContext(RmsContext);
  if (!value) throw new Error("useRms must be used inside RmsProvider");
  return value;
}
