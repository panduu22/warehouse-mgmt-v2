"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Printer, Calendar, Clock, Warehouse, User } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export interface RestockProductDetail {
    productId: string;
    productNameSnapshot: string;
    flavourSnapshot?: string;
    packSizeSnapshot?: string;
    casesRestocked: number;
    bottlesRestocked: number;
    bottlesPerPack: number;
    invoiceCostPerCase: number;
    caseCost: number;
    bottleCost: number;
    totalCost: number;
}

export interface RestockTransactionDetail {
    _id: string;
    transactionId: string;
    warehouseId: string;
    warehouseName: string;
    createdBy: {
        userId?: string;
        userName: string;
        userEmail?: string;
    };
    restockDate: string;
    restockTime: string;
    products: RestockProductDetail[];
    totalProducts: number;
    totalCases: number;
    totalBottles: number;
    grandTotal: number;
    createdAt: string;
}

interface Props {
    transaction: RestockTransactionDetail | null;
    open: boolean;
    onClose: () => void;
}

const formatCurrency = (amount: number = 0) =>
    new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(amount);

const formatDate = (dateStr?: string) => {
    if (!dateStr) return "—";
    const [y, m, d] = dateStr.split("-");
    if (!y || !m || !d) return dateStr;
    return `${d}/${m}/${y}`;
};

