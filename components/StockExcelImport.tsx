"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Upload, Loader2, CheckCircle, AlertCircle, X, FileSpreadsheet, AlertTriangle, Layers, ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";

interface ColumnMapping {
    columnIndex: number;
    columnLetter?: string;
    excelHeader: string;
    standardField: string;
    note?: string;
}

interface DetectedSheetInfo {
    sheetName: string;
    headerRowNumber: number;
    columnMappings: ColumnMapping[];
    ambiguousMappings?: string[];
    totalDataRows: number;
    validCount: number;
    invalidCount: number;
    duplicateCount: number;
}

interface SkippedRowDetail {
    rowNumber: number;
    sheetName: string;
    productLabel: string;
    reason: string;
    kind: "invalid" | "duplicate";
}

interface PreviewRow {
    rowNumber: number;
    sheetName: string;
    pack: string;
    flavour: string;
    name: string;
    bottlesPerPack: number;
    invoiceCost: number;
    invoiceAmount: number;
    mrp: number;
    salePrice: number;
    salesAmount: number;
    quantity: number;
    action: "ADD" | "UPDATE";
}

interface MultiSheetOverlapInfo {
    hasRepeatedProducts: boolean;
    uniqueProductCount: number;
    totalRowsAcrossSheets: number;
    repeatedProductCount: number;
    sampleDifferences: {
        name: string;
        quantitiesBySheet: { sheetName: string; quantity: number }[];
    }[];
}

interface InspectResponse {
    totalSheetsInWorkbook: number;
    requiresSheetSelection: boolean;
    defaultSheetName: string;
    allStockSheetNames: string[];
    multiSheetOverlap: MultiSheetOverlapInfo;
    detectedSheets: DetectedSheetInfo[];
    ignoredSheets: { sheetName: string; reason: string }[];
}

interface PreviewResponse {
    totalSheetsInWorkbook: number;
    requiresSheetSelection: boolean;
    allStockSheetNames: string[];
    selectedSheetNames: string[];
    multiSheetOverlap: MultiSheetOverlapInfo;
    detectedSheets: DetectedSheetInfo[];
    ignoredSheets: { sheetName: string; reason: string }[];
    summary: {
        totalRowsDetected: number;
        uniqueProductCount: number;
        validRows: number;
        addCount: number;
        updateCount: number;
        duplicateCount: number;
        skippedCount: number;
        summaryRowsIgnored: number;
    };
    previewRows: PreviewRow[];
    skippedRows: SkippedRowDetail[];
}

interface ImportResult {
    selectedSheetNames?: string[];
    totalRowsDetected: number;
    created: number;
    updated: number;
    duplicates: number;
    skipped: number;
    skippedDetails: SkippedRowDetail[];
    errors: string[];
}

const FIELD_LABELS: Record<string, string> = {
    pack: "Pack",
    flavour: "Flavour",
    productName: "Product Name",
    bottlesPerPack: "Bottles/Pack",
    invoiceCost: "Invoice Cost",
    invoiceAmount: "Invoice Amount",
    mrp: "MRP (Base)",
    salePrice: "Sale Price",
    salesAmount: "Sales Amount",
    quantity: "Quantity",
};

