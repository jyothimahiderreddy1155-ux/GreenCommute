"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { calculateTravelCost } from "@/lib/domain/costs";
import { calculateEmissions } from "@/lib/domain/emissions";
import { MODE_META, TRANSPORT_MODES } from "@/lib/domain/modes";

export default function TravelCostsPage() {
  const [distanceKm, setDistanceKm] = useState(15);
  const [passengers, setPassengers] = useState(1);
  const [currency, setCurrency] = useState("INR");
  const [petrolPrice, setPetrolPrice] = useState(102);
  const [dieselPrice, setDieselPrice] = useState(89);
  const [electricityPrice, setElectricityPrice] = useState(8);
  const [chargingFee, setChargingFee] = useState(0);
  const [carMileage, setCarMileage] = useState(15);
  const [evEfficiency, setEvEfficiency] = useState(6.2);
  const [busFare, setBusFare] = useState(35);
  const [metroFare, setMetroFare] = useState(45);
  const [trainFare, setTrainFare] = useState(30);
  const [tripsPerWeek, setTripsPerWeek] = useState(10);

  const rows = TRANSPORT_MODES.map((mode) => {
    const eff =
      mode === "car_petrol"
        ? carMileage
        : mode === "car_ev"
          ? evEfficiency
          : undefined;
    const cost = calculateTravelCost(Math.max(0, distanceKm) * 1_000, mode, passengers, {
      currency,
      petrolPricePerLitre: petrolPrice,
      dieselPricePerLitre: dieselPrice,
      electricityPricePerKwh: electricityPrice,
      chargingFeeFlat: chargingFee,
      busFareFlat: busFare,
      metroFareFlat: metroFare,
      trainFareFlat: trainFare,
      efficiencyKmPerUnit: eff,
      tripsPerWeek,
    });
    const em = calculateEmissions({
      distanceMeters: Math.max(0, distanceKm) * 1_000,
      mode,
      passengers,
      efficiencyKmPerUnit: eff,
    });
    return {
      label: MODE_META[mode].label,
      shortLabel: MODE_META[mode].shortLabel,
      ...cost,
      co2Kg: em.totalCo2Kg,
    };
  });

  const cheapest = [...rows].sort((a, b) => a.totalCost - b.totalCost)[0];
  const greenest = [...rows].sort((a, b) => a.co2Kg - b.co2Kg)[0];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <h2 className="text-base font-bold">Travel Cost & Budget Configuration</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-emerald-200/60">
          Configure fuel, electricity, efficiency, and transit fares to calculate true daily, weekly, monthly, and annual costs.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <NumField label="Distance (km)" value={distanceKm} onChange={setDistanceKm} />
          <NumField label="Passengers" value={passengers} onChange={(v) => setPassengers(Math.max(1, v))} />
          <NumField label="Trips / Week" value={tripsPerWeek} onChange={(v) => setTripsPerWeek(Math.max(1, v))} />
          <div>
            <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500">Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
            >
              <option value="INR">INR</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="GBP">GBP</option>
            </select>
          </div>
          <NumField label="Petrol (/L)" value={petrolPrice} onChange={setPetrolPrice} />
          <NumField label="Diesel (/L)" value={dieselPrice} onChange={setDieselPrice} />
          <NumField label="Electricity (/kWh)" value={electricityPrice} onChange={setElectricityPrice} />
          <NumField label="Charging Fee" value={chargingFee} onChange={setChargingFee} />
          <NumField label="Car Mileage (km/L)" value={carMileage} onChange={(v) => setCarMileage(Math.max(1, v))} />
          <NumField label="EV Eff. (km/kWh)" value={evEfficiency} onChange={(v) => setEvEfficiency(Math.max(0.5, v))} />
          <NumField label="Bus Fare" value={busFare} onChange={setBusFare} />
          <NumField label="Metro Fare" value={metroFare} onChange={setMetroFare} />
          <NumField label="Train Fare" value={trainFare} onChange={setTrainFare} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-800/60 dark:bg-amber-950/30">
          <p className="text-xs font-bold uppercase text-amber-800 dark:text-amber-300">
            Cheapest Transportation Option
          </p>
          <p className="mt-1 text-lg font-bold">
            {cheapest.label}: {currency} {cheapest.totalCost.toFixed(2)} / trip
          </p>
          <p className="text-xs text-amber-900/75 dark:text-amber-200/70">
            Monthly: {currency} {cheapest.monthlyCost.toFixed(0)} · CO₂e: {cheapest.co2Kg.toFixed(2)} kg
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800/60 dark:bg-emerald-950/40">
          <p className="text-xs font-bold uppercase text-emerald-800 dark:text-emerald-300">
            Most Environmentally Friendly Option
          </p>
          <p className="mt-1 text-lg font-bold">
            {greenest.label}: {greenest.co2Kg.toFixed(2)} kg CO₂e / trip
          </p>
          <p className="text-xs text-emerald-900/75 dark:text-emerald-200/70">
            Trip Cost: {currency} {greenest.totalCost.toFixed(2)} · Monthly: {currency}{" "}
            {greenest.monthlyCost.toFixed(0)}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <h3 className="text-sm font-bold">Trip Cost ({currency}) vs CO₂e (kg) Comparison</h3>
        <div className="mt-4 h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
              <XAxis dataKey="shortLabel" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="totalCost" name={`Trip Cost (${currency})`} fill="#d97706" radius={[6, 6, 0, 0]} />
              <Bar dataKey="co2Kg" name="CO2e (kg)" fill="#059669" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-emerald-900/60 dark:bg-[#111c19]">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-[#0b1412]">
            <tr>
              <th className="px-4 py-3">Mode</th>
              <th className="px-4 py-3">Trip Cost</th>
              <th className="px-4 py-3">Cost/km</th>
              <th className="px-4 py-3">Weekly</th>
              <th className="px-4 py-3">Monthly</th>
              <th className="px-4 py-3">Annual</th>
              <th className="px-4 py-3">CO₂e</th>
              <th className="px-4 py-3">Basis</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-emerald-950">
            {rows.map((r) => (
              <tr key={r.mode}>
                <td className="px-4 py-2.5 font-semibold">{r.label}</td>
                <td className="px-4 py-2.5 font-bold">
                  {currency} {r.totalCost.toFixed(2)}
                </td>
                <td className="px-4 py-2.5">{r.costPerKm.toFixed(2)}</td>
                <td className="px-4 py-2.5">{r.weeklyCost.toFixed(0)}</td>
                <td className="px-4 py-2.5">{r.monthlyCost.toFixed(0)}</td>
                <td className="px-4 py-2.5">{r.annualCost.toFixed(0)}</td>
                <td className="px-4 py-2.5">{r.co2Kg.toFixed(2)} kg</td>
                <td className="px-4 py-2.5 text-[11px] text-slate-500">{r.assumptions}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NumField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-500">{label}</label>
      <input
        type="number"
        step="any"
        min={0}
        value={value}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-emerald-800/60 dark:bg-[#0d1815]"
      />
    </div>
  );
}