export default function RestockTransactionDetailsModal({ transaction, open, onClose }: Props) {
    const [mounted, setMounted] = useState(false);
    const [isPrinting, setIsPrinting] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (!open) {
            setIsPrinting(false);
        }
    }, [open]);

    useEffect(() => {
        if (!isPrinting) return;

        const handleAfterPrint = () => {
            setIsPrinting(false);
        };

        window.addEventListener("afterprint", handleAfterPrint);
        return () => {
            window.removeEventListener("afterprint", handleAfterPrint);
        };
    }, [isPrinting]);

    if (!transaction) return null;

    const handlePrint = () => {
        setIsPrinting(true);
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                window.print();
            });
        });
    };

    const totalRestockedText = `${transaction.totalCases} Cases${
        transaction.totalBottles > 0 ? ` + ${transaction.totalBottles} Bottles` : ""
    }`;

    return (
        <>
            <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
                <DialogContent className="w-[min(95vw,58rem)] sm:max-w-4xl max-h-[90vh] p-0 gap-0 overflow-hidden bg-card border shadow-2xl rounded-2xl flex flex-col">
                    {/* Header */}
                    <DialogHeader className="p-4 sm:p-6 pb-4 pr-12 bg-muted/40 border-b flex-shrink-0 text-left">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-bold uppercase tracking-wider text-primary bg-primary/10 px-2.5 py-1 rounded-full">
                                        Restock Transaction
                                    </span>
                                    <span className="font-mono text-sm font-black text-foreground break-all">
                                        {transaction.transactionId}
                                    </span>
                                </div>
                                <DialogTitle className="text-xl font-bold text-foreground mt-2">
                                    Restocking Details
                                </DialogTitle>
                            </div>
                            <div className="flex items-center gap-2 print:hidden shrink-0">
                                <button
                                    type="button"
                                    onClick={handlePrint}
                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-all shadow-sm"
                                    title="Print transaction details"
                                >
                                    <Printer className="w-3.5 h-3.5" /> Print
                                </button>
                            </div>
                        </div>

                        {/* Metadata Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-3 border-t border-border/60 text-xs">
                            <div className="flex items-center gap-2 text-muted-foreground min-w-0">
                                <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
                                <div className="min-w-0">
                                    <div className="text-[10px] uppercase font-bold text-muted-foreground/70">Date</div>
                                    <div className="font-semibold text-foreground">{formatDate(transaction.restockDate)}</div>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 text-muted-foreground min-w-0">
                                <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
                                <div className="min-w-0">
                                    <div className="text-[10px] uppercase font-bold text-muted-foreground/70">Time</div>
                                    <div className="font-semibold text-foreground">{transaction.restockTime || "—"}</div>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 text-muted-foreground min-w-0">
                                <Warehouse className="w-3.5 h-3.5 text-primary shrink-0" />
                                <div className="min-w-0">
                                    <div className="text-[10px] uppercase font-bold text-muted-foreground/70">Warehouse</div>
                                    <div className="font-semibold text-foreground truncate" title={transaction.warehouseName}>
                                        {transaction.warehouseName}
                                    </div>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 text-muted-foreground min-w-0">
                                <User className="w-3.5 h-3.5 text-primary shrink-0" />
                                <div className="min-w-0">
                                    <div className="text-[10px] uppercase font-bold text-muted-foreground/70">Entered By</div>
                                    <div className="font-semibold text-foreground truncate" title={transaction.createdBy?.userName || "Unknown"}>
                                        {transaction.createdBy?.userName || "Unknown"}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </DialogHeader>

                    {/* Scrollable Product List */}
                    <div className="p-4 sm:p-6 overflow-y-auto overflow-x-hidden flex-1 min-h-0">
                        {/* Desktop Table */}
                        <div className="hidden sm:block rounded-xl border border-border overflow-hidden">
                            <table className="w-full table-fixed text-sm">
                                <thead className="bg-muted/60 text-xs uppercase font-bold text-muted-foreground border-b border-border">
                                    <tr>
                                        <th className="py-3 px-4 text-left w-[44%]">Product Name</th>
                                        <th className="py-3 px-3 text-right w-[11%]">Cases</th>
                                        <th className="py-3 px-3 text-right w-[11%]">Bottles</th>
                                        <th className="py-3 px-3 text-right w-[16%]">Cost / Case</th>
                                        <th className="py-3 px-4 text-right w-[18%]">Total Cost</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/60">
                                    {transaction.products.map((item, idx) => (
                                        <tr key={idx} className="hover:bg-muted/30 transition-colors">
                                            <td className="py-3.5 px-4 align-top">
                                                <div className="font-semibold text-foreground break-words leading-snug">
                                                    {item.productNameSnapshot}
                                                </div>
                                                <div className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-1.5">
                                                    {item.packSizeSnapshot && (
                                                        <span className="bg-muted px-1.5 py-0.5 rounded text-[11px] font-medium">
                                                            {item.packSizeSnapshot}
                                                        </span>
                                                    )}
                                                    {item.flavourSnapshot && (
                                                        <span className="text-muted-foreground/85 break-words">
                                                            {item.packSizeSnapshot ? `· ${item.flavourSnapshot}` : item.flavourSnapshot}
                                                        </span>
                                                    )}
                                                    <span className="text-[10px] text-muted-foreground/70">
                                                        ({item.bottlesPerPack} BPP)
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-3 text-right font-bold text-foreground tabular-nums align-top whitespace-nowrap">
                                                {item.casesRestocked}
                                            </td>
                                            <td className="py-3.5 px-3 text-right font-semibold text-foreground tabular-nums align-top whitespace-nowrap">
                                                {item.bottlesRestocked}
                                            </td>
                                            <td className="py-3.5 px-3 text-right font-medium text-muted-foreground tabular-nums align-top whitespace-nowrap">
                                                {formatCurrency(item.invoiceCostPerCase)}
                                            </td>
                                            <td className="py-3.5 px-4 text-right font-black text-foreground tabular-nums align-top whitespace-nowrap">
                                                {formatCurrency(item.totalCost)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Mobile Card List */}
                        <div className="sm:hidden space-y-3">
                            {transaction.products.map((item, idx) => (
                                <div key={idx} className="rounded-xl border border-border bg-background/60 p-3.5 space-y-2.5">
                                    <div>
                                        <div className="font-semibold text-sm text-foreground break-words leading-snug">
                                            {item.productNameSnapshot}
                                        </div>
                                        <div className="text-xs text-muted-foreground mt-1 flex flex-wrap items-center gap-1.5">
                                            {item.packSizeSnapshot && (
                                                <span className="bg-muted px-1.5 py-0.5 rounded text-[11px] font-medium">
                                                    {item.packSizeSnapshot}
                                                </span>
                                            )}
                                            {item.flavourSnapshot && (
                                                <span className="text-muted-foreground/85 break-words">
                                                    {item.packSizeSnapshot ? `· ${item.flavourSnapshot}` : item.flavourSnapshot}
                                                </span>
                                            )}
                                            <span className="text-[10px] text-muted-foreground/70">
                                                ({item.bottlesPerPack} BPP)
                                            </span>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/50 text-xs">
                                        <div className="flex justify-between gap-2">
                                            <span className="text-muted-foreground">Cases:</span>
                                            <span className="font-bold text-foreground tabular-nums">{item.casesRestocked}</span>
                                        </div>
                                        <div className="flex justify-between gap-2">
                                            <span className="text-muted-foreground">Bottles:</span>
                                            <span className="font-semibold text-foreground tabular-nums">{item.bottlesRestocked}</span>
                                        </div>
                                        <div className="flex justify-between gap-2">
                                            <span className="text-muted-foreground">Cost/Case:</span>
                                            <span className="font-medium text-foreground tabular-nums">{formatCurrency(item.invoiceCostPerCase)}</span>
                                        </div>
                                        <div className="flex justify-between gap-2">
                                            <span className="text-muted-foreground">Total:</span>
                                            <span className="font-black text-foreground tabular-nums">{formatCurrency(item.totalCost)}</span>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Footer Totals */}
                    <div className="p-4 sm:px-6 sm:py-4 bg-muted/30 border-t border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 flex-shrink-0">
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
                            <div>
                                <span className="font-medium">Products: </span>
                                <span className="font-bold text-foreground tabular-nums">{transaction.totalProducts}</span>
                            </div>
                            <div>
                                <span className="font-medium">Total Restocked: </span>
                                <span className="font-bold text-teal-600 tabular-nums">{totalRestockedText}</span>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between sm:justify-end gap-2 sm:gap-3 bg-card sm:bg-transparent px-3.5 py-2.5 sm:p-0 rounded-xl border sm:border-0 min-w-0">
                            <span className="text-xs uppercase font-extrabold text-muted-foreground tracking-wider whitespace-nowrap">
                                Transaction Grand Total:
                            </span>
                            <span className="text-lg sm:text-2xl font-black text-primary tabular-nums whitespace-nowrap">
                                {formatCurrency(transaction.grandTotal)}
                            </span>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Dedicated A4 Print Portal */}
            {mounted &&
                isPrinting &&
                createPortal(
                    <div id="restock-details-print-root">
                        <div style={{ borderBottom: "2px solid #000", paddingBottom: "10px", marginBottom: "14px", display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "16px" }}>
                            <div>
                                <div style={{ fontSize: "20px", fontWeight: 900, letterSpacing: "-0.02em" }}>
                                    AdithyaTech
                                </div>
                                <div style={{ fontSize: "14px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", marginTop: "2px" }}>
                                    RESTOCK TRANSACTION
                                </div>
                            </div>
                            <div style={{ textAlign: "right", fontSize: "12px" }}>
                                <div style={{ fontWeight: 700 }}>Transaction ID</div>
                                <div style={{ fontFamily: "monospace", fontSize: "13px", fontWeight: 800 }}>
                                    {transaction.transactionId}
                                </div>
                            </div>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "10px", fontSize: "12px", marginBottom: "16px", padding: "10px", border: "1px solid #000" }}>
                            <div>
                                <div style={{ fontSize: "10px", fontWeight: 700, textTransform: "uppercase" }}>Restocking Date</div>
                                <div style={{ fontWeight: 700, marginTop: "2px" }}>{formatDate(transaction.restockDate)}</div>
                            </div>
                            <div>
                                <div style={{ fontSize: "10px", fontWeight: 700, textTransform: "uppercase" }}>Time</div>
                                <div style={{ fontWeight: 700, marginTop: "2px" }}>{transaction.restockTime || "—"}</div>
                            </div>
                            <div>
                                <div style={{ fontSize: "10px", fontWeight: 700, textTransform: "uppercase" }}>Warehouse</div>
                                <div style={{ fontWeight: 700, marginTop: "2px", wordBreak: "break-word" }}>{transaction.warehouseName}</div>
                            </div>
                            <div>
                                <div style={{ fontSize: "10px", fontWeight: 700, textTransform: "uppercase" }}>Entered By</div>
                                <div style={{ fontWeight: 700, marginTop: "2px", wordBreak: "break-word" }}>{transaction.createdBy?.userName || "Unknown"}</div>
                            </div>
                        </div>

                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px", tableLayout: "fixed", marginBottom: "16px" }}>
                            <thead>
                                <tr>
                                    <th style={{ border: "1px solid #000", padding: "7px 8px", textAlign: "left", fontWeight: 700, backgroundColor: "#f3f4f6", width: "6%" }}>#</th>
                                    <th style={{ border: "1px solid #000", padding: "7px 8px", textAlign: "left", fontWeight: 700, backgroundColor: "#f3f4f6", width: "42%" }}>Product Details</th>
                                    <th style={{ border: "1px solid #000", padding: "7px 8px", textAlign: "right", fontWeight: 700, backgroundColor: "#f3f4f6", width: "10%" }}>Cases</th>
                                    <th style={{ border: "1px solid #000", padding: "7px 8px", textAlign: "right", fontWeight: 700, backgroundColor: "#f3f4f6", width: "10%" }}>Bottles</th>
                                    <th style={{ border: "1px solid #000", padding: "7px 8px", textAlign: "right", fontWeight: 700, backgroundColor: "#f3f4f6", width: "15%" }}>Cost / Case</th>
                                    <th style={{ border: "1px solid #000", padding: "7px 8px", textAlign: "right", fontWeight: 700, backgroundColor: "#f3f4f6", width: "17%" }}>Total Cost</th>
                                </tr>
                            </thead>
                            <tbody>
                                {transaction.products.map((item, idx) => {
                                    const metaParts = [
                                        item.packSizeSnapshot,
                                        item.flavourSnapshot,
                                        `${item.bottlesPerPack} BPP`,
                                    ].filter(Boolean);
                                    return (
                                        <tr key={idx}>
                                            <td style={{ border: "1px solid #000", padding: "7px 8px", verticalAlign: "top" }}>{idx + 1}</td>
                                            <td style={{ border: "1px solid #000", padding: "7px 8px", verticalAlign: "top", wordBreak: "break-word" }}>
                                                <div style={{ fontWeight: 700 }}>{item.productNameSnapshot}</div>
                                                {metaParts.length > 0 && (
                                                    <div style={{ fontSize: "10.5px", marginTop: "2px" }}>
                                                        {metaParts.join(" · ")}
                                                    </div>
                                                )}
                                            </td>
                                            <td style={{ border: "1px solid #000", padding: "7px 8px", textAlign: "right", fontWeight: 700, verticalAlign: "top" }}>
                                                {item.casesRestocked}
                                            </td>
                                            <td style={{ border: "1px solid #000", padding: "7px 8px", textAlign: "right", verticalAlign: "top" }}>
                                                {item.bottlesRestocked}
                                            </td>
                                            <td style={{ border: "1px solid #000", padding: "7px 8px", textAlign: "right", verticalAlign: "top" }}>
                                                {formatCurrency(item.invoiceCostPerCase)}
                                            </td>
                                            <td style={{ border: "1px solid #000", padding: "7px 8px", textAlign: "right", fontWeight: 800, verticalAlign: "top" }}>
                                                {formatCurrency(item.totalCost)}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>

                        <div style={{ borderTop: "2px solid #000", paddingTop: "10px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", fontSize: "13px", breakInside: "avoid", pageBreakInside: "avoid" }}>
                            <div style={{ display: "flex", gap: "20px", flexWrap: "wrap" }}>
                                <span><strong>Total Products:</strong> {transaction.totalProducts}</span>
                                <span><strong>Total Restocked:</strong> {totalRestockedText}</span>
                            </div>
                            <div style={{ fontSize: "15px", fontWeight: 900 }}>
                                Transaction Grand Total: {formatCurrency(transaction.grandTotal)}
                            </div>
                        </div>
                    </div>,
                    document.body
                )}
        </>
    );
}