export default function StockExcelImport() {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [mounted, setMounted] = useState(false);
    const [pendingFile, setPendingFile] = useState<File | null>(null);
    const [loadingInspect, setLoadingInspect] = useState(false);
    const [loadingPreview, setLoadingPreview] = useState(false);
    const [importing, setImporting] = useState(false);

    // Step 1: Worksheet selection state (for multi-sheet workbooks)
    const [inspectData, setInspectData] = useState<InspectResponse | null>(null);
    const [selectedSheet, setSelectedSheet] = useState<string>("");
    const [importAllMode, setImportAllMode] = useState(false);

    // Step 2: Preview state
    const [preview, setPreview] = useState<PreviewResponse | null>(null);
    const [multiSheetConfirmed, setMultiSheetConfirmed] = useState(false);

    // Step 3: Final import report state
    const [result, setResult] = useState<ImportResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const router = useRouter();

    useEffect(() => {
        setMounted(true);
    }, []);

    async function fetchPreview(file: File, selectedSheets: string[]) {
        setLoadingPreview(true);
        setError(null);
        setMultiSheetConfirmed(false);
        try {
            const form = new FormData();
            form.append("file", file);
            form.append("mode", "preview");
            form.append("selectedSheets", JSON.stringify(selectedSheets));

            const res = await fetch("/api/products/import", {
                method: "POST",
                body: form,
            });
            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.error || "Failed to preview Excel worksheet");
            }

            setPreview(data);
        } catch (err: any) {
            setError(err.message || "Failed to preview Excel file");
        } finally {
            setLoadingPreview(false);
        }
    }

    async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;

        setResult(null);
        setError(null);
        setPreview(null);
        setInspectData(null);
        setImportAllMode(false);
        setMultiSheetConfirmed(false);
        setPendingFile(file);
        setLoadingInspect(true);

        try {
            const form = new FormData();
            form.append("file", file);
            form.append("mode", "inspect");

            const res = await fetch("/api/products/import", {
                method: "POST",
                body: form,
            });
            const data: InspectResponse & { error?: string } = await res.json();

            if (!res.ok) {
                throw new Error(data.error || "Failed to parse Excel file");
            }

            if (data.requiresSheetSelection) {
                setInspectData(data);
                setSelectedSheet(data.defaultSheetName);
                setImportAllMode(false);
            } else {
                // Single populated worksheet → go directly to Preview
                await fetchPreview(file, data.allStockSheetNames);
            }
        } catch (err: any) {
            setError(err.message || "Failed to read Excel file");
            setPendingFile(null);
        } finally {
            setLoadingInspect(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    }

    async function handlePreviewSelected() {
        if (!pendingFile || !inspectData) return;
        const sheets = importAllMode ? inspectData.allStockSheetNames : [selectedSheet];
        await fetchPreview(pendingFile, sheets);
    }

    async function handleConfirmImport() {
        if (!pendingFile || !preview) return;
        const isMulti = preview.selectedSheetNames.length > 1;
        if (isMulti && !multiSheetConfirmed) return;

        setImporting(true);
        setError(null);

        try {
            const form = new FormData();
            form.append("file", pendingFile);
            form.append("mode", "import");
            form.append("selectedSheets", JSON.stringify(preview.selectedSheetNames));
            form.append("confirmMultiSheet", isMulti && multiSheetConfirmed ? "true" : "false");

            const res = await fetch("/api/products/import", {
                method: "POST",
                body: form,
            });
            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.error || "Import failed");
            }

            setPreview(null);
            setInspectData(null);
            setPendingFile(null);
            setImportAllMode(false);
            setMultiSheetConfirmed(false);
            setResult(data);
            router.refresh();
        } catch (err: any) {
            setError(err.message || "Failed to import file");
        } finally {
            setImporting(false);
        }
    }

    function resetWorkflow() {
        if (importing || loadingPreview || loadingInspect) return;
        setInspectData(null);
        setPreview(null);
        setPendingFile(null);
        setImportAllMode(false);
        setMultiSheetConfirmed(false);
    }

    const defaultSheetInfo = inspectData?.detectedSheets.find(
        (s) => s.sheetName === inspectData.defaultSheetName
    );
    const activeDetectedSheets = preview
        ? preview.detectedSheets.filter((s) => preview.selectedSheetNames.includes(s.sheetName))
        : [];
    const isMultiSheetPreview = (preview?.selectedSheetNames.length ?? 0) > 1;

    const modals = (
        <>
            {/* Step 1: Select Stock Worksheet Modal */}
            {inspectData && !preview && (
                <div className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center p-4 overflow-hidden">
                    <div className="bg-white dark:bg-slate-900 border border-border rounded-2xl shadow-2xl max-w-xl w-[calc(100%-2rem)] sm:w-full max-h-[calc(100dvh-2rem)] flex flex-col min-h-0 overflow-hidden">
                        <div className="shrink-0 bg-white dark:bg-slate-900 px-6 py-4 border-b border-border flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <Layers className="w-5 h-5 text-primary" />
                                <div>
                                    <h3 className="text-lg font-bold text-foreground">Select Stock Worksheet</h3>
                                    <p className="text-xs text-muted-foreground">{pendingFile?.name}</p>
                                </div>
                            </div>
                            <button onClick={resetWorkflow} disabled={loadingPreview} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="flex-1 min-h-0 p-6 overflow-y-auto space-y-5 bg-white dark:bg-slate-900">
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 font-semibold">
                                Latest populated worksheet selected: Sheet {inspectData.defaultSheetName} ({defaultSheetInfo?.validCount ?? 0} products).
                            </div>

                            {inspectData.multiSheetOverlap.hasRepeatedProducts && (
                                <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 space-y-1">
                                    <p className="font-bold">
                                        {inspectData.detectedSheets.length} populated stock worksheets detected ({inspectData.ignoredSheets.length} empty worksheets ignored).
                                    </p>
                                    <p>
                                        These worksheets represent stock snapshots with {inspectData.multiSheetOverlap.repeatedProductCount} repeated products. Choose the worksheet you want to preview before importing.
                                    </p>
                                </div>
                            )}

                            {/* Single Worksheet Dropdown + Selectable List */}
                            <div className="space-y-2.5">
                                <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                                    Populated Worksheets ({inspectData.detectedSheets.length})
                                </label>
                                <select
                                    value={importAllMode ? "__ALL__" : selectedSheet}
                                    onChange={(e) => {
                                        if (e.target.value === "__ALL__") {
                                            setImportAllMode(true);
                                        } else {
                                            setImportAllMode(false);
                                            setSelectedSheet(e.target.value);
                                        }
                                    }}
                                    className="w-full h-10 px-3 rounded-xl border border-border bg-background text-sm font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                                >
                                    {inspectData.detectedSheets.map((s) => (
                                        <option key={s.sheetName} value={s.sheetName}>
                                            Sheet {s.sheetName} — {s.validCount} products
                                            {s.sheetName === inspectData.defaultSheetName ? " (Latest)" : ""}
                                        </option>
                                    ))}
                                    <option value="__ALL__">
                                        Import all populated worksheets ({inspectData.detectedSheets.length} sheets)
                                    </option>
                                </select>

                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                                    {inspectData.detectedSheets.map((s) => {
                                        const isSelected = !importAllMode && selectedSheet === s.sheetName;
                                        return (
                                            <button
                                                key={s.sheetName}
                                                type="button"
                                                onClick={() => {
                                                    setImportAllMode(false);
                                                    setSelectedSheet(s.sheetName);
                                                }}
                                                className={
                                                    isSelected
                                                        ? "px-3 py-2 rounded-xl border border-primary bg-primary/10 text-primary text-xs font-bold text-left"
                                                        : "px-3 py-2 rounded-xl border border-border bg-background hover:bg-muted/50 text-foreground text-xs font-medium text-left"
                                                }
                                            >
                                                <div>Sheet {s.sheetName}</div>
                                                <div className="text-[11px] text-muted-foreground">{s.validCount} products</div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Separate Multi-Sheet Option */}
                            <div className="border-t border-border pt-4">
                                <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                                    <input
                                        type="checkbox"
                                        checked={importAllMode}
                                        onChange={(e) => setImportAllMode(e.target.checked)}
                                        className="mt-0.5 rounded border-border"
                                    />
                                    <span className="space-y-1">
                                        <span className="font-bold text-foreground block">Import all populated worksheets</span>
                                        <span className="text-muted-foreground block">
                                            Historical worksheets contain repeated products with different quantities. Importing multiple snapshots can cause unwanted stock updates and requires explicit confirmation on the next step.
                                        </span>
                                    </span>
                                </label>
                            </div>
                        </div>

                        <div className="shrink-0 px-6 py-4 border-t border-border bg-slate-50 dark:bg-slate-800 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3">
                            <button
                                type="button"
                                onClick={resetWorkflow}
                                disabled={loadingPreview}
                                className="px-4 py-2 rounded-xl border border-border bg-card text-sm font-semibold hover:bg-muted disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handlePreviewSelected}
                                disabled={loadingPreview || (!importAllMode && !selectedSheet)}
                                className="px-5 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 flex items-center gap-2 disabled:opacity-50"
                            >
                                {loadingPreview && <Loader2 className="w-4 h-4 animate-spin" />}
                                {loadingPreview ? "Loading Preview..." : "Preview"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Step 2: Import Preview Modal */}
            {preview && (
                <div className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center p-4 overflow-hidden">
                    <div className="bg-white dark:bg-slate-900 border border-border rounded-2xl shadow-2xl max-w-5xl w-[calc(100%-2rem)] sm:w-full max-h-[calc(100dvh-2rem)] flex flex-col min-h-0 overflow-hidden">
                        <div className="shrink-0 bg-white dark:bg-slate-900 px-6 py-4 border-b border-border flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <FileSpreadsheet className="w-5 h-5 text-primary" />
                                <div>
                                    <h3 className="text-lg font-bold text-foreground">
                                        Import Preview — {isMultiSheetPreview ? `${preview.selectedSheetNames.length} Worksheets` : `Sheet ${preview.selectedSheetNames[0]}`}
                                    </h3>
                                    <p className="text-xs text-muted-foreground">
                                        {pendingFile?.name} · Read-only preview (no database changes yet)
                                    </p>
                                </div>
                            </div>
                            <button onClick={resetWorkflow} disabled={importing} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="flex-1 min-h-0 p-6 overflow-y-auto space-y-5 bg-white dark:bg-slate-900">
                            {/* Summary Stats */}
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                                <div className="bg-muted/40 border border-border rounded-xl p-3 text-center">
                                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Detected Rows</p>
                                    <p className="text-xl font-black text-foreground mt-0.5">{preview.summary.totalRowsDetected}</p>
                                </div>
                                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
                                    <p className="text-[10px] font-bold uppercase text-emerald-700">New (Add)</p>
                                    <p className="text-xl font-black text-emerald-700 mt-0.5">{preview.summary.addCount}</p>
                                </div>
                                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-center">
                                    <p className="text-[10px] font-bold uppercase text-blue-700">Existing (Update)</p>
                                    <p className="text-xl font-black text-blue-700 mt-0.5">{preview.summary.updateCount}</p>
                                </div>
                                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-center">
                                    <p className="text-[10px] font-bold uppercase text-amber-700">Duplicates</p>
                                    <p className="text-xl font-black text-amber-700 mt-0.5">{preview.summary.duplicateCount}</p>
                                </div>
                                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-center">
                                    <p className="text-[10px] font-bold uppercase text-rose-700">Invalid / Skipped</p>
                                    <p className="text-xl font-black text-rose-700 mt-0.5">{preview.summary.skippedCount}</p>
                                </div>
                            </div>

                            {/* Column Mappings */}
                            <div className="space-y-2.5">
                                {activeDetectedSheets.slice(0, 2).map((sheet) => (
                                    <div key={sheet.sheetName} className="border border-border rounded-xl p-3.5 bg-muted/20 space-y-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                            <span className="font-bold text-foreground">
                                                Sheet {sheet.sheetName} <span className="text-muted-foreground font-normal">(Header row #{sheet.headerRowNumber})</span>
                                            </span>
                                            <span className="text-muted-foreground">
                                                {sheet.validCount} valid · {sheet.invalidCount} invalid · {sheet.duplicateCount} duplicate
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {sheet.columnMappings.map((m) => (
                                                <span
                                                    key={`${sheet.sheetName}-${m.columnIndex}`}
                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-background border border-border text-[11px]"
                                                >
                                                    <span className="text-muted-foreground">{m.excelHeader}</span>
                                                    <span className="text-primary font-bold">→ {FIELD_LABELS[m.standardField] || m.standardField}</span>
                                                </span>
                                            ))}
                                        </div>
                                        {sheet.ambiguousMappings && sheet.ambiguousMappings.length > 0 && (
                                            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 space-y-0.5">
                                                {sheet.ambiguousMappings.map((msg, i) => (
                                                    <div key={i}>• {msg}</div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>

                            {/* Skipped / Duplicate Rows */}
                            {preview.skippedRows.length > 0 && (
                                <div className="space-y-2">
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-rose-600 flex items-center gap-1.5">
                                        <AlertTriangle className="w-4 h-4" />
                                        Rows That Will Be Skipped ({preview.skippedRows.length})
                                    </h4>
                                    <div className="border border-rose-200 bg-rose-50/40 rounded-xl divide-y divide-rose-200/70 max-h-40 overflow-y-auto text-xs">
                                        {preview.skippedRows.map((s, idx) => (
                                            <div key={idx} className="px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                                                <div className="font-semibold text-foreground">
                                                    <span className="text-muted-foreground">Sheet {s.sheetName} · Row {s.rowNumber}:</span> {s.productLabel}
                                                </div>
                                                <span className="text-rose-700 font-medium">{s.reason}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Sample / Valid Rows Preview Table */}
                            {preview.previewRows.length > 0 && (
                                <div className="space-y-2">
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                        Valid Product Rows ({preview.previewRows.length})
                                    </h4>
                                    <div className="border border-border rounded-xl overflow-x-auto max-h-60 overflow-y-auto">
                                        <table className="w-full text-left text-xs min-w-[780px]">
                                            <thead className="bg-slate-100 dark:bg-slate-800 text-muted-foreground sticky top-0 z-10">
                                                <tr>
                                                    <th className="px-3 py-2 font-bold">Action</th>
                                                    <th className="px-3 py-2 font-bold">Pack</th>
                                                    <th className="px-3 py-2 font-bold">Flavour</th>
                                                    <th className="px-3 py-2 text-right font-bold">BPP</th>
                                                    <th className="px-3 py-2 text-right font-bold">Inv Cost</th>
                                                    <th className="px-3 py-2 text-right font-bold">Inv Amt</th>
                                                    <th className="px-3 py-2 text-right font-bold">MRP</th>
                                                    <th className="px-3 py-2 text-right font-bold">Sale Price</th>
                                                    <th className="px-3 py-2 text-right font-bold">Sales Amt</th>
                                                    <th className="px-3 py-2 text-right font-bold">Total PC</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-border">
                                                {preview.previewRows.map((r, i) => (
                                                    <tr key={`${r.sheetName}-${r.rowNumber}-${i}`} className="hover:bg-muted/30">
                                                        <td className="px-3 py-2">
                                                            <span className={r.action === "ADD" ? "badge badge-green" : "badge badge-amber"}>
                                                                {r.action}
                                                            </span>
                                                        </td>
                                                        <td className="px-3 py-2 font-medium text-foreground">{r.pack}</td>
                                                        <td className="px-3 py-2 font-medium text-foreground">{r.flavour}</td>
                                                        <td className="px-3 py-2 text-right">{r.bottlesPerPack}</td>
                                                        <td className="px-3 py-2 text-right">₹{r.invoiceCost.toLocaleString("en-IN")}</td>
                                                        <td className="px-3 py-2 text-right text-muted-foreground">₹{r.invoiceAmount.toLocaleString("en-IN")}</td>
                                                        <td className="px-3 py-2 text-right">₹{r.mrp.toLocaleString("en-IN")}</td>
                                                        <td className="px-3 py-2 text-right font-semibold">₹{r.salePrice.toLocaleString("en-IN")}</td>
                                                        <td className="px-3 py-2 text-right text-muted-foreground">₹{r.salesAmount.toLocaleString("en-IN")}</td>
                                                        <td className="px-3 py-2 text-right font-bold">{r.quantity}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            {/* Explicit Second Confirmation for Multi-Sheet Import */}
                            {isMultiSheetPreview && (
                                <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-amber-300 bg-amber-50/70 cursor-pointer text-xs text-amber-950">
                                    <input
                                        type="checkbox"
                                        checked={multiSheetConfirmed}
                                        onChange={(e) => setMultiSheetConfirmed(e.target.checked)}
                                        className="mt-0.5 rounded border-amber-400"
                                    />
                                    <span>
                                        <strong>Confirm Multi-Sheet Import:</strong> I understand that these {preview.selectedSheetNames.length} worksheets contain repeated products across historical snapshots and want to proceed with importing them.
                                    </span>
                                </label>
                            )}
                        </div>

                        <div className="shrink-0 px-6 py-4 border-t border-border bg-slate-50 dark:bg-slate-800 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
                            <div>
                                {inspectData && (
                                    <button
                                        type="button"
                                        onClick={() => setPreview(null)}
                                        disabled={importing}
                                        className="px-3.5 py-2 rounded-xl border border-border bg-card text-sm font-semibold hover:bg-muted inline-flex items-center gap-1.5 disabled:opacity-50"
                                    >
                                        <ArrowLeft className="w-4 h-4" /> Change Worksheet
                                    </button>
                                )}
                            </div>
                            <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-3">
                                <button
                                    type="button"
                                    onClick={resetWorkflow}
                                    disabled={importing}
                                    className="px-4 py-2 rounded-xl border border-border bg-card text-sm font-semibold hover:bg-muted disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleConfirmImport}
                                    disabled={
                                        importing ||
                                        preview.summary.validRows === 0 ||
                                        (isMultiSheetPreview && !multiSheetConfirmed)
                                    }
                                    className="px-5 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 flex items-center gap-2 disabled:opacity-50"
                                >
                                    {importing && <Loader2 className="w-4 h-4 animate-spin" />}
                                    {importing
                                        ? "Importing..."
                                        : `Import (${preview.summary.validRows} Products)`}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Step 3: Detailed Import Report Modal */}
            {result && (
                <div className="fixed inset-0 z-[9999] bg-black/60 flex items-center justify-center p-4 overflow-hidden">
                    <div className="bg-white dark:bg-slate-900 border border-border rounded-2xl shadow-2xl max-w-2xl w-[calc(100%-2rem)] sm:w-full max-h-[calc(100dvh-2rem)] flex flex-col min-h-0 overflow-hidden">
                        <div className="shrink-0 bg-white dark:bg-slate-900 px-6 py-4 border-b border-border flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <CheckCircle className="w-5 h-5 text-emerald-600" />
                                <div>
                                    <h3 className="text-lg font-bold text-foreground">Stock Import Report</h3>
                                    {result.selectedSheetNames && (
                                        <p className="text-xs text-muted-foreground">
                                            Imported from worksheet(s): {result.selectedSheetNames.join(", ")}
                                        </p>
                                    )}
                                </div>
                            </div>
                            <button onClick={() => setResult(null)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="flex-1 min-h-0 p-6 overflow-y-auto space-y-5 bg-white dark:bg-slate-900">
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                                <div className="bg-muted/40 border border-border rounded-xl p-3 text-center">
                                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Detected</p>
                                    <p className="text-xl font-black text-foreground mt-0.5">{result.totalRowsDetected}</p>
                                </div>
                                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-center">
                                    <p className="text-[10px] font-bold uppercase text-emerald-700">Added</p>
                                    <p className="text-xl font-black text-emerald-700 mt-0.5">{result.created}</p>
                                </div>
                                <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-center">
                                    <p className="text-[10px] font-bold uppercase text-blue-700">Updated</p>
                                    <p className="text-xl font-black text-blue-700 mt-0.5">{result.updated}</p>
                                </div>
                                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-center">
                                    <p className="text-[10px] font-bold uppercase text-amber-700">Duplicates</p>
                                    <p className="text-xl font-black text-amber-700 mt-0.5">{result.duplicates}</p>
                                </div>
                                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-center">
                                    <p className="text-[10px] font-bold uppercase text-rose-700">Skipped</p>
                                    <p className="text-xl font-black text-rose-700 mt-0.5">{result.skipped}</p>
                                </div>
                            </div>

                            {result.skippedDetails && result.skippedDetails.length > 0 && (
                                <div className="space-y-2">
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-rose-600 flex items-center gap-1.5">
                                        <AlertTriangle className="w-4 h-4" />
                                        Skipped Rows ({result.skippedDetails.length})
                                    </h4>
                                    <div className="border border-rose-200 bg-rose-50/40 rounded-xl divide-y divide-rose-200/70 max-h-60 overflow-y-auto text-xs">
                                        {result.skippedDetails.map((s, idx) => (
                                            <div key={idx} className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                                                <div className="font-semibold text-foreground">
                                                    <span className="text-muted-foreground">Sheet {s.sheetName} · Row {s.rowNumber}:</span> {s.productLabel}
                                                </div>
                                                <span className="text-rose-700 font-medium">{s.reason}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="shrink-0 px-6 py-4 border-t border-border bg-slate-50 dark:bg-slate-800 flex justify-end">
                            <button
                                onClick={() => setResult(null)}
                                className="px-5 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90"
                            >
                                Done
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );

    return (
        <div className="flex flex-col gap-2">
            {/* Hidden file input */}
            <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={handleFileSelect}
            />

            {/* Upload button */}
            <button
                onClick={() => fileInputRef.current?.click()}
                disabled={loadingInspect || loadingPreview || importing}
                className="flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-sm font-medium text-gray-700 hover:border-ruby-400 hover:text-ruby-700 hover:bg-ruby-50 transition-colors shadow-sm disabled:opacity-50"
                title="Upload Excel / CSV file to select worksheet and import stock"
            >
                {loadingInspect || loadingPreview ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                    <Upload className="w-4 h-4" />
                )}
                {loadingInspect ? "Inspecting..." : loadingPreview ? "Loading Preview..." : "Upload Excel"}
            </button>

            {/* Error toast */}
            {error && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 max-w-sm">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span className="flex-1">{error}</span>
                    <button onClick={() => setError(null)} className="shrink-0 hover:opacity-60">
                        <X className="w-3.5 h-3.5" />
                    </button>
                </div>
            )}

            {/* Portal modals to document.body so parent backdrop-blur/transforms never clip fixed overlays */}
            {mounted ? createPortal(modals, document.body) : null}

            {/* Column guide hint */}
            <p className="text-xs text-gray-400 leading-relaxed">
                Supported columns: <span className="font-medium text-gray-500">Pack, Flavour, Bottles/Pack, Invoice Cost, Invoice Amount, MRP (Base), Sale Price, Sales Amount, Total PC / Quantity</span>
            </p>
        </div>
    );
}
