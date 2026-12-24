'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useApp } from '@/context/AppContext';
import { RouteWaypoint } from '@/types';
import { INDIA_LOCATIONS, Coord, findCityCoords } from '@/lib/indiaLocations';
import {
  JourneyCorridorData,
  VehicleType,
  buildRouteSegments,
  calculateBearing,
  fetchJourneyCorridorData,
  getGreatCircleDistance,
} from '@/lib/journeyWeatherService';
import RouteCorridorPresets, { PresetRoute } from './RouteCorridorPresets';
import RouteMapOverview from './RouteMapOverview';
import WaypointWeatherTable from './WaypointWeatherTable';

export default function ExplorerJourneyPlanner() {
  const { language, weather, location } = useApp();

  const [origin, setOrigin] = useState<string>('New Delhi');
  const [destination, setDestination] = useState<string>('Lucknow');
  const [waypoints, setWaypoints] = useState<string[]>(['Mathura', 'Agra', 'Kannauj']);
  const [vehicle, setVehicle] = useState<VehicleType>('car');
  const [departureOffset, setDepartureOffset] = useState<number>(0);
  const [isCalculating, setIsCalculating] = useState<boolean>(true);
  const [selectedSegmentIdx, setSelectedSegmentIdx] = useState<number | null>(null);
  const [recalcNonce, setRecalcNonce] = useState<number>(0);
  const [corridorData, setCorridorData] = useState<JourneyCorridorData | null>(null);

  const resolvedCoordsRef = useRef<Record<string, Coord>>({});

  const [originSuggestionsOpen, setOriginSuggestionsOpen] = useState(false);
  const [destSuggestionsOpen, setDestSuggestionsOpen] = useState(false);

  const originInputRef = useRef<HTMLInputElement>(null);
  const destInputRef = useRef<HTMLInputElement>(null);

  const originSuggestions = useMemo(() => {
    if (!origin || origin.trim() === '') return INDIA_LOCATIONS.slice(0, 12);
    const q = origin.toLowerCase().trim();
    return INDIA_LOCATIONS.filter(
      c => c.name.toLowerCase().includes(q) || c.nameHi.includes(q) || c.state.toLowerCase().includes(q)
    ).slice(0, 10);
  }, [origin]);

  const destSuggestions = useMemo(() => {
    if (!destination || destination.trim() === '') return INDIA_LOCATIONS.slice(0, 12);
    const q = destination.toLowerCase().trim();
    return INDIA_LOCATIONS.filter(
      c => c.name.toLowerCase().includes(q) || c.nameHi.includes(q) || c.state.toLowerCase().includes(q)
    ).slice(0, 10);
  }, [destination]);

  const vehicleSpeed = useMemo(() => {
    switch (vehicle) {
      case 'car':
        return 75;
      case 'truck':
        return 48;
      case 'bike':
        return 58;
    }
  }, [vehicle]);

  const activeStops = useMemo(() => {
    const validWaypoints = waypoints.filter(w => w && w.trim().length > 0 && !w.startsWith('Stop '));
    const list = [origin.trim(), ...validWaypoints.map(w => w.trim()), destination.trim()].filter(Boolean);
    return list;
  }, [origin, destination, waypoints]);

  const triggerRecalculate = () => {
    setIsCalculating(true);
    setRecalcNonce(n => n + 1);
  };

  useEffect(() => {
    if (activeStops.length < 2) {
      setCorridorData(null);
      setIsCalculating(false);
      return;
    }

    const controller = new AbortController();
    setIsCalculating(true);

    const timer = setTimeout(() => {
      fetchJourneyCorridorData({
        stops: activeStops,
        customCoords: resolvedCoordsRef.current,
        signal: controller.signal,
      })
        .then(result => {
          if (controller.signal.aborted) return;
          resolvedCoordsRef.current = { ...resolvedCoordsRef.current, ...result.resolvedStops };
          setCorridorData(result);
          setIsCalculating(false);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setIsCalculating(false);
          }
        });
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [activeStops, recalcNonce]);

  const handleSelectPreset = (preset: PresetRoute) => {
    setOrigin(preset.origin);
    setDestination(preset.destination);
    setWaypoints(preset.waypoints);
    triggerRecalculate();
  };

  const handleSwapLocations = () => {
    const temp = origin;
    setOrigin(destination);
    setDestination(temp);
    setWaypoints([...waypoints].reverse());
    triggerRecalculate();
  };

  const handleAddWaypoint = () => {
    if (waypoints.length >= 5) return;
    setWaypoints([...waypoints, `Stop ${waypoints.length + 1}`]);
  };

  const handleRemoveWaypoint = (idx: number) => {
    setWaypoints(waypoints.filter((_, i) => i !== idx));
    triggerRecalculate();
  };

  const handleUpdateWaypoint = (idx: number, val: string) => {
    const updated = [...waypoints];
    updated[idx] = val;
    setWaypoints(updated);
  };

  const fallbackCorridor = useMemo<JourneyCorridorData>(() => {
    const legs = [];
    for (let i = 0; i < activeStops.length - 1; i++) {
      const c1 = findCityCoords(activeStops[i], resolvedCoordsRef.current);
      const c2 = findCityCoords(activeStops[i + 1], resolvedCoordsRef.current);
      const straight = getGreatCircleDistance(c1.lat, c1.lng, c2.lat, c2.lng);
      const distanceKm = straight < 1 ? 0 : Math.max(5, Math.round(straight));
      legs.push({
        fromName: activeStops[i],
        toName: activeStops[i + 1],
        fromCoord: c1,
        toCoord: c2,
        midpointCoord: { lat: (c1.lat + c2.lat) / 2, lng: (c1.lng + c2.lng) / 2 },
        distanceKm,
        baseCarDurationMins: Math.max(5, Math.round((distanceKm / 70) * 60)),
        bearing: Math.round(calculateBearing(c1, c2)),
        isOsrmRoad: false,
      });
    }
    return {
      legs,
      segmentForecasts: legs.map(() => null),
      isOsrmLive: false,
      isWeatherLive: false,
      resolvedStops: {},
    };
  }, [activeStops]);

  const activeCorridor = corridorData ?? fallbackCorridor;

  const { segments: dynamicSegments, totalDistanceKm: totalDistance, totalMinutes } = useMemo(
    () =>
      buildRouteSegments({
        corridor: activeCorridor,
        vehicle,
        fallbackSpeedKmh: vehicleSpeed,
        departureOffsetHours: departureOffset,
        language,
        fallbackCurrentWeather: weather?.current,
      }),
    [activeCorridor, vehicle, vehicleSpeed, departureOffset, language, weather]
  );

  const totalHours = Math.floor(totalMinutes / 60);
  const totalMinutesRemain = totalMinutes % 60;
  const effectiveAvgSpeed =
    totalMinutes > 0 ? Math.max(20, Math.round((totalDistance / totalMinutes) * 60)) : vehicleSpeed;

  const maxWindGust = dynamicSegments.reduce((max, s) => Math.max(max, s.windGustKm), 0);
  const minVisibility = dynamicSegments.reduce((min, s) => Math.min(min, s.visibilityKm), 24);

  return (
    <div className="flex flex-col w-full max-w-7xl mx-auto gap-space-lg">
      <section className="bg-surface-container-lowest p-space-lg rounded-3xl shadow-sm border border-surface-container-high flex flex-col gap-space-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-space-xs">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-space-xs text-primary text-xs font-bold uppercase tracking-wider">
                <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">route</span>
                <span>Agricultural Transit & Highway Corridor Weather</span>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[0.65rem] font-bold ${
                  isCalculating
                    ? 'bg-surface-container text-on-surface-variant'
                    : activeCorridor.isOsrmLive && activeCorridor.isWeatherLive
                      ? 'bg-primary/10 text-primary'
                      : 'bg-amber-100 text-amber-800'
                }`}
              >
                {isCalculating
                  ? 'Syncing OSRM & Open-Meteo...'
                  : activeCorridor.isOsrmLive && activeCorridor.isWeatherLive
                    ? 'OSRM Road Network • Open-Meteo Live'
                    : activeCorridor.isWeatherLive
                      ? 'Open-Meteo Weather • Geodesic Route'
                      : 'Offline Baseline'}
              </span>
            </div>
            <h1 className="font-headline-lg text-xl sm:text-2xl font-extrabold text-on-surface tracking-tight mt-1">
              {language === 'hi' ? 'स्मार्ट यात्रा व कृषि परिवहन मौसम योजना' : 'Smart Transit Corridor Weather Planner'}
            </h1>
            <p className="font-body-md text-xs sm:text-sm text-on-surface-variant max-w-2xl">
              {language === 'hi'
                ? 'राष्ट्रीय राजमार्गों, एक्सप्रेसवे व मंडी मार्गों पर आंधी, बारिश, तेज क्रॉसविंड्स और सड़क फिसलन का लाइव विश्लेषण।'
                : 'Real-time road weather telemetry, convective squalls, crosswinds, and aquaplaning risks along inter-state transport routes.'}
            </p>
          </div>

          <RouteCorridorPresets
            language={language}
            currentOrigin={origin}
            currentDestination={destination}
            onSelectPreset={handleSelectPreset}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-sm items-start bg-surface-container-low p-space-md rounded-2xl border border-outline-variant/30">
          <div className="lg:col-span-4 flex flex-col gap-1.5 relative">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-on-surface flex items-center gap-1">
                <span className="material-symbols-outlined text-primary text-[1.125rem]" aria-hidden="true">trip_origin</span>
                <span>{language === 'hi' ? 'प्रस्थान स्थान (स्थान A)' : 'Origin Location (Point A)'}</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setOrigin(location.district || location.name || 'Lucknow');
                  setWaypoints([]);
                  triggerRecalculate();
                }}
                className="text-[0.7rem] font-bold text-primary hover:underline flex items-center gap-0.5 cursor-pointer"
                title="Use Current Selected District"
              >
                <span className="material-symbols-outlined text-[0.875rem]" aria-hidden="true">my_location</span>
                <span>{language === 'hi' ? 'मेरा स्थान' : 'Current'}</span>
              </button>
            </div>

            <div className="relative">
              <input
                ref={originInputRef}
                type="text"
                value={origin}
                onFocus={() => setOriginSuggestionsOpen(true)}
                onChange={e => {
                  setOrigin(e.target.value);
                  setOriginSuggestionsOpen(true);
                }}
                placeholder="Type Origin (e.g. New Delhi, Lucknow, Ayodhya)..."
                className="w-full bg-surface-container-lowest text-on-surface font-semibold text-xs sm:text-sm px-3 py-2.5 rounded-xl border border-outline-variant/50 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all pr-8"
              />
              {origin && (
                <button
                  type="button"
                  onClick={() => setOrigin('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface text-xs"
                >
                  ✕
                </button>
              )}
            </div>

            {originSuggestionsOpen && originSuggestions.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-surface-container-lowest border border-outline-variant/40 rounded-xl shadow-lg z-30 max-h-48 overflow-y-auto">
                <div className="p-1 flex flex-col gap-0.5">
                  {originSuggestions.map(item => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => {
                        setOrigin(item.name);
                        setWaypoints([]);
                        setOriginSuggestionsOpen(false);
                        triggerRecalculate();
                      }}
                      className="px-3 py-1.5 text-left text-xs font-semibold hover:bg-primary/10 hover:text-primary rounded-lg flex items-center justify-between cursor-pointer"
                    >
                      <span>
                        {item.name} ({language === 'hi' ? item.nameHi : item.state})
                      </span>
                      <span className="text-[0.65rem] text-outline font-normal">Select</span>
                    </button>
                  ))}
                </div>
                <div className="px-3 py-1 border-t border-surface-container-high flex justify-end">
                  <button
                    type="button"
                    onClick={() => setOriginSuggestionsOpen(false)}
                    className="text-[0.7rem] text-outline hover:text-on-surface font-bold"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              <span className="text-[0.65rem] text-on-surface-variant font-medium">Quick A:</span>
              {['New Delhi', 'Lucknow', 'Ayodhya', 'Indore', 'Bhopal', 'Jaipur', 'Agra'].map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setOrigin(c);
                    setWaypoints([]);
                    triggerRecalculate();
                  }}
                  className={`px-1.5 py-0.5 rounded text-[0.65rem] font-bold transition-all cursor-pointer ${
                    origin === c ? 'bg-primary text-on-primary' : 'bg-surface-container-lowest text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-1 flex justify-center py-2 lg:py-6">
            <button
              type="button"
              onClick={handleSwapLocations}
              className="w-10 h-10 rounded-full bg-surface-container-lowest border border-outline-variant/40 hover:bg-primary hover:text-on-primary text-on-surface flex items-center justify-center transition-all shadow-xs active:scale-90 cursor-pointer"
              title="Swap Origin and Destination"
            >
              <span className="material-symbols-outlined text-[1.25rem] lg:rotate-90" aria-hidden="true">swap_calls</span>
            </button>
          </div>

          <div className="lg:col-span-4 flex flex-col gap-1.5 relative">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-on-surface flex items-center gap-1">
                <span className="material-symbols-outlined text-secondary text-[1.125rem]" aria-hidden="true">location_pin</span>
                <span>{language === 'hi' ? 'गंतव्य स्थान (स्थान B)' : 'Destination (Point B)'}</span>
              </label>
              <span className="text-[0.65rem] text-on-surface-variant font-medium">
                {language === 'hi' ? 'अंतिम टर्मिनल' : 'Final Terminal'}
              </span>
            </div>

            <div className="relative">
              <input
                ref={destInputRef}
                type="text"
                value={destination}
                onFocus={() => setDestSuggestionsOpen(true)}
                onChange={e => {
                  setDestination(e.target.value);
                  setDestSuggestionsOpen(true);
                }}
                placeholder="Type Destination (e.g. Lucknow, Ayodhya, Varanasi)..."
                className="w-full bg-surface-container-lowest text-on-surface font-semibold text-xs sm:text-sm px-3 py-2.5 rounded-xl border border-outline-variant/50 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all pr-8"
              />
              {destination && (
                <button
                  type="button"
                  onClick={() => setDestination('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface text-xs"
                >
                  ✕
                </button>
              )}
            </div>

            {destSuggestionsOpen && destSuggestions.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-surface-container-lowest border border-outline-variant/40 rounded-xl shadow-lg z-30 max-h-48 overflow-y-auto">
                <div className="p-1 flex flex-col gap-0.5">
                  {destSuggestions.map(item => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => {
                        setDestination(item.name);
                        setWaypoints([]);
                        setDestSuggestionsOpen(false);
                        triggerRecalculate();
                      }}
                      className="px-3 py-1.5 text-left text-xs font-semibold hover:bg-secondary/10 hover:text-secondary rounded-lg flex items-center justify-between cursor-pointer"
                    >
                      <span>
                        {item.name} ({language === 'hi' ? item.nameHi : item.state})
                      </span>
                      <span className="text-[0.65rem] text-outline font-normal">Set B</span>
                    </button>
                  ))}
                </div>
                <div className="px-3 py-1 border-t border-surface-container-high flex justify-end">
                  <button
                    type="button"
                    onClick={() => setDestSuggestionsOpen(false)}
                    className="text-[0.7rem] text-outline hover:text-on-surface font-bold"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              <span className="text-[0.65rem] text-secondary font-bold">Quick B:</span>
              {['Lucknow', 'Ayodhya', 'Varanasi', 'Kanpur', 'Bhopal', 'Jaipur', 'Agra'].map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setDestination(c);
                    setWaypoints([]);
                    triggerRecalculate();
                  }}
                  className={`px-1.5 py-0.5 rounded text-[0.65rem] font-bold transition-all cursor-pointer ${
                    destination === c ? 'bg-secondary text-on-secondary' : 'bg-surface-container-lowest text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3 flex flex-col justify-end gap-1.5 pt-2 lg:pt-5">
            <button
              type="button"
              onClick={triggerRecalculate}
              disabled={isCalculating}
              className="w-full py-2.5 px-4 rounded-xl bg-primary text-on-primary font-bold text-xs sm:text-sm flex items-center justify-center gap-2 hover:bg-primary-container hover:text-on-primary transition-all shadow-xs cursor-pointer active:scale-95"
            >
              <span className={`material-symbols-outlined text-[1.125rem] ${isCalculating ? 'animate-spin' : ''}`} aria-hidden="true">
                alt_route
              </span>
              <span>
                {isCalculating
                  ? language === 'hi'
                    ? 'गणना...'
                    : 'Routing...'
                  : language === 'hi'
                  ? 'मार्ग अपडेट करें'
                  : 'Update Route'}
              </span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 bg-surface-container-lowest p-space-sm rounded-2xl border border-surface-container-high">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-tertiary text-[1.125rem]" aria-hidden="true">add_location_alt</span>
              <span className="text-xs font-bold text-on-surface">
                {language === 'hi' ? 'मध्यवर्ती पड़ाव व चेकपॉइंट (Waypoints):' : 'Intermediate Waypoints & Checkpoints:'}
              </span>
              <span className="text-[0.7rem] bg-surface-container-high px-2 py-0.5 rounded-full font-bold text-on-surface-variant">
                {waypoints.length} {language === 'hi' ? 'पड़ाव' : 'Stops'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {waypoints.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setWaypoints([]);
                    triggerRecalculate();
                  }}
                  className="text-xs font-bold flex items-center gap-1 px-2.5 py-1 rounded-xl bg-error/10 text-error hover:bg-error hover:text-on-error transition-all cursor-pointer"
                  title="Clear all intermediate stops"
                >
                  <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">delete_sweep</span>
                  <span>{language === 'hi' ? 'पड़ाव हटाएं' : 'Clear Stops'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleAddWaypoint}
                disabled={waypoints.length >= 5}
                className={`text-xs font-bold flex items-center gap-1 px-3 py-1 rounded-xl transition-all cursor-pointer ${
                  waypoints.length >= 5
                    ? 'text-outline opacity-50 cursor-not-allowed'
                    : 'bg-primary/10 text-primary hover:bg-primary hover:text-on-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[1rem]" aria-hidden="true">add</span>
                <span>{language === 'hi' ? '+ पड़ाव जोड़ें' : '+ Add Stop'}</span>
              </button>
            </div>
          </div>

          {waypoints.length === 0 ? (
            <div className="text-center py-2 text-xs text-on-surface-variant">
              {language === 'hi'
                ? 'कोई मध्यवर्ती पड़ाव नहीं। सीधी यात्रा (स्थान A से स्थान B)।'
                : 'Direct route selected with no intermediate stops. Click "+ Add Stop" to specify highway junctions.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2 pt-1">
              {waypoints.map((wp, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-1.5 bg-surface-container-low px-3 py-1.5 rounded-xl border border-outline-variant/30"
                >
                  <span className="material-symbols-outlined text-tertiary text-[1rem] shrink-0" aria-hidden="true">pin_drop</span>
                  <input
                    type="text"
                    value={wp}
                    onChange={e => handleUpdateWaypoint(idx, e.target.value)}
                    placeholder={`Waypoint ${idx + 1}`}
                    className="w-full bg-transparent text-xs font-semibold text-on-surface focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveWaypoint(idx)}
                    className="text-outline hover:text-secondary p-0.5 text-xs cursor-pointer"
                    title="Remove Waypoint"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-space-sm bg-surface-container-high/30 p-space-sm rounded-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-surface-container-lowest p-2.5 rounded-xl border border-outline-variant/30">
            <div className="flex items-center gap-2 text-xs font-bold text-on-surface">
              <span className="material-symbols-outlined text-primary text-[1.125rem]" aria-hidden="true">directions_car</span>
              <span>{language === 'hi' ? 'वाहन प्रकार:' : 'Transit Vehicle:'}</span>
            </div>
            <div className="flex items-center gap-1">
              {[
                { id: 'car', labelEn: 'Car / SUV', labelHi: 'कार / जीप', icon: 'directions_car' },
                { id: 'truck', labelEn: 'Truck / Cargo', labelHi: 'ट्रक / मालवाहक', icon: 'local_shipping' },
                { id: 'bike', labelEn: 'Motorbike', labelHi: 'दोपहिया', icon: 'two_wheeler' },
              ].map(v => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setVehicle(v.id as VehicleType)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer ${
                    vehicle === v.id
                      ? 'bg-primary text-on-primary shadow-xs'
                      : 'bg-surface-container hover:bg-surface-container-high text-on-surface-variant'
                  }`}
                >
                  <span className="material-symbols-outlined text-[0.875rem]" aria-hidden="true">{v.icon}</span>
                  <span>{language === 'hi' ? v.labelHi : v.labelEn}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-surface-container-lowest p-2.5 rounded-xl border border-outline-variant/30">
            <div className="flex items-center gap-2 text-xs font-bold text-on-surface">
              <span className="material-symbols-outlined text-primary text-[1.125rem]" aria-hidden="true">schedule</span>
              <span>{language === 'hi' ? 'प्रस्थान समय:' : 'Departure Simulation:'}</span>
            </div>
            <div className="flex items-center gap-1">
              {[
                { offset: -0.5, label: '-30m' },
                { offset: 0, label: 'Now' },
                { offset: 1, label: '+1h' },
                { offset: 2, label: '+2h' },
                { offset: 4, label: '+4h' },
              ].map(opt => (
                <button
                  key={opt.offset}
                  type="button"
                  onClick={() => setDepartureOffset(opt.offset)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    departureOffset === opt.offset
                      ? 'bg-primary text-on-primary shadow-xs'
                      : 'bg-surface-container hover:bg-surface-container-high text-on-surface-variant'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <RouteMapOverview
        language={language}
        origin={origin}
        destination={destination}
        totalDistance={totalDistance}
        totalHours={totalHours}
        totalMinutesRemain={totalMinutesRemain}
        vehicleSpeed={effectiveAvgSpeed}
        maxWindGust={maxWindGust}
        minVisibility={minVisibility}
        dynamicSegments={dynamicSegments}
        selectedSegmentIdx={selectedSegmentIdx}
        onSelectSegment={setSelectedSegmentIdx}
      />

      <WaypointWeatherTable
        language={language}
        dynamicSegments={dynamicSegments}
        selectedSegmentIdx={selectedSegmentIdx}
        onSelectSegment={setSelectedSegmentIdx}
      />
    </div>
  );
}
