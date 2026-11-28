/**
 * Purpose: Integrated Smart Emergency Corridor 2.0 operator control panel displayed inside
 * the main Navigate page ONLY when Ambulance is selected.
 * Use cases: Allows an authorized demo operator to confirm a route, activate a simulated
 * emergency journey (defaulting to the Bengaluru Banashankari -> Jayanagar -> Sri Jayadeva
 * Hospital corridor), broadcast live ambulance progress via an interactive slider or
 * auto-simulation, and end the journey cleanly. Selecting Ambulance alone NEVER broadcasts alerts.
 */

import { useEffect, useState } from 'react';
import {
  Bell,
  ExternalLink,
  Lock,
  Pause,
  Play,
  Siren,
  Square,
  StepForward,
} from 'lucide-react';
import type { EmergencyCorridorSnapshot } from '../../../shared/emergencyTypes';
import {
  activateEmergencyJourney,
  advanceEmergencyJourney,
  authorizeDemoOperator,
  endEmergencyJourney,
  fetchEmergencyState,
  setEmergencyProgressKm,
} from '../../services/apiClient';

interface NavigateAmbulanceCorridorPanelProps {
  confirmedRouteLabel?: string;
}

export function NavigateAmbulanceCorridorPanel({
  confirmedRouteLabel,
}: NavigateAmbulanceCorridorPanelProps) {
  const [operatorName, setOperatorName] = useState('Bengaluru 108 Demo Unit');
  const [operatorToken, setOperatorToken] = useState<string | null>(null);
  const [corridorPreset, setCorridorPreset] = useState<'bengaluru_banashankari' | 'default_metro'>(
    'bengaluru_banashankari',
  );
  const [snapshot, setSnapshot] = useState<EmergencyCorridorSnapshot | null>(null);
  const [autoDriving, setAutoDriving] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchEmergencyState()
      .then((s) => {
        if (active) setSnapshot(s);
      })
      .catch(() => {
        // Ignore initial fetch failure
      });
    return () => {
      active = false;
    };
  }, []);

  const activeJourney = snapshot?.activeJourney;
  const isJourneyActive = activeJourney?.status === 'active';

  useEffect(() => {
    if (!autoDriving || !operatorToken || !activeJourney || activeJourney.status !== 'active') {
      return;
    }
    const journeyId = activeJourney.journeyId;
    const timer = setInterval(() => {
      advanceEmergencyJourney(operatorToken, journeyId, 0.45)
        .then((next) => {
          setSnapshot(next);
          if (!next.activeJourney || next.activeJourney.status !== 'active') {
            setAutoDriving(false);
          }
        })
        .catch(() => setAutoDriving(false));
    }, 2000);
    return () => clearInterval(timer);
  }, [autoDriving, operatorToken, activeJourney]);

  async function handleAuthorize(): Promise<void> {
    setIsBusy(true);
    setError(null);
    try {
      const auth = await authorizeDemoOperator(operatorName, 'demonstration');
      setOperatorToken(auth.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo operator authorization failed.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleActivate(): Promise<void> {
    if (!operatorToken) {
      setError('Authorize the demonstration operator session before activating.');
      return;
    }
    setIsBusy(true);
    setError(null);
    try {
      const next = await activateEmergencyJourney(operatorToken, {
        mode: 'demonstration',
        corridorPreset,
        originNodeId: corridorPreset === 'bengaluru_banashankari' ? 'banashankari-ttmc' : 'central-hub',
        destinationNodeId:
          corridorPreset === 'bengaluru_banashankari' ? 'sri-jayadeva-hospital' : 'district-hospital',
      });
      setSnapshot(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to activate emergency journey.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSliderChange(distanceKm: number): Promise<void> {
    if (!operatorToken || !activeJourney) return;
    try {
      const next = await setEmergencyProgressKm(operatorToken, activeJourney.journeyId, distanceKm);
      setSnapshot(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update ambulance progress.');
    }
  }

  async function handleStep(): Promise<void> {
    if (!operatorToken || !activeJourney) return;
    setIsBusy(true);
    try {
      const next = await advanceEmergencyJourney(operatorToken, activeJourney.journeyId, 0.5);
      setSnapshot(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to advance ambulance.');
    } finally {
      setIsBusy(false);
    }
  }

  async function handleEnd(): Promise<void> {
    if (!operatorToken || !activeJourney) return;
    setAutoDriving(false);
    setIsBusy(true);
    try {
      const next = await endEmergencyJourney(operatorToken, activeJourney.journeyId);
      setSnapshot(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to end journey.');
    } finally {
      setIsBusy(false);
    }
  }

  const alertedEvaluations = (snapshot?.targetEvaluations ?? []).filter((t) => t.shouldAlert);

  return (
    <section
      data-testid="navigate-ambulance-corridor-panel"
      className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-3.5 space-y-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-rose-200">
          <Siren className="w-4 h-4 text-rose-400" />
          <span>Smart Emergency Corridor 2.0 (Simulated Demo)</span>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            isJourneyActive
              ? 'bg-rose-500/25 text-rose-200 border border-rose-400/50'
              : 'bg-slate-800 text-slate-400'
          }`}
        >
          {isJourneyActive ? 'BROADCASTING DEMO' : 'IDLE — NO ALERTS SENT'}
        </span>
      </div>

      <p className="text-[11px] text-slate-300 leading-relaxed">
        Selecting Ambulance alone does <strong>not</strong> broadcast emergency alerts. Authorize a
        demo operator session and explicitly activate an emergency journey to notify participating
        drivers ahead on the confirmed route.
      </p>

      {confirmedRouteLabel && (
        <div className="rounded-lg border border-slate-700/70 bg-[#081423] px-2.5 py-1.5 text-[11px] text-slate-300">
          Selected route context: <strong className="text-slate-100">{confirmedRouteLabel}</strong>
        </div>
      )}

      {/* Corridor Preset Selector */}
      {!isJourneyActive && (
        <div className="space-y-1.5">
          <label className="text-[11px] text-slate-400 block">Simulated Corridor Preset</label>
          <select
            value={corridorPreset}
            onChange={(e) =>
              setCorridorPreset(e.target.value as 'bengaluru_banashankari' | 'default_metro')
            }
            className="w-full rounded-lg border border-slate-700 bg-[#081423] px-2.5 py-2 text-xs text-slate-100"
          >
            <option value="bengaluru_banashankari">
              Bengaluru Demo: Banashankari → Jayanagar → Sri Jayadeva Hospital (2.0 km / 300 m)
            </option>
            <option value="default_metro">Metro Demo: Central Hub → District General Hospital</option>
          </select>
        </div>
      )}

      {/* Operator Demo Authorization */}
      <div className="flex gap-2">
        <input
          type="text"
          value={operatorName}
          onChange={(e) => setOperatorName(e.target.value)}
          className="flex-1 rounded-lg border border-slate-700 bg-[#081423] px-2.5 py-1.5 text-xs text-slate-100"
          placeholder="Demo operator callsign"
        />
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleAuthorize()}
          className="inline-flex items-center gap-1 rounded-lg bg-teal-500 px-3 py-1.5 text-xs font-semibold text-[#04131C] hover:bg-teal-400 disabled:opacity-50 whitespace-nowrap"
        >
          <Lock className="w-3.5 h-3.5" />
          {operatorToken ? 'Authorized' : 'Authorize Demo'}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/15 p-2 text-[11px] text-rose-200">
          {error}
        </div>
      )}

      {!isJourneyActive ? (
        <button
          type="button"
          disabled={isBusy || !operatorToken}
          onClick={() => void handleActivate()}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-45"
        >
          <Siren className="w-4 h-4" />
          Activate Simulated Emergency Journey
        </button>
      ) : (
        <div className="space-y-2.5">
          {/* Interactive Ambulance Progress Slider */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-300 font-medium">Ambulance Progress Slider</span>
              <span className="font-mono text-rose-300">
                {activeJourney.ambulanceDistanceKm.toFixed(2)} /{' '}
                {activeJourney.confirmedRoute.totalDistanceKm.toFixed(1)} km
              </span>
            </div>
            <input
              type="range"
              aria-label="Simulated ambulance progress in kilometers"
              min={0}
              max={activeJourney.confirmedRoute.totalDistanceKm}
              step={0.05}
              value={activeJourney.ambulanceDistanceKm}
              onChange={(e) => void handleSliderChange(Number(e.target.value))}
              className="w-full accent-rose-500 cursor-pointer"
            />
            <div className="text-[10px] text-slate-400">
              Segment: <strong className="text-slate-200">{activeJourney.currentSegmentName}</strong>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleStep()}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-teal-500 px-2.5 py-1.5 text-[11px] font-semibold text-[#04131C] hover:bg-teal-400"
            >
              <StepForward className="w-3.5 h-3.5" />
              Step +0.5 km
            </button>
            <button
              type="button"
              onClick={() => setAutoDriving((v) => !v)}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-teal-400/50 bg-teal-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-teal-200 hover:bg-teal-500/20"
            >
              {autoDriving ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {autoDriving ? 'Pause Sim' : 'Auto-Simulate'}
            </button>
          </div>

          {/* Live Alerted Drivers Summary */}
          <div className="rounded-lg border border-slate-700/70 bg-[#081423] p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-200">Moving Corridor Alerts</span>
              <span className="font-mono text-amber-300">
                {alertedEvaluations.length} driver(s) alerted
              </span>
            </div>
            {alertedEvaluations.length === 0 ? (
              <p className="text-[10px] text-slate-400">
                No participating drivers currently inside the forward lookahead corridor.
              </p>
            ) : (
              <div className="space-y-1">
                {alertedEvaluations.map((ev) => (
                  <div
                    key={ev.driverId}
                    className="flex items-center justify-between gap-2 text-[10px]"
                  >
                    <span className="text-slate-200 truncate">{ev.label}</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold shrink-0 ${
                        ev.alertStage === 'proximity'
                          ? 'bg-red-500/25 text-red-200 border border-red-400/50'
                          : 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                      }`}
                    >
                      <Bell className="w-2.5 h-2.5" />
                      {ev.alertStage === 'proximity' ? 'Stage 2 Proximity' : 'Stage 1 Advance'} (
                      {(ev.distanceAheadKm ?? 0) < 1
                        ? `${Math.round((ev.distanceAheadKm ?? 0) * 1000)} m`
                        : `${ev.distanceAheadKm} km`}
                      )
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href={`/?tab=navigate&driverId=${
                corridorPreset === 'bengaluru_banashankari'
                  ? 'blr-driver-jayanagar'
                  : 'driver-ahead'
              }`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/10 px-2.5 py-1.5 text-[11px] font-medium text-sky-200 hover:bg-sky-500/20"
            >
              Open Driver Navigate Tab
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleEnd()}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-500/50 bg-rose-500/20 px-3 py-1.5 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/30"
            >
              <Square className="w-3 h-3" />
              End Journey
            </button>
          </div>
        </div>
      )}

      <p className="text-[10px] text-slate-400">
        {snapshot?.stageThresholds?.disclaimer ??
          'Configurable demonstration thresholds (2.0 km advance warning, 300 m proximity alert). Not a validated emergency standard.'}
      </p>
    </section>
  );
}
