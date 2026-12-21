"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useWarehouse } from "@/components/WarehouseContext";
import { validateInvoiceDetails } from "@/lib/invoiceDetailsValidation";
import {
    Building2,
    CheckCircle2,
    FileText,
    Loader2,
    Lock,
    Pencil,
    Phone,
    Save,
    ShieldAlert,
} from "lucide-react";
import clsx from "clsx";

interface InvoiceDetailsResponse {
    warehouseId: string;
    warehouseName: string;
    address: string;
    gstNo: string;
    phone: string;
    invoiceDetailsLocked: boolean;
    invoiceDetailsSavedAt: string | null;
    canInitialSetup: boolean;
    canEdit: boolean;
}

export default function WarehouseInvoiceDetailsPage() {
    const { data: session } = useSession();
    const { activeWarehouse, warehouses } = useWarehouse();
    const userRole: string = (session?.user as any)?.role ?? "STAFF";
    const isSuperAdmin = userRole === "SUPER_ADMIN";

    const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>("");
    const [details, setDetails] = useState<InvoiceDetailsResponse | null>(null);
    const [gstNo, setGstNo] = useState("");
    const [phone, setPhone] = useState("");
    const [isEditingSuperAdmin, setIsEditingSuperAdmin] = useState(false);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    useEffect(() => {
        if (activeWarehouse?.id && !selectedWarehouseId) {
            setSelectedWarehouseId(activeWarehouse.id);
        }
    }, [activeWarehouse?.id, selectedWarehouseId]);

    const effectiveWarehouseId = isSuperAdmin
        ? selectedWarehouseId || activeWarehouse?.id || ""
        : activeWarehouse?.id || "";

    const fetchDetails = useCallback(async (whId: string) => {
        if (!whId) return;
        setLoading(true);
        setError("");
        setSuccess("");
        try {
            const res = await fetch(`/api/warehouses/${encodeURIComponent(whId)}/invoice-details`);
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to fetch invoice details");
            }
            setDetails(data);
            setGstNo(data.gstNo || "");
            setPhone(data.phone || "");
            setIsEditingSuperAdmin(data.canEdit && !data.invoiceDetailsLocked);
        } catch (err: any) {
            setError(err.message || "Failed to load invoice details");
            setDetails(null);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (effectiveWarehouseId) {
            fetchDetails(effectiveWarehouseId);
        } else {
            setLoading(false);
        }
    }, [effectiveWarehouseId, fetchDetails]);

    const canSubmitForm = Boolean(
        details && (details.canInitialSetup || (details.canEdit && isEditingSuperAdmin))
    );

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!effectiveWarehouseId || !canSubmitForm || saving) return;

        setError("");
        setSuccess("");

        const validation = validateInvoiceDetails(gstNo, phone);
        if (!validation.valid) {
            setError(validation.error || "Invalid invoice details");
            return;
        }

        setSaving(true);
        try {
            const res = await fetch(
                `/api/warehouses/${encodeURIComponent(effectiveWarehouseId)}/invoice-details`,
                {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        gstNo: validation.gstNo,
                        phone: validation.phone,
                    }),
                }
            );
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to save invoice details");
            }
            setDetails(data);
            setGstNo(data.gstNo || "");
            setPhone(data.phone || "");
            setIsEditingSuperAdmin(false);
            setSuccess(
                isSuperAdmin
                    ? `Updated invoice details for ${data.warehouseName}. Future invoices will use these details immediately.`
                    : `Saved invoice details for ${data.warehouseName}. These fields are now permanently locked.`
            );
        } catch (err: any) {
            setError(err.message || "Failed to save invoice details");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="max-w-3xl mx-auto py-8 px-4 space-y-6">
            {/* Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                        <h1 className="text-2xl font-bold text-foreground tracking-tight">
                            Warehouse Invoice Details
                        </h1>
                        <p className="text-sm text-muted-foreground">
                            Configure warehouse-specific GSTIN and Business Mobile Number for printed &amp; PDF invoices.
                        </p>
                    </div>
                </div>
            </div>

            {/* Warehouse Context / Selector */}
            <div className="bg-card border border-border rounded-2xl p-5 shadow-erp-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                    <Building2 className="w-5 h-5 text-primary shrink-0" />
                    <div className="min-w-0">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            Selected Warehouse
                        </div>
                        <div className="text-base font-bold text-foreground truncate">
                            {details?.warehouseName || activeWarehouse?.name || "No warehouse selected"}
                        </div>
                    </div>
                </div>

                {isSuperAdmin && warehouses?.length > 0 && (
                    <div className="sm:min-w-[240px]">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                            Switch Warehouse to Manage
                        </label>
                        <select
                            value={effectiveWarehouseId}
                            onChange={(e) => setSelectedWarehouseId(e.target.value)}
                            className="w-full px-3 py-2 text-sm font-semibold rounded-xl border border-border bg-background text-foreground focus:ring-2 focus:ring-primary outline-none"
                        >
                            {warehouses.map((w: any) => (
                                <option key={w._id} value={w._id}>
                                    {w.name}
                                </option>
                            ))}
                        </select>
                    </div>
                )}
            </div>

            {loading ? (
                <div className="bg-card border border-border rounded-2xl p-12 text-center text-muted-foreground">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-primary" />
                    <p className="text-sm">Loading warehouse invoice details...</p>
                </div>
            ) : !details ? (
                <div className="bg-card border border-border rounded-2xl p-8 text-center text-muted-foreground text-sm">
                    {error || "Please select a warehouse to view invoice details."}
                </div>
            ) : (
                <div className="bg-card border border-border rounded-2xl p-6 shadow-erp-card space-y-6">
                    {/* Status Banner */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
                        <div className="flex items-center gap-2">
                            {details.invoiceDetailsLocked ? (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    <Lock className="w-3.5 h-3.5" />
                                    Saved &amp; Locked
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                    <ShieldAlert className="w-3.5 h-3.5" />
                                    Initial Setup Required
                                </span>
                            )}
                            <span className="text-xs text-muted-foreground font-medium">
                                Applies only to <strong className="text-foreground">{details.warehouseName}</strong>
                            </span>
                        </div>

                        {isSuperAdmin && details.invoiceDetailsLocked && !isEditingSuperAdmin && (
                            <button
                                type="button"
                                onClick={() => {
                                    setIsEditingSuperAdmin(true);
                                    setError("");
                                    setSuccess("");
                                }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 transition-all shadow-sm"
                            >
                                <Pencil className="w-3.5 h-3.5" />
                                Edit Invoice Details
                            </button>
                        )}
                    </div>

                    {/* Alerts */}
                    {error && (
                        <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-semibold">
                            {error}
                        </div>
                    )}
                    {success && (
                        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>{success}</span>
                        </div>
                    )}

                    {/* Role-specific guidance */}
                    {userRole === "WAREHOUSE_ADMIN" && !details.invoiceDetailsLocked && (
                        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                            <strong>One-time setup:</strong> You can save the GSTIN and Business Mobile Number for{" "}
                            <strong>{details.warehouseName}</strong> only once. After saving, these fields will be permanently locked and only a Super Admin can modify them.
                        </div>
                    )}

                    {userRole === "WAREHOUSE_ADMIN" && details.invoiceDetailsLocked && (
                        <div className="p-3.5 rounded-xl bg-muted/60 border border-border text-muted-foreground text-xs font-medium flex items-center gap-2">
                            <Lock className="w-4 h-4 shrink-0 text-foreground" />
                            <span>
                                Invoice details are locked for Warehouse Admin. Contact a Super Admin if changes are required.
                            </span>
                        </div>
                    )}

                    {userRole === "STAFF" && (
                        <div className="p-3.5 rounded-xl bg-muted/60 border border-border text-muted-foreground text-xs font-medium">
                            Staff users cannot create or edit warehouse invoice details.
                        </div>
                    )}

                    {/* Form / Read-Only Display */}
                    <form onSubmit={handleSave} className="space-y-5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                                    Business GSTIN
                                </label>
                                {canSubmitForm ? (
                                    <input
                                        type="text"
                                        value={gstNo}
                                        onChange={(e) => setGstNo(e.target.value.toUpperCase())}
                                        placeholder="e.g. 37ABCDE1234F1Z5"
                                        maxLength={15}
                                        required
                                        className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm font-mono font-bold text-foreground focus:ring-2 focus:ring-primary outline-none uppercase"
                                    />
                                ) : (
                                    <div className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-muted/40 text-sm font-mono font-bold text-foreground">
                                        {details.gstNo || "Not configured"}
                                    </div>
                                )}
                                <p className="text-[11px] text-muted-foreground mt-1">
                                    15-character GST Identification Number
                                </p>
                            </div>

                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                                    Business Mobile Number
                                </label>
                                {canSubmitForm ? (
                                    <div className="relative">
                                        <Phone className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                                        <input
                                            type="tel"
                                            value={phone}
                                            onChange={(e) => setPhone(e.target.value)}
                                            placeholder="e.g. 9876543210"
                                            maxLength={15}
                                            required
                                            className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-border bg-background text-sm font-bold text-foreground focus:ring-2 focus:ring-primary outline-none"
                                        />
                                    </div>
                                ) : (
                                    <div className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-muted/40 text-sm font-bold text-foreground">
                                        {details.phone || "Not configured"}
                                    </div>
                                )}
                                <p className="text-[11px] text-muted-foreground mt-1">
                                    10-digit Indian business contact number
                                </p>
                            </div>
                        </div>

                        {canSubmitForm && (
                            <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-border">
                                {isSuperAdmin && details.invoiceDetailsLocked && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setGstNo(details.gstNo || "");
                                            setPhone(details.phone || "");
                                            setIsEditingSuperAdmin(false);
                                            setError("");
                                        }}
                                        className="px-4 py-2 rounded-xl text-xs font-bold border border-border hover:bg-muted text-muted-foreground transition-colors"
                                    >
                                        Cancel
                                    </button>
                                )}
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className={clsx(
                                        "inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-primary text-primary-foreground hover:bg-primary/90 transition-all shadow-sm disabled:opacity-50"
                                    )}
                                >
                                    {saving ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                        <Save className="w-4 h-4" />
                                    )}
                                    {details.canInitialSetup ? "Save & Lock Invoice Details" : "Update Invoice Details"}
                                </button>
                            </div>
                        )}
                    </form>
                </div>
            )}
        </div>
    );
}
