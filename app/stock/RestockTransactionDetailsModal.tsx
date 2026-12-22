"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Printer, Calendar, Clock, Warehouse, User } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatPacksAndBottles } from "@/lib/stock-utils";
import { triggerPrint } from "@/lib/printWithFont";

export interface RestockProductDetail {
    productId: string;
    productNameSnapshot: string;
    flavourSnapshot?: string;
    packSizeSnapshot?: string;
    casesRestocked: number;
    bottlesRestocked: number;
    receivedCases?: number;
    receivedBottles?: number;
    receivedTotalBottles?: number;
    damagedBottles?: number;
    returnedBottles?: number;
    acceptedTotalBottles?: number;
    returnStatus?: "RETURNED_TO_COMPANY" | "PENDING_RETURN";
    bottlesPerPack: number;
    invoiceCostPerCase: number;
    caseCost: number;
    bottleCost: number;
    grossCost?: number;
    damagedValue?: number;
    discountAmount?: number;
    taxPercent?: number;
    taxAmount?: number;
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
    totalReceivedBottles?: number;
    totalDamagedBottles?: number;
    totalReturnedBottles?: number;
    totalAcceptedBottles?: number;
    grossAmount?: number;
    damagedValue?: number;
    companyDiscount?: number;
    taxAmount?: number;
    discountReason?: string;
    netAmount?: number;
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

function getProductQuantities(item: RestockProductDetail) {
    const bpp = item.bottlesPerPack || 24;
    const acceptedBottles = item.acceptedTotalBottles ?? (item.casesRestocked * bpp + item.bottlesRestocked);
    const damagedBottles = item.damagedBottles ?? 0;
    const receivedBottles = item.receivedTotalBottles ?? (acceptedBottles + damagedBottles);
    const damagedValue = item.damagedValue ?? 0;
    const discountAmount = item.discountAmount ?? 0;
    const taxPercent = item.taxPercent ?? 0;
    const taxAmount = item.taxAmount ?? 0;
    return {
        bpp,
        receivedBottles,
        damagedBottles,
        acceptedBottles,
        damagedValue,
        discountAmount,
        taxPercent,
        taxAmount,
    };
}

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
                void triggerPrint();
            });
        });
    };

    const totalAcceptedText = `${transaction.totalCases} Cases + ${transaction.totalBottles} Bottles`;

    let receivedCasesSum = 0;
    let receivedLooseSum = 0;
    let totalDamagedBottles = 0;
    let totalDamagedValueSum = 0;

    transaction.products.forEach((p) => {
        const q = getProductQuantities(p);
        receivedCasesSum += Math.floor(q.receivedBottles / q.bpp);
        receivedLooseSum += q.receivedBottles % q.bpp;
        totalDamagedBottles += q.damagedBottles;
        totalDamagedValueSum += q.damagedValue;
    });

    const totalReceivedText = `${receivedCasesSum} Cases + ${receivedLooseSum} Bottles`;
    const totalDamagedCount = transaction.totalDamagedBottles ?? totalDamagedBottles;

    const netAmount = transaction.netAmount ?? transaction.grandTotal ?? 0;
    const damagedValue = transaction.damagedValue ?? totalDamagedValueSum;
    const companyDiscount = transaction.companyDiscount ?? 0;
    const taxAmount = transaction.taxAmount ?? 0;
    const grossAmount = transaction.grossAmount ?? (netAmount + damagedValue + companyDiscount + taxAmount);

    return (
        <>
            <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
                <DialogContent className="w-[min(95vw,66rem)] sm:max-w-5xl max-h-[90vh] p-0 gap-0 overflow-hidden bg-card border shadow-2xl rounded-2xl flex flex-col">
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
                                <thead className="bg-muted/60 text-[11px] uppercase font-bold text-muted-foreground border-b border-border">
                                    <tr>
                                        <th className="py-3 px-3 text-left w-[25%]">Product Name</th>
                                        <th className="py-3 px-2 text-right w-[12%]">Received</th>
                                        <th className="py-3 px-2 text-right w-[12%]">Damaged / Ret.</th>
                                        <th className="py-3 px-2 text-right w-[12%]">Accepted</th>
                                        <th className="py-3 px-2 text-right w-[10%]">Discount</th>
                                        <th className="py-3 px-2 text-right w-[10%]">TAX</th>
                                        <th className="py-3 px-2 text-right w-[9%]">Cost/Case</th>
                                        <th className="py-3 px-3 text-right w-[10%]">Net Cost</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/60">
                                    {transaction.products.map((item, idx) => {
                                        const { bpp, receivedBottles, damagedBottles, acceptedBottles, damagedValue: itemDamagedVal, discountAmount, taxPercent, taxAmount: itemTaxAmt } = getProductQuantities(item);
                                        return (
                                            <tr key={idx} className="hover:bg-muted/30 transition-colors">
                                                <td className="py-3.5 px-3 align-top">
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
                                                            ({bpp} BPP)
                                                        </span>
                                                    </div>
                                                </td>
                                                <td className="py-3.5 px-2 text-right align-top tabular-nums">
                                                    <div className="font-semibold text-foreground text-xs">
                                                        {formatPacksAndBottles(receivedBottles, bpp, true)}
                                                    </div>
                                                    <div className="text-[10px] text-muted-foreground">
                                                        {receivedBottles} Btls
                                                    </div>
                                                </td>
                                                <td className="py-3.5 px-2 text-right align-top tabular-nums">
                                                    <div className={damagedBottles > 0 ? "font-bold text-amber-700 text-xs" : "text-muted-foreground text-xs"}>
                                                        {damagedBottles} Btls
                                                    </div>
                                                    {itemDamagedVal > 0 && (
                                                        <div className="text-[10px] text-amber-700/80">
                                                            −{formatCurrency(itemDamagedVal)}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="py-3.5 px-2 text-right align-top tabular-nums">
                                                    <div className="font-bold text-teal-700 text-xs">
                                                        {formatPacksAndBottles(acceptedBottles, bpp, true)}
                                                    </div>
                                                    <div className="text-[10px] text-muted-foreground">
                                                        {acceptedBottles} Btls
                                                    </div>
                                                </td>
                                                <td className="py-3.5 px-2 text-right font-semibold tabular-nums align-top whitespace-nowrap text-xs">
                                                    <span className={discountAmount > 0 ? "text-emerald-700" : "text-muted-foreground"}>
                                                        {discountAmount > 0 ? `−${formatCurrency(discountAmount)}` : "₹0.00"}
                                                    </span>
                                                </td>
                                                <td className="py-3.5 px-2 text-right tabular-nums align-top whitespace-nowrap text-xs">
                                                    <div className={itemTaxAmt > 0 ? "font-semibold text-emerald-700" : "text-muted-foreground"}>
                                                        {itemTaxAmt > 0 ? `−${formatCurrency(itemTaxAmt)}` : "₹0.00"}
                                                    </div>
                                                    <div className="text-[10px] text-muted-foreground">
                                                        {taxPercent}%
                                                    </div>
                                                </td>
                                                <td className="py-3.5 px-2 text-right font-medium text-muted-foreground tabular-nums align-top whitespace-nowrap text-xs">
                                                    {formatCurrency(item.invoiceCostPerCase)}
                                                </td>
                                                <td className="py-3.5 px-3 text-right font-black text-foreground tabular-nums align-top whitespace-nowrap text-xs">
                                                    {formatCurrency(item.totalCost)}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* Mobile Card List */}
                        <div className="sm:hidden space-y-3">
                            {transaction.products.map((item, idx) => {
                                const { bpp, receivedBottles, damagedBottles, acceptedBottles, discountAmount, taxPercent, taxAmount: itemTaxAmt } = getProductQuantities(item);
                                return (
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
                                                    ({bpp} BPP)
                                                </span>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/50 text-xs">
                                            <div className="flex justify-between gap-2">
                                                <span className="text-muted-foreground">Received:</span>
                                                <span className="font-semibold text-foreground tabular-nums">
                                                    {formatPacksAndBottles(receivedBottles, bpp, true)}
                                                </span>
                                            </div>
                                            <div className="flex justify-between gap-2">
                                                <span className="text-muted-foreground">Damaged/Ret.:</span>
                                                <span className={damagedBottles > 0 ? "font-bold text-amber-700 tabular-nums" : "text-muted-foreground tabular-nums"}>
                                                    {damagedBottles} Btls
                                                </span>
                                            </div>
                                            <div className="flex justify-between gap-2">
                                                <span className="text-muted-foreground">Accepted:</span>
                                                <span className="font-bold text-teal-700 tabular-nums">
                                                    {formatPacksAndBottles(acceptedBottles, bpp, true)}
                                                </span>
                                            </div>
                                            <div className="flex justify-between gap-2">
                                                <span className="text-muted-foreground">Discount:</span>
                                                <span className={discountAmount > 0 ? "font-semibold text-emerald-700 tabular-nums" : "text-muted-foreground tabular-nums"}>
                                                    {discountAmount > 0 ? `−${formatCurrency(discountAmount)}` : "₹0.00"}
                                                </span>
                                            </div>
                                            <div className="flex justify-between gap-2">
                                                <span className="text-muted-foreground">TAX ({taxPercent}%):</span>
                                                <span className={itemTaxAmt > 0 ? "font-semibold text-emerald-700 tabular-nums" : "text-muted-foreground tabular-nums"}>
                                                    {itemTaxAmt > 0 ? `−${formatCurrency(itemTaxAmt)}` : "₹0.00"}
                                                </span>
                                            </div>
                                            <div className="flex justify-between gap-2">
                                                <span className="text-muted-foreground font-semibold">Net Cost:</span>
                                                <span className="font-black text-foreground tabular-nums">
                                                    {formatCurrency(item.totalCost)}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Footer Totals (Exact 9-row order) */}
                    <div className="p-4 sm:px-6 sm:py-4 bg-muted/30 border-t border-border flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 flex-shrink-0">
                        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
                            <div>
                                <span className="font-medium">Products: </span>
                                <span className="font-bold text-foreground tabular-nums">{transaction.totalProducts}</span>
                            </div>
                            <div>
                                <span className="font-medium">Total Received: </span>
                                <span className="font-semibold text-foreground tabular-nums">{totalReceivedText}</span>
                            </div>
                            <div>
                                <span className="font-medium">Damaged / Returned: </span>
                                <span className={totalDamagedCount > 0 ? "font-bold text-amber-700 tabular-nums" : "font-semibold text-foreground tabular-nums"}>
                                    {totalDamagedCount} Bottles
                                </span>
                            </div>
                            <div>
                                <span className="font-medium">Total Accepted: </span>
                                <span className="font-bold text-teal-600 tabular-nums">{totalAcceptedText}</span>
                            </div>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 bg-card sm:bg-transparent px-3.5 py-2.5 sm:p-0 rounded-xl border sm:border-0 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                <span>
                                    Gross Value: <strong className="text-foreground tabular-nums">{formatCurrency(grossAmount)}</strong>
                                </span>
                                <span>
                                    Damaged Bottles Value:{" "}
                                    <strong className={damagedValue > 0 ? "text-amber-700 tabular-nums" : "text-foreground tabular-nums"}>
                                        −{formatCurrency(damagedValue)}
                                    </strong>
                                </span>
                                <span>
                                    Company Discount:{" "}
                                    <strong className={companyDiscount > 0 ? "text-emerald-700 tabular-nums" : "text-foreground tabular-nums"}>
                                        −{formatCurrency(companyDiscount)}
                                    </strong>
                                </span>
                                <span>
                                    TAX Amount:{" "}
                                    <strong className={taxAmount > 0 ? "text-emerald-700 tabular-nums" : "text-foreground tabular-nums"}>
                                        −{formatCurrency(taxAmount)}
                                    </strong>
                                </span>
                            </div>
                            <div className="flex flex-wrap items-baseline justify-between sm:justify-end gap-2">
                                <span className="text-xs uppercase font-extrabold text-muted-foreground tracking-wider whitespace-nowrap">
                                    Net Restocking Cost:
                                </span>
                                <span className="text-lg sm:text-2xl font-black text-primary tabular-nums whitespace-nowrap">
                                    {formatCurrency(netAmount)}
                                </span>
                            </div>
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
                                <div style={{ fontSize: "13px", fontWeight: 800 }}>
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

                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "10px", tableLayout: "fixed", marginBottom: "16px" }}>
                            <thead>
                                <tr>
                                    <th style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "left", fontWeight: 700, backgroundColor: "#f3f4f6", width: "4%" }}>#</th>
                                    <th style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "left", fontWeight: 700, backgroundColor: "#f3f4f6", width: "24%" }}>Product Details</th>
                                    <th style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", fontWeight: 700, backgroundColor: "#f3f4f6", width: "12%" }}>Received</th>
                                    <th style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", fontWeight: 700, backgroundColor: "#f3f4f6", width: "11%" }}>Damaged / Ret.</th>
                                    <th style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", fontWeight: 700, backgroundColor: "#f3f4f6", width: "12%" }}>Accepted</th>
                                    <th style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", fontWeight: 700, backgroundColor: "#f3f4f6", width: "9%" }}>Discount</th>
                                    <th style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", fontWeight: 700, backgroundColor: "#f3f4f6", width: "9%" }}>TAX</th>
                                    <th style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", fontWeight: 700, backgroundColor: "#f3f4f6", width: "9%" }}>Cost/Case</th>
                                    <th style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", fontWeight: 700, backgroundColor: "#f3f4f6", width: "10%" }}>Net Cost</th>
                                </tr>
                            </thead>
                            <tbody>
                                {transaction.products.map((item, idx) => {
                                    const { bpp, receivedBottles, damagedBottles, acceptedBottles, damagedValue: itemDamagedVal, discountAmount, taxPercent, taxAmount: itemTaxAmt } = getProductQuantities(item);
                                    const metaParts = [
                                        item.packSizeSnapshot,
                                        item.flavourSnapshot,
                                        `${bpp} BPP`,
                                    ].filter(Boolean);
                                    return (
                                        <tr key={idx}>
                                            <td style={{ border: "1px solid #000", padding: "5px 4px", verticalAlign: "top" }}>{idx + 1}</td>
                                            <td style={{ border: "1px solid #000", padding: "5px 4px", verticalAlign: "top", wordBreak: "break-word" }}>
                                                <div style={{ fontWeight: 700 }}>{item.productNameSnapshot}</div>
                                                {metaParts.length > 0 && (
                                                    <div style={{ fontSize: "8.5px", marginTop: "2px" }}>
                                                        {metaParts.join(" · ")}
                                                    </div>
                                                )}
                                            </td>
                                            <td style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", verticalAlign: "top" }}>
                                                <div>{formatPacksAndBottles(receivedBottles, bpp, true)}</div>
                                                <div style={{ fontSize: "8.5px" }}>{receivedBottles} Btls</div>
                                            </td>
                                            <td style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", verticalAlign: "top", fontWeight: damagedBottles > 0 ? 700 : 400 }}>
                                                <div>{damagedBottles} Btls</div>
                                                {itemDamagedVal > 0 && (
                                                    <div style={{ fontSize: "8.5px" }}>−{formatCurrency(itemDamagedVal)}</div>
                                                )}
                                            </td>
                                            <td style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", fontWeight: 700, verticalAlign: "top" }}>
                                                <div>{formatPacksAndBottles(acceptedBottles, bpp, true)}</div>
                                                <div style={{ fontSize: "8.5px", fontWeight: 400 }}>{acceptedBottles} Btls</div>
                                            </td>
                                            <td style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", verticalAlign: "top" }}>
                                                {discountAmount > 0 ? `−${formatCurrency(discountAmount)}` : "₹0.00"}
                                            </td>
                                            <td style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", verticalAlign: "top" }}>
                                                <div>{itemTaxAmt > 0 ? `−${formatCurrency(itemTaxAmt)}` : "₹0.00"}</div>
                                                <div style={{ fontSize: "8.5px" }}>{taxPercent}%</div>
                                            </td>
                                            <td style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", verticalAlign: "top" }}>
                                                {formatCurrency(item.invoiceCostPerCase)}
                                            </td>
                                            <td style={{ border: "1px solid #000", padding: "5px 4px", textAlign: "right", fontWeight: 800, verticalAlign: "top" }}>
                                                {formatCurrency(item.totalCost)}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>

                        <div style={{ borderTop: "2px solid #000", paddingTop: "10px", display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px", fontSize: "12px", breakInside: "avoid", pageBreakInside: "avoid" }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                                <span><strong>Products:</strong> {transaction.totalProducts}</span>
                                <span><strong>Total Received:</strong> {totalReceivedText}</span>
                                <span><strong>Damaged / Returned:</strong> {totalDamagedCount} Bottles</span>
                                <span><strong>Total Accepted:</strong> {totalAcceptedText}</span>
                            </div>
                            <div style={{ textAlign: "right", display: "flex", flexDirection: "column", gap: "4px" }}>
                                <span><strong>Gross Value:</strong> {formatCurrency(grossAmount)}</span>
                                <span><strong>Damaged Bottles Value:</strong> −{formatCurrency(damagedValue)}</span>
                                <span><strong>Company Discount:</strong> −{formatCurrency(companyDiscount)}</span>
                                <span><strong>TAX Amount:</strong> −{formatCurrency(taxAmount)}</span>
                                <span style={{ fontSize: "15px", fontWeight: 900, marginTop: "2px" }}>
                                    Net Restocking Cost: {formatCurrency(netAmount)}
                                </span>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}
        </>
    );
}
