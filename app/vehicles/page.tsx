"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Plus, Truck, User, Trash2, Loader2, TrendingUp, Package, BarChart2, Wallet, AlertCircle, X, Clock, CheckCircle2, Calendar } from "lucide-react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import clsx from "clsx";
import { useWarehouse } from "@/components/WarehouseContext";
import { isoDateIST } from "@/lib/dateUtils";

// ── Types ──────────────────────────────────────────────────────────────────────

interface Vehicle {
    _id: string;
    number: string;
    driverName: string;
    totalSales: number;
    totalBottles: number;
    totalCases?: number;
    totalLooseBottles?: number;
    tripCount: number;
    dailyBalance?: number;
    totalOutstandingBalance?: number;
}

// (Timeframe and DateRange types removed — replaced by inline date pickers)

interface CollectBalancePayload {
    vehicleId: string;
    vehicleNumber: string;
    outstanding: number;
}

interface PaymentRecord {
    _id: string;
    amount: number;
    paymentMethod: "CASH" | "UPI";
    remarks?: string;
    collectedBy?: { name?: string; email?: string };
    collectedAt: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

const formatCurrency = (amount: number) => {
    if (!amount) return "₹0";
    return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 20 })}`;
};

const formatCurrencyFull = (amount: number) => formatCurrency(amount);

const formatStockCasesAndBottles = (v: Vehicle) => {
    if (typeof v.totalCases === "number" && typeof v.totalLooseBottles === "number") {
        const caseLabel = v.totalCases === 1 ? "Case" : "Cases";
        const bottleLabel = v.totalLooseBottles === 1 ? "Bottle" : "Bottles";
        return `${v.totalCases.toLocaleString("en-IN")} ${caseLabel} + ${v.totalLooseBottles.toLocaleString("en-IN")} ${bottleLabel}`;
    }
    return `${v.totalBottles.toLocaleString("en-IN")} bottles`;
};

// ── Collect Balance Modal ──────────────────────────────────────────────────────

function CollectBalanceModal({
    payload,
    onClose,
    onSuccess,
}: {
    payload: CollectBalancePayload;
    onClose: () => void;
    onSuccess: () => void;
}) {
    const [method, setMethod] = useState<"CASH" | "UPI">("CASH");
    const [amount, setAmount] = useState("");
    const [remarks, setRemarks] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");

    const amountNum = Math.max(0, parseFloat(amount) || 0);
    const exceedsOutstanding = amountNum > payload.outstanding + 0.01;

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (amountNum <= 0) { setError("Amount must be greater than 0"); return; }
        if (exceedsOutstanding) { setError(`Amount exceeds outstanding balance ₹${payload.outstanding.toFixed(2)}`); return; }

        setSubmitting(true);
        setError("");
        try {
            const res = await fetch(`/api/vehicles/${payload.vehicleId}/collect-balance`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ amount: amountNum, paymentMethod: method, remarks }),
            });
            if (!res.ok) {
                const json = await res.json();
                throw new Error(json.error || "Failed to collect balance");
            }
            onSuccess();
            onClose();
        } catch (e: any) {
            setError(e.message || "Failed to collect balance");
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="bg-card rounded-2xl shadow-erp-card border border-border w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                {/* Header */}
                <div className="bg-gradient-to-r from-rose-500/10 to-orange-500/10 px-6 py-5 border-b border-border flex items-center justify-between">
                    <div>
                        <h2 className="text-lg font-black text-foreground flex items-center gap-2">
                            <Wallet className="w-5 h-5 text-rose-500" />
                            Collect Balance
                        </h2>
                        <p className="text-sm text-muted-foreground mt-0.5">Vehicle: <span className="font-bold text-foreground">{payload.vehicleNumber}</span></p>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-muted rounded-xl transition-colors text-muted-foreground">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Outstanding badge */}
                <div className="px-6 pt-5">
                    <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl px-4 py-3 flex items-center justify-between">
                        <span className="text-xs font-black text-rose-600 uppercase tracking-widest">Outstanding Balance</span>
                        <span className="text-xl font-black text-rose-600">₹{payload.outstanding.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                    </div>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-5">
                    {/* Payment Method */}
                    <div className="space-y-2">
                        <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest block">Payment Method</label>
                        <div className="flex gap-3">
                            {(["CASH", "UPI"] as const).map((m) => (
                                <button
                                    key={m}
                                    type="button"
                                    onClick={() => setMethod(m)}
                                    className={clsx(
                                        "flex-1 py-3 rounded-xl font-black text-sm transition-all border-2",
                                        method === m
                                            ? "bg-primary text-primary-foreground border-primary shadow-lg"
                                            : "bg-background text-muted-foreground border-border hover:border-primary/50"
                                    )}
                                >
                                    {m === "CASH" ? "💵 Cash" : "📱 UPI"}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Amount */}
                    <div className="space-y-2">
                        <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest block">Amount Received</label>
                        <div className="relative">
                            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground font-black">₹</span>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                placeholder="0.00"
                                value={amount}
                                onChange={(e) => { setAmount(e.target.value); setError(""); }}
                                className={clsx(
                                    "w-full pl-9 pr-4 py-3 rounded-xl border-2 text-foreground font-bold bg-background focus:outline-none focus:ring-0 transition-all text-base",
                                    exceedsOutstanding ? "border-rose-500" : "border-border focus:border-primary"
                                )}
                                required
                            />
                        </div>
                        {exceedsOutstanding && (
                            <p className="text-xs text-rose-500 font-bold">Cannot exceed outstanding balance ₹{payload.outstanding.toFixed(2)}</p>
                        )}
                        {/* Quick fill buttons */}
                        <div className="flex gap-2">
                            <button type="button" onClick={() => setAmount(String(payload.outstanding))}
                                className="text-[10px] font-black text-primary border border-primary/30 px-3 py-1 rounded-lg hover:bg-primary/10 transition-colors">
                                Full ₹{payload.outstanding.toFixed(0)}
                            </button>
                            <button type="button" onClick={() => setAmount(String(Math.floor(payload.outstanding / 2)))}
                                className="text-[10px] font-black text-muted-foreground border border-border px-3 py-1 rounded-lg hover:bg-muted transition-colors">
                                Half ₹{Math.floor(payload.outstanding / 2)}
                            </button>
                        </div>
                    </div>

                    {/* Remarks */}
                    <div className="space-y-2">
                        <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest block">Remarks (Optional)</label>
                        <input
                            type="text"
                            placeholder="e.g. Partial payment for Trip #..."
                            value={remarks}
                            onChange={(e) => setRemarks(e.target.value)}
                            className="w-full px-4 py-3 rounded-xl border-2 border-border focus:border-primary text-foreground bg-background focus:outline-none focus:ring-0 transition-all text-sm"
                        />
                    </div>

                    {error && (
                        <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl px-4 py-3">
                            <p className="text-rose-600 font-bold text-sm">{error}</p>
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={submitting || amountNum <= 0 || exceedsOutstanding}
                        className="w-full bg-primary hover:bg-primary/90 text-primary-foreground py-4 rounded-xl font-black text-sm uppercase tracking-widest transition-all shadow-lg disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 flex items-center justify-center gap-2"
                    >
                        {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                        {submitting ? "Recording..." : "Record Payment"}
                    </button>
                </form>
            </div>
        </div>
    );
}

// ── Payment History Modal ──────────────────────────────────────────────────────

function PaymentHistoryModal({
    vehicleId,
    vehicleNumber,
    onClose,
}: {
    vehicleId: string;
    vehicleNumber: string;
    onClose: () => void;
}) {
    const [payments, setPayments] = useState<PaymentRecord[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetch(`/api/vehicles/${vehicleId}/payment-history`)
            .then(r => r.json())
            .then(d => { setPayments(d.payments || []); setLoading(false); })
            .catch(() => setLoading(false));
    }, [vehicleId]);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
            <div className="bg-card rounded-2xl shadow-erp-card border border-border w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                <div className="px-6 py-5 border-b border-border flex items-center justify-between">
                    <div>
                        <h2 className="text-lg font-black text-foreground flex items-center gap-2">
                            <Clock className="w-5 h-5 text-primary" />
                            Payment History
                        </h2>
                        <p className="text-sm text-muted-foreground mt-0.5">{vehicleNumber}</p>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-muted rounded-xl transition-colors text-muted-foreground">
                        <X className="w-5 h-5" />
                    </button>
                </div>
                <div className="max-h-[60vh] overflow-y-auto p-6 space-y-3">
                    {loading ? (
                        <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
                    ) : payments.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground text-sm">No payment history found.</div>
                    ) : (
                        payments.map(p => (
                            <div key={p._id} className="bg-muted/30 rounded-2xl p-4 border border-border">
                                <div className="flex items-center justify-between mb-2">
                                    <span className={clsx("text-xs font-black px-2.5 py-1 rounded-full", p.paymentMethod === "CASH" ? "bg-emerald-500/10 text-emerald-600" : "bg-violet-500/10 text-violet-600")}>
                                        {p.paymentMethod === "CASH" ? "💵 Cash" : "📱 UPI"}
                                    </span>
                                    <span className="font-black text-foreground">₹{p.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    {new Date(p.collectedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}
                                    {p.collectedBy?.name && ` · by ${p.collectedBy.name}`}
                                </p>
                                {p.remarks && <p className="text-xs text-muted-foreground mt-1 italic">"{p.remarks}"</p>}
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}

// ── Inline Date Picker ──────────────────────────────────────────────────────────

function InlineDatePicker({
    label,
    value,
    onChange,
    max,
    min,
}: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    max?: string;
    min?: string;
}) {
    const ref = useRef<HTMLInputElement>(null);
    return (
        <div
            className="flex items-center gap-2 bg-white dark:bg-muted px-3 py-2 rounded-xl border border-gray-200 dark:border-border shadow-sm hover:border-primary/40 transition-colors cursor-pointer"
            onClick={() => ref.current?.showPicker?.()}
        >
            <Calendar className="w-4 h-4 text-gray-400 dark:text-muted-foreground flex-shrink-0" />
            <span className="text-xs font-semibold text-gray-500 dark:text-muted-foreground hidden sm:inline whitespace-nowrap">
                {label}
            </span>
            <input
                ref={ref}
                type="date"
                value={value}
                min={min}
                max={max}
                onChange={(e) => onChange(e.target.value)}
                className="text-sm font-bold text-gray-900 dark:text-foreground bg-transparent border-none focus:ring-0 p-0 cursor-pointer w-[130px]"
            />
        </div>
    );
}

// ── Main Page ──────────────────────────────────────────────────────────────────

export default function VehiclesPage() {
    const { data: session } = useSession();
    const { activeWarehouse } = useWarehouse();

    const [vehicles, setVehicles] = useState<Vehicle[]>([]);
    const [loading, setLoading] = useState(true);
    const [adding, setAdding] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [collectPayload, setCollectPayload] = useState<CollectBalancePayload | null>(null);
    const [historyVehicle, setHistoryVehicle] = useState<{ id: string; number: string } | null>(null);

    // Date range state — defaults to today's IST date (never silently falls back to all-time)
    const todayStr = isoDateIST();
    const [fromDate, setFromDate] = useState<string>(todayStr);
    const [toDate, setToDate] = useState<string>(todayStr);

    // Form State
    const [number, setNumber] = useState("");
    const [driver, setDriver] = useState("");

    const isTodaySelected = fromDate === todayStr && toDate === todayStr;

    const fetchVehicles = useCallback(async (from: string, to: string) => {
        setLoading(true);
        try {
            const fallbackToday = isoDateIST();
            const effectiveFrom = from || to || fallbackToday;
            const effectiveTo = to || from || fallbackToday;

            const q = new URLSearchParams();
            q.set("timeframe", "custom");
            q.set("from", effectiveFrom);
            q.set("to", effectiveTo);

            const bq = new URLSearchParams();
            bq.set("from", effectiveFrom);
            bq.set("to", effectiveTo);

            const salesUrl = `/api/vehicles/sales-summary?${q.toString()}`;
            const balanceUrl = `/api/vehicles/balance?${bq.toString()}`;

            const [salesRes, balanceRes] = await Promise.all([
                fetch(salesUrl),
                fetch(balanceUrl),
            ]);
            const salesData = salesRes.ok ? await salesRes.json() : { data: [] };
            const balanceData = balanceRes.ok ? await balanceRes.json() : { data: [] };

            // Merge balance data into vehicles
            const balanceMap: Record<string, { dailyBalance: number; totalOutstandingBalance: number }> = {};
            for (const b of (balanceData.data || [])) {
                balanceMap[b._id] = {
                    dailyBalance: b.dailyBalance || 0,
                    totalOutstandingBalance: b.totalOutstandingBalance || 0,
                };
            }

            const merged = (salesData.data || []).map((v: Vehicle) => ({
                ...v,
                ...(balanceMap[v._id] || { dailyBalance: 0, totalOutstandingBalance: 0 }),
            }));
            setVehicles(merged);
        } catch (e) {
            console.error(e);
        } finally {
            setLoading(false);
        }
    }, [activeWarehouse?.id]);

    useEffect(() => {
        fetchVehicles(fromDate, toDate);
    }, [fromDate, toDate, fetchVehicles, activeWarehouse?.id]);

    // Guard: keep toDate ≥ fromDate, and reset safely to today if cleared
    const handleFromChange = (v: string) => {
        const nextFrom = v || todayStr;
        setFromDate(nextFrom);
        if (toDate && nextFrom > toDate) setToDate(nextFrom);
    };
    const handleToChange = (v: string) => {
        const nextTo = v || todayStr;
        setToDate(nextTo);
        if (fromDate && nextTo < fromDate) setFromDate(nextTo);
    };
    const handleResetToToday = () => {
        const currentToday = isoDateIST();
        setFromDate(currentToday);
        setToDate(currentToday);
    };

    async function handleAdd(e: React.FormEvent) {
        e.preventDefault();
        setAdding(true);
        try {
            const res = await fetch("/api/vehicles", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ number, driverName: driver }),
            });
            if (!res.ok) {
                const json = await res.json();
                throw new Error(json.error || "Failed to add vehicle");
            }
            setNumber("");
            setDriver("");
            fetchVehicles(fromDate, toDate);
        } catch (e: any) {
            console.error(e);
            alert(e.message || "Failed to add vehicle");
        } finally {
            setAdding(false);
        }
    }

    async function handleDelete(id: string, vehicleNumber: string) {
        if (!confirm(`Delete vehicle ${vehicleNumber}? This cannot be undone.`)) return;
        setDeletingId(id);
        try {
            const res = await fetch(`/api/vehicles/${id}`, { method: "DELETE" });
            if (!res.ok) {
                const json = await res.json();
                throw new Error(json.error || "Failed to delete vehicle");
            }
            fetchVehicles(fromDate, toDate);
        } catch (e: any) {
            alert(e.message || "Failed to delete vehicle");
        } finally {
            setDeletingId(null);
        }
    }

    // ── Summary stats ──────────────────────────────────────────────────────────
    const totalFleetSales = vehicles.reduce((sum, v) => sum + (v.totalSales || 0), 0);
    const totalTrips = vehicles.reduce((sum, v) => sum + (v.tripCount || 0), 0);
    const totalOutstanding = vehicles.reduce((sum, v) => sum + (v.totalOutstandingBalance || 0), 0);
    const topVehicle = vehicles[0]; // already sorted by sales desc

    // Friendly date range label (IST)
    const dateRangeLabel = (() => {
        if (isTodaySelected) return "Today";
        if (fromDate && toDate) {
            if (fromDate === toDate) {
                const d = new Date(`${fromDate}T00:00:00+05:30`);
                return d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
            }
            const f = new Date(`${fromDate}T00:00:00+05:30`);
            const t = new Date(`${toDate}T00:00:00+05:30`);
            return `${f.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })} – ${t.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}`;
        }
        return "Today";
    })();

    return (
        <div className="max-w-[1200px] mx-auto animate-in fade-in duration-500 pb-10">
            {/* Modals */}
            {collectPayload && (
                <CollectBalanceModal
                    payload={collectPayload}
                    onClose={() => setCollectPayload(null)}
                    onSuccess={() => fetchVehicles(fromDate, toDate)}
                />
            )}
            {historyVehicle && (
                <PaymentHistoryModal
                    vehicleId={historyVehicle.id}
                    vehicleNumber={historyVehicle.number}
                    onClose={() => setHistoryVehicle(null)}
                />
            )}

            {/* Page Header */}
            <div className="flex flex-col gap-4 mb-8">
                <div className="flex items-center justify-between">
                    <h1 className="text-3xl font-black text-foreground tracking-tight flex items-center gap-3">
                        <Truck className="w-8 h-8 text-primary" />
                        Vehicle Management
                    </h1>
                </div>

                {/* Inline Date Range Picker */}
                <div className="flex flex-wrap items-center gap-3">
                    <InlineDatePicker
                        label="From:"
                        value={fromDate}
                        onChange={handleFromChange}
                        max={toDate || todayStr}
                    />

                    <span className="text-sm font-bold text-muted-foreground">—</span>

                    <InlineDatePicker
                        label="To:"
                        value={toDate}
                        onChange={handleToChange}
                        min={fromDate || undefined}
                        max={todayStr}
                    />

                    <button
                        type="button"
                        onClick={handleResetToToday}
                        className={clsx(
                            "flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl border transition-all",
                            isTodaySelected
                                ? "bg-primary/10 text-primary border-primary/30"
                                : "bg-primary text-primary-foreground border-primary hover:bg-primary/90 shadow-sm"
                        )}
                    >
                        <Calendar className="w-3.5 h-3.5" />
                        Today
                    </button>

                    <span className="text-xs font-medium text-muted-foreground italic">
                        {isTodaySelected
                            ? "Showing today's records · select dates for history"
                            : `Showing ${dateRangeLabel}`}
                    </span>
                </div>
            </div>

            {/* Vehicle Summary Cards */}
            {!loading && vehicles.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
                    <div className="bg-card border border-border rounded-2xl p-5 flex items-center gap-4 shadow-erp-card">
                        <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl shrink-0">
                            <TrendingUp className="w-6 h-6" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider truncate">
                                Total Sales · {dateRangeLabel}
                            </p>
                            <p className="text-2xl font-black text-emerald-600 mt-0.5 truncate">
                                {formatCurrency(totalFleetSales)}
                            </p>
                        </div>
                    </div>
                    <div className="bg-card border border-border rounded-2xl p-5 flex items-center gap-4 shadow-erp-card">
                        <div className="p-3 bg-blue-50 text-blue-600 rounded-xl shrink-0">
                            <BarChart2 className="w-6 h-6" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider truncate">
                                Total Trips · {dateRangeLabel}
                            </p>
                            <p className="text-2xl font-black text-foreground mt-0.5 truncate">{totalTrips}</p>
                        </div>
                    </div>
                    <div className="bg-card border border-border rounded-2xl p-5 flex items-center gap-4 shadow-erp-card">
                        <div className="p-3 bg-amber-50 text-amber-600 rounded-xl shrink-0">
                            <Truck className="w-6 h-6" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider truncate">
                                Top Vehicle · {dateRangeLabel}
                            </p>
                            <p className="text-lg font-black text-foreground mt-0.5 truncate">
                                {topVehicle?.totalSales > 0 ? topVehicle.number : "—"}
                            </p>
                        </div>
                    </div>
                    {/* Outstanding Balance Widget */}
                    <div className={clsx(
                        "border rounded-2xl p-5 flex items-center gap-4 shadow-erp-card",
                        totalOutstanding > 0 ? "bg-rose-50/30 border-rose-200" : "bg-card border-border"
                    )}>
                        <div className={clsx("p-3 rounded-xl shrink-0", totalOutstanding > 0 ? "bg-rose-100 text-rose-600" : "bg-emerald-50 text-emerald-600")}>
                            <Wallet className="w-6 h-6" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider truncate">
                                Total Outstanding
                            </p>
                            <p className={clsx("text-2xl font-black mt-0.5 truncate", totalOutstanding > 0 ? "text-rose-600" : "text-emerald-600")}>
                                {totalOutstanding > 0 ? formatCurrency(totalOutstanding) : "₹0"}
                            </p>
                        </div>
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Vehicle List */}
                <div className="lg:col-span-2 space-y-4">
                    {loading ? (
                        <div className="flex justify-center p-12 bg-card rounded-2xl border border-border shadow-sm">
                            <Loader2 className="w-8 h-8 animate-spin text-primary" />
                        </div>
                    ) : vehicles.length === 0 ? (
                        <div className="p-12 text-center bg-card rounded-2xl border border-dashed border-border shadow-sm">
                            <p className="text-muted-foreground font-medium">No vehicles found.</p>
                        </div>
                    ) : (
                        <>
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-1">
                                {vehicles.length} vehicle{vehicles.length !== 1 ? "s" : ""} · sorted by sales ↓
                            </p>

                            {vehicles.map((v, rank) => {
                                const hasSales = v.totalSales > 0;
                                const hasBalance = (v.totalOutstandingBalance || 0) > 0.01;
                                const rankColors = ["text-amber-500", "text-slate-400", "text-orange-600"];
                                const isTopThree = rank < 3 && hasSales;

                                return (
                                    <div
                                        key={v._id}
                                        className={clsx(
                                            "bg-card p-5 rounded-2xl shadow-erp-card border transition-all group duration-200",
                                            hasBalance ? "border-rose-200 hover:border-rose-300 hover:shadow-erp-hover" : "border-border hover:border-primary/30 hover:shadow-erp-hover"
                                        )}
                                    >
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                            {/* Rank + Icon */}
                                            <Link
                                                href={`/vehicles/${v._id}`}
                                                className="w-full sm:w-auto sm:flex-1 flex items-start sm:items-center gap-3 sm:gap-4 min-w-0"
                                            >
                                                <div className="relative shrink-0">
                                                    <div className="bg-primary/10 p-4 rounded-xl text-primary border border-primary/20 transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                                                        <Truck className="w-6 h-6" />
                                                    </div>
                                                    {isTopThree && (
                                                        <span
                                                            className={clsx(
                                                                "absolute -top-2 -right-2 text-xs font-black leading-none",
                                                                rankColors[rank]
                                                            )}
                                                        >
                                                            #{rank + 1}
                                                        </span>
                                                    )}
                                                </div>

                                                {/* Vehicle Info */}
                                                <div className="min-w-0 flex-1">
                                                    <h3 className="font-bold text-foreground text-lg group-hover:text-primary transition-colors">
                                                        {v.number}
                                                    </h3>
                                                    <div className="flex items-center gap-2 text-sm text-muted-foreground mt-0.5 font-medium italic">
                                                        <User className="w-4 h-4 shrink-0" />
                                                        {v.driverName}
                                                    </div>

                                                    {/* ── Balance Amounts (between Vehicle Number and Sales) ── */}
                                                    <div className="flex items-center gap-3 mt-2 flex-wrap">
                                                        {/* Daily Balance */}
                                                        {(v.dailyBalance || 0) > 0.01 && (
                                                            <div className="flex items-center gap-1.5 bg-rose-500/8 border border-rose-500/20 rounded-lg px-2.5 py-1">
                                                                <AlertCircle className="w-3 h-3 text-rose-500 shrink-0" />
                                                                <div>
                                                                    <p className="text-[9px] font-black text-rose-500/70 uppercase tracking-wider leading-none">Daily Balance</p>
                                                                    <p className="text-xs font-black text-rose-600">{formatCurrency(v.dailyBalance || 0)}</p>
                                                                </div>
                                                            </div>
                                                        )}
                                                        {/* Total Outstanding */}
                                                        <div className={clsx(
                                                            "flex items-center gap-1.5 rounded-lg px-2.5 py-1 border",
                                                            hasBalance
                                                                ? "bg-rose-500/8 border-rose-500/20"
                                                                : "bg-emerald-500/8 border-emerald-500/20"
                                                        )}>
                                                            <Wallet className={clsx("w-3 h-3 shrink-0", hasBalance ? "text-rose-500" : "text-emerald-500")} />
                                                            <div>
                                                                <p className={clsx("text-[9px] font-black uppercase tracking-wider leading-none", hasBalance ? "text-rose-500/70" : "text-emerald-500/70")}>Outstanding</p>
                                                                <p className={clsx("text-xs font-black", hasBalance ? "text-rose-600" : "text-emerald-600")}>
                                                                    {hasBalance
                                                                        ? formatCurrency(v.totalOutstandingBalance || 0)
                                                                        : "₹0 Paid"
                                                                    }
                                                                </p>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </Link>

                                            {/* Sales Stats + Actions */}
                                            <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-3 sm:gap-4 pt-3 sm:pt-0 border-t border-border/60 sm:border-t-0 shrink-0">
                                                {/* Trip count */}
                                                <div className="hidden sm:block text-center">
                                                    <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">
                                                        Trips
                                                    </p>
                                                    <p className="text-lg font-bold text-foreground">
                                                        {v.tripCount}
                                                    </p>
                                                </div>

                                                {/* Total Sales */}
                                                <div className="text-left sm:text-right min-w-0">
                                                    <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">
                                                        Sales
                                                    </p>
                                                    <p
                                                        className={clsx(
                                                            "text-lg sm:text-xl font-black break-words",
                                                            hasSales ? "text-emerald-500" : "text-muted-foreground"
                                                        )}
                                                    >
                                                        {hasSales ? formatCurrency(v.totalSales) : "—"}
                                                    </p>
                                                </div>

                                                {/* Action buttons */}
                                                <div className="flex flex-row sm:flex-col gap-1.5 shrink-0">
                                                    {/* Collect Balance button */}
                                                    {hasBalance && (
                                                        <button
                                                            onClick={() => setCollectPayload({
                                                                vehicleId: v._id,
                                                                vehicleNumber: v.number,
                                                                outstanding: v.totalOutstandingBalance || 0,
                                                            })}
                                                            title="Collect balance"
                                                            className="p-2.5 rounded-xl bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 transition-all border border-rose-500/20 active:scale-90"
                                                        >
                                                            <Wallet className="w-4 h-4" />
                                                        </button>
                                                    )}
                                                    {/* Payment History */}
                                                    <button
                                                        onClick={() => setHistoryVehicle({ id: v._id, number: v.number })}
                                                        title="Payment history"
                                                        className="p-2.5 rounded-xl text-muted-foreground hover:text-primary hover:bg-primary/10 transition-all active:scale-90"
                                                    >
                                                        <Clock className="w-4 h-4" />
                                                    </button>
                                                    {/* Delete */}
                                                    <button
                                                        onClick={() => handleDelete(v._id, v.number)}
                                                        disabled={deletingId === v._id}
                                                        title="Delete vehicle"
                                                        className="p-2.5 rounded-xl text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all disabled:opacity-50 active:scale-90"
                                                    >
                                                        {deletingId === v._id ? (
                                                            <Loader2 className="w-4 h-4 animate-spin" />
                                                        ) : (
                                                            <Trash2 className="w-4 h-4" />
                                                        )}
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Sales Progress Bar (relative to top vehicle) */}
                                        {hasSales && topVehicle?.totalSales > 0 && (
                                            <div className="mt-4">
                                                <div className="flex flex-wrap justify-between items-center gap-x-2 gap-y-0.5 mb-1">
                                                    <span className="text-xs text-muted-foreground">
                                                        {formatStockCasesAndBottles(v)}
                                                    </span>
                                                    <span className="text-xs font-bold text-emerald-500">
                                                        {formatCurrencyFull(v.totalSales)}
                                                    </span>
                                                </div>
                                                <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                                                    <div
                                                        className="h-full rounded-full bg-emerald-500 transition-all duration-700"
                                                        style={{
                                                            width: `${Math.round((v.totalSales / topVehicle.totalSales) * 100)}%`,
                                                        }}
                                                    />
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </>
                    )}
                </div>

                {/* Add Form */}
                <div className="bg-card p-6 rounded-2xl shadow-erp-card border border-border h-fit sticky top-24">
                    <h2 className="text-lg font-black text-foreground mb-6 flex items-center gap-2">
                        <Plus className="w-5 h-5 text-primary" />
                        Add New Vehicle
                    </h2>
                    <form onSubmit={handleAdd} className="space-y-5">
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest block px-1">
                                Vehicle Number
                            </label>
                            <input
                                value={number}
                                onChange={(e) => setNumber(e.target.value)}
                                required
                                className="w-full px-4 py-3 rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-foreground transition-all placeholder:text-muted-foreground/50"
                                placeholder="KA-05-AB-1234"
                            />
                        </div>
                        <div className="space-y-2">
                            <label className="text-[10px] font-black text-muted-foreground uppercase tracking-widest block px-1">
                                Driver Name
                            </label>
                            <input
                                value={driver}
                                onChange={(e) => setDriver(e.target.value)}
                                required
                                className="w-full px-4 py-3 rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-foreground transition-all placeholder:text-muted-foreground/50"
                                placeholder="John Doe"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={adding}
                            className="w-full bg-primary hover:bg-primary/90 text-primary-foreground py-3.5 rounded-xl font-black transition-all shadow-lg shadow-primary/20 disabled:opacity-50 active:scale-95 text-sm uppercase tracking-widest"
                        >
                            {adding ? "Registering..." : "Add Vehicle"}
                        </button>
                    </form>
                </div>
            </div>
        </div>
    );
}
