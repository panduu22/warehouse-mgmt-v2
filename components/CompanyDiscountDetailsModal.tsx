"use client";

import React, { useState, useEffect, useCallback } from "react";
import { DrillDownModal } from "./DrillDownModal";

interface DiscountBreakdownItem {
    date: string;
    amount: number;
}

interface Props {
    open: boolean;
    onClose: () => void;
    warehouseId: string;
    from: string;
    to: string;
    cardTotal: number;
}

const INR = (v: number) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(v);

const fmtDate = (d: string) => {
    const parts = d.split("-");
    if (parts.length !== 3) return d;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

function SkeletonRow() {
    return (
        <tr className="border-b border-border/50 animate-pulse">
            <td className="px-4 py-3">
                <div className="h-3.5 bg-muted rounded-md w-28" />
            </td>
            <td className="px-4 py-3 text-right">
                <div className="h-3.5 bg-muted rounded-md w-24 ml-auto" />
            </td>
        </tr>
    );
}

export function CompanyDiscountDetailsModal({
    open,
    onClose,
    warehouseId,
    from,
    to,
    cardTotal,
}: Props) {
    const [breakdown, setBreakdown] = useState<DiscountBreakdownItem[]>([]);
    const [total, setTotal] = useState<number>(cardTotal);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const fetchBreakdown = useCallback(async () => {
        if (!warehouseId || !from || !to) return;
        setLoading(true);
        setError("");
        try {
            const url = `/api/analytics/daily-company-discount?warehouseId=${encodeURIComponent(warehouseId)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
            const res = await fetch(url);
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                throw new Error(body?.error || `HTTP ${res.status}`);
            }
            const data = await res.json();
            setBreakdown(Array.isArray(data.breakdown) ? data.breakdown : []);
            setTotal(
                typeof data.totalCompanyDiscount === "number"
                    ? data.totalCompanyDiscount
                    : cardTotal
            );
        } catch (e: any) {
            setError(e.message || "Failed to load company discount details");
        } finally {
            setLoading(false);
        }
    }, [warehouseId, from, to, cardTotal]);

    useEffect(() => {
        if (open) {
            setTotal(cardTotal);
            fetchBreakdown();
        }
    }, [open, cardTotal, fetchBreakdown]);

    return (
        <DrillDownModal
            open={open}
            onClose={onClose}
            title="Total Company Discount Details"
            subtitle={from && to ? `${fmtDate(from)} – ${fmtDate(to)}` : undefined}
            footerLabel="Total Company Discount"
            footerValue={INR(total)}
        >
            {error ? (
                <div className="p-6 text-center text-sm font-medium text-destructive">
                    {error}
                </div>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-border bg-muted/40 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                <th className="px-4 py-3 text-left">Date</th>
                                <th className="px-4 py-3 text-right">Company Discount</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                <>
                                    <SkeletonRow />
                                    <SkeletonRow />
                                    <SkeletonRow />
                                </>
                            ) : breakdown.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={2}
                                        className="px-4 py-10 text-center text-muted-foreground italic"
                                    >
                                        No company discount entries found in this date range.
                                    </td>
                                </tr>
                            ) : (
                                breakdown.map((item) => (
                                    <tr
                                        key={item.date}
                                        className="border-b border-border/50 hover:bg-muted/30 transition-colors"
                                    >
                                        <td className="px-4 py-3 font-medium text-foreground">
                                            {fmtDate(item.date)}
                                        </td>
                                        <td className="px-4 py-3 text-right font-bold text-emerald-600">
                                            {INR(item.amount)}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            )}
        </DrillDownModal>
    );
}
