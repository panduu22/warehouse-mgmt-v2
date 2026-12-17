"use client";

import { useRef, useState } from "react";
import { Upload, Loader2, CheckCircle, AlertCircle, X, FileSpreadsheet, AlertTriangle, Layers } from "lucide-react";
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
    detectedSheets?: DetectedSheetInfo[];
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
    const [pendingFile, setPendingFile] = useState<File | null>(null);
    const [loadingPreview, setLoadingPreview] = useState(false);
    const [importing, setImporting] = useState(false);
    const [preview, setPreview] = useState<PreviewResponse | null>(null);
    const [confirmMultiSheet, setConfirmMultiSheet] = useState(false);
    const [result, setResult] = useState<ImportResult | null>(null);
    const [error, setError] = useState<string | null>(null);
    const router = useRouter();

    async function fetchPreview(file: File, selectedSheets?: string[]) {
        setLoadingPreview(true);
        setError(null);
        try {
            const form = new FormData();
            form.append("file", file);
            form.append("mode", "preview");
            if (selectedSheets && selectedSheets.length > 0) {
                form.append("selectedSheets", JSON.stringify(selectedSheets));
            }

            const res = await fetch("/api/products/import", {
                method: "POST",
                body: form,
            });
            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.error || "Failed to parse Excel file");
            }

            setPreview(data);
        } catch (err: any) {
            setError(err.message || "Failed to read Excel file");
            setPendingFile(null);
            setPreview(null);
        } finally {
            setLoadingPreview(false);
        }
    }

    async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;

        setResult(null);
        setPreview(null);
        setConfirmMultiSheet(false);
        setPendingFile(file);
        await fetchPreview(file);
        if (fileInputRef.current) fileInputRef.current.value = "";
    }

    async function handleSheetChange(sheetSelection: string[] | "ALL") {
        if (!pendingFile || !preview) return;
        if (sheetSelection === "ALL") {
            setConfirmMultiSheet(true);
            await fetchPreview(pendingFile, preview.allStockSheetNames);
        } else {
            setConfirmMultiSheet(false);
            await fetchPreview(pendingFile, sheetSelection);
        }
    }

    async function handleConfirmImport() {
        if (!pendingFile || !preview) return;

        setImporting(true);
        setError(null);

        try {
            const form = new FormData();
            form.append("file", pendingFile);
            form.append("mode", "import");
            form.append("selectedSheets", JSON.stringify(preview.selectedSheetNames));
            form.append("confirmMultiSheet", confirmMultiSheet ? "true" : "false");

            const res = await fetch("/api/products/import", {
                method: "POST",
                body: form,
            });
            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.error || "Import failed");
            }

            setPreview(null);
            setPendingFile(null);
            setConfirmMultiSheet(false);
            setResult(data);
            router.refresh();
        } catch (err: any) {
            setError(err.message || "Failed to import file");
        } finally {
            setImporting(false);
        }
    }

    function closePreview() {
        if (importing) return;
        setPreview(null);
        setPendingFile(null);
        setConfirmMultiSheet(false);
    }

    const activeDetectedSheets = preview
        ? preview.detectedSheets.filter((s) => preview.selectedSheetNames.includes(s.sheetName))
        : [];
    const isMultiSheetSelected = (preview?.selectedSheetNames.length ?? 0) > 1;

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
                disabled={loadingPreview || importing}
                className="flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white text-sm font-medium text-gray-700 hover:border-ruby-400 hover:text-ruby-700 hover:bg-ruby-50 transition-colors shadow-sm disabled:opacity-50"
                title="Upload Excel / CSV file to preview and import stock"
            >
                {loadingPreview ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                    <Upload className="w-4 h-4" />
                )}
                {loadingPreview ? "Reading Excel..." : "Upload Excel"}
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

            {/* Detailed Import Report Modal */}
            {result && (
                <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-card border border-border rounded-2xl shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
                        <div className="px-6 py-4 border-b border-border flex items-center justify-between">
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

                        <div className="p-6 overflow-y-auto space-y-5">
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

                        <div className="px-6 py-4 border-t border-border bg-muted/20 flex justify-end">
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

            {/* Import Preview Modal */}
            {preview && (
                <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-card border border-border rounded-2xl shadow-xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden">
                        <div className="px-6 py-4 border-b border-border flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <FileSpreadsheet className="w-5 h-5 text-primary" />
                                <div>
                                    <h3 className="text-lg font-bold text-foreground">Excel Import Preview</h3>
                                    <p className="text-xs text-muted-foreground">
                                        {pendingFile?.name} · {preview.totalSheetsInWorkbook} worksheet(s) in file ({preview.allStockSheetNames.length} populated with stock)
                                    </p>
                                </div>
                            </div>
                            <button onClick={closePreview} disabled={importing} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground">
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="p-6 overflow-y-auto space-y-5">
                            {/* Multi-Sheet Safeguard & Selector */}
                            {preview.requiresSheetSelection && (
                                <div className="border border-amber-300 bg-amber-50/70 rounded-xl p-4 space-y-3">
                                    <div className="flex items-start gap-2.5">
                                        <Layers className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                                        <div className="text-xs space-y-1">
                                            <p className="font-bold text-amber-900">
                                                Multiple stock worksheets detected ({preview.allStockSheetNames.length} sheets with {preview.multiSheetOverlap.uniqueProductCount} unique products).
                                            </p>
                                            <p className="text-amber-800">
                                                {preview.multiSheetOverlap.hasRepeatedProducts
                                                    ? `These worksheets contain ${preview.multiSheetOverlap.repeatedProductCount} repeated product(s) with different stock quantities across snapshots. Select the intended worksheet below (defaulting to the latest sheet "${preview.allStockSheetNames[preview.allStockSheetNames.length - 1]}") so older snapshots do not overwrite newer stock.`
                                                    : "Select which worksheet to import."}
                                            </p>
                                            {preview.multiSheetOverlap.sampleDifferences.length > 0 && (
                                                <div className="text-[11px] text-amber-900/90 pt-1">
                                                    <span className="font-semibold">Sample quantity differences:</span>{" "}
                                                    {preview.multiSheetOverlap.sampleDifferences.slice(0, 2).map((d, idx) => (
                                                        <span key={d.name}>
                                                            {idx > 0 ? " | " : ""}
                                                            <strong>{d.name}</strong>:{" "}
                                                            {d.quantitiesBySheet.slice(-3).map((q) => `Sheet ${q.sheetName}=${q.quantity}`).join(", ")}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap gap-1.5">
                                        {preview.allStockSheetNames.map((sName) => {
                                            const active =
                                                !isMultiSheetSelected && preview.selectedSheetNames[0] === sName;
                                            return (
                                                <button
                                                    key={sName}
                                                    type="button"
                                                    disabled={loadingPreview || importing}
                                                    onClick={() => handleSheetChange([sName])}
                                                    className={
                                                        active
                                                            ? "px-3 py-1 rounded-lg bg-primary text-primary-foreground text-xs font-bold shadow-xs"
                                                            : "px-3 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 text-xs font-semibold hover:bg-amber-100"
                                                    }
                                                >
                                                    Sheet {sName}
                                                </button>
                                            );
                                        })}
                                        <button
                                            type="button"
                                            disabled={loadingPreview || importing}
                                            onClick={() => handleSheetChange("ALL")}
                                            className={
                                                isMultiSheetSelected
                                                    ? "px-3 py-1 rounded-lg bg-amber-700 text-white text-xs font-bold shadow-xs"
                                                    : "px-3 py-1 rounded-lg bg-white border border-amber-400 text-amber-900 text-xs font-semibold hover:bg-amber-100"
                                            }
                                        >
                                            All {preview.allStockSheetNames.length} Sheets (Confirm Multi-Sheet)
                                        </button>
                                    </div>
                                </div>
                            )}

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

                            {/* Detected Worksheets & Column Mappings */}
                            <div className="space-y-3">
                                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                    Selected Worksheet Mapping ({activeDetectedSheets.map((s) => s.sheetName).join(", ")})
                                </h4>
                                <div className="space-y-2.5">
                                    {activeDetectedSheets.map((sheet) => (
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
                                {preview.ignoredSheets.length > 0 && (
                                    <p className="text-xs text-muted-foreground">
                                        Ignored empty/non-stock sheets ({preview.ignoredSheets.length}): {preview.ignoredSheets.slice(0, 6).map((s) => s.sheetName).join(", ")}
                                        {preview.ignoredSheets.length > 6 ? ` +${preview.ignoredSheets.length - 6} more` : ""}
                                    </p>
                                )}
                            </div>

                            {/* Invalid / Duplicate Rows */}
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

                            {/* Valid Rows Preview Table */}
                            {preview.previewRows.length > 0 && (
                                <div className="space-y-2">
                                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                        Valid Product Rows ({preview.previewRows.length})
                                    </h4>
                                    <div className="border border-border rounded-xl overflow-x-auto max-h-60 overflow-y-auto">
                                        <table className="w-full text-left text-xs min-w-[780px]">
                                            <thead className="bg-muted/60 text-muted-foreground sticky top-0">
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
                        </div>

                        <div className="px-6 py-4 border-t border-border bg-muted/20 flex items-center justify-end gap-3">
                            <button
                                onClick={closePreview}
                                disabled={importing}
                                className="px-4 py-2 rounded-xl border border-border bg-card text-sm font-semibold hover:bg-muted disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleConfirmImport}
                                disabled={importing || loadingPreview || preview.summary.validRows === 0}
                                className="px-5 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-bold hover:bg-primary/90 flex items-center gap-2 disabled:opacity-50"
                            >
                                {importing && <Loader2 className="w-4 h-4 animate-spin" />}
                                {importing
                                    ? "Importing..."
                                    : `Confirm Import (${preview.summary.validRows} Products from ${isMultiSheetSelected ? `${preview.selectedSheetNames.length} Sheets` : `Sheet ${preview.selectedSheetNames[0]}`})`}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Column guide hint */}
            <p className="text-xs text-gray-400 leading-relaxed">
                Supported columns: <span className="font-medium text-gray-500">Pack, Flavour, Bottles/Pack, Invoice Cost, Invoice Amount, MRP (Base), Sale Price, Sales Amount, Total PC / Quantity</span>
            </p>
        </div>
    );
}
