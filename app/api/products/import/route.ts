import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import Product from "@/models/Product";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { cookies } from "next/headers";
import Warehouse from "@/models/Warehouse";
import mongoose from "mongoose";
import { parseStockWorkbook, type SkippedRowDetail } from "@/lib/stockExcelParser";

export const dynamic = "force-dynamic";

function parseSelectedSheets(raw: FormDataEntryValue | null): string[] | undefined {
    if (!raw) return undefined;
    const str = String(raw).trim();
    if (!str) return undefined;
    try {
        const parsed = JSON.parse(str);
        if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
        // Fallback to comma-separated
    }
    return str.split(",").map((s) => s.trim()).filter(Boolean);
}

export async function POST(req: Request) {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const user = session.user as any;
    if (user.role !== "SUPER_ADMIN" && user.role !== "WAREHOUSE_ADMIN") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    try {
        await dbConnect();

        // Resolve active warehouse context
        const cookieStore = await cookies();
        let warehouseId = cookieStore.get("activeWarehouseId")?.value;

        if (!warehouseId || !mongoose.Types.ObjectId.isValid(warehouseId)) {
            const main = await Warehouse.findOne({ isMain: true });
            if (!main) return NextResponse.json({ error: "No warehouse context found" }, { status: 400 });
            warehouseId = main._id.toString();
        }

        // Parse file & options from form data (default to "preview" so accidental calls never mutate DB)
        const formData = await req.formData();
        const file = formData.get("file") as File | null;
        const mode = String(formData.get("mode") || "preview").toLowerCase();
        const requestedSheets = parseSelectedSheets(formData.get("selectedSheets"));
        const confirmMultiSheet = String(formData.get("confirmMultiSheet") || "false") === "true";

        if (!file) return NextResponse.json({ error: "No file uploaded" }, { status: 400 });

        const arrayBuffer = await file.arrayBuffer();

        // Initial inspection to detect multiple stock sheets
        const initialParsed = parseStockWorkbook(arrayBuffer, { selectedSheets: requestedSheets });

        if (initialParsed.detectedSheets.length === 0) {
            return NextResponse.json(
                {
                    error:
                        "No valid stock worksheet headers found. Expected columns such as Pack, Flavour, Bottles/Pack, Invoice Cost, MRP, Sale Price, and Total PC / Quantity.",
                    ignoredSheets: initialParsed.ignoredSheets,
                },
                { status: 400 }
            );
        }

        const hasMultipleStockSheets = initialParsed.allStockSheetNames.length > 1;
        const defaultSheetName = initialParsed.allStockSheetNames[initialParsed.allStockSheetNames.length - 1];

        if (mode === "inspect") {
            return NextResponse.json({
                mode: "inspect",
                totalSheetsInWorkbook: initialParsed.totalSheetsInWorkbook,
                requiresSheetSelection: hasMultipleStockSheets,
                defaultSheetName,
                allStockSheetNames: initialParsed.allStockSheetNames,
                multiSheetOverlap: initialParsed.multiSheetOverlap,
                detectedSheets: initialParsed.detectedSheets,
                ignoredSheets: initialParsed.ignoredSheets,
            });
        }

        // Safeguard: If multiple stock sheets exist and user hasn't picked one yet in preview,
        // default preview to the latest populated stock sheet so older sheets never silently overwrite newer ones.
        let parsed = initialParsed;
        if (mode === "preview" && hasMultipleStockSheets && (!requestedSheets || requestedSheets.length === 0)) {
            const latestSheet = initialParsed.allStockSheetNames[initialParsed.allStockSheetNames.length - 1];
            parsed = parseStockWorkbook(arrayBuffer, { selectedSheets: [latestSheet] });
        }

        // Safeguard: Block blind multi-sheet import unless user selected 1 sheet or explicitly confirmed multi-sheet import
        if (mode === "import" && hasMultipleStockSheets && parsed.selectedSheetNames.length > 1 && !confirmMultiSheet) {
            return NextResponse.json(
                {
                    error:
                        "Multiple stock worksheets detected with repeated products. Please select a specific worksheet or explicitly confirm multi-sheet import.",
                },
                { status: 400 }
            );
        }

        if (parsed.totalRowsDetected === 0) {
            return NextResponse.json(
                {
                    error: "No product data rows were found under the detected headers.",
                    detectedSheets: parsed.detectedSheets,
                    ignoredSheets: parsed.ignoredSheets,
                },
                { status: 400 }
            );
        }

        // Load existing products in the active warehouse once for O(1) duplicate/update lookup
        const existingProducts = await Product.find({ warehouseId }).select("_id name").lean();
        const existingByName = new Map<string, string>();
        for (const p of existingProducts as any[]) {
            const norm = String(p.name || "").replace(/\s+/g, " ").trim().toLowerCase();
            if (norm) existingByName.set(norm, p._id.toString());
        }

        if (mode === "preview") {
            let addCount = 0;
            let updateCount = 0;

            const previewRows = parsed.validRows.map((row) => {
                const existingId = existingByName.get(row.name.toLowerCase());
                const action = existingId ? ("UPDATE" as const) : ("ADD" as const);
                if (action === "ADD") addCount++;
                else updateCount++;

                return {
                    ...row,
                    action,
                };
            });

            return NextResponse.json({
                mode: "preview",
                totalSheetsInWorkbook: parsed.totalSheetsInWorkbook,
                requiresSheetSelection: hasMultipleStockSheets,
                allStockSheetNames: parsed.allStockSheetNames,
                selectedSheetNames: parsed.selectedSheetNames,
                multiSheetOverlap: parsed.multiSheetOverlap,
                detectedSheets: parsed.detectedSheets,
                ignoredSheets: parsed.ignoredSheets,
                summary: {
                    totalRowsDetected: parsed.totalRowsDetected,
                    uniqueProductCount: parsed.uniqueProductCount,
                    validRows: parsed.validRows.length,
                    addCount,
                    updateCount,
                    duplicateCount: parsed.duplicateCount,
                    skippedCount: parsed.skippedRows.length,
                    summaryRowsIgnored: parsed.summaryRowsIgnored,
                },
                previewRows,
                skippedRows: parsed.skippedRows,
            });
        }

        // Execute import
        let created = 0;
        let updated = 0;
        const skippedDetails: SkippedRowDetail[] = [...parsed.skippedRows];

        for (const row of parsed.validRows) {
            try {
                const skuBase = row.name
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, "-")
                    .replace(/-+/g, "-")
                    .slice(0, 30);
                const sku = `${skuBase}-${warehouseId.slice(-4)}`;

                const existingId = existingByName.get(row.name.toLowerCase());
                if (existingId) {
                    await Product.updateOne(
                        { _id: existingId },
                        {
                            $set: {
                                quantity: row.quantity,
                                invoiceCost: row.invoiceCost,
                                mrp: row.mrp,
                                salePrice: row.salePrice,
                                price: row.salePrice,
                                bottlesPerPack: row.bottlesPerPack,
                                displayOrder: row.displayOrder,
                                pack: row.pack,
                                flavour: row.flavour,
                                sku,
                            },
                        }
                    );
                    updated++;
                } else {
                    const createdDoc = await Product.create({
                        name: row.name,
                        sku,
                        quantity: row.quantity,
                        price: row.salePrice,
                        invoiceCost: row.invoiceCost,
                        mrp: row.mrp,
                        salePrice: row.salePrice,
                        bottlesPerPack: row.bottlesPerPack,
                        displayOrder: row.displayOrder,
                        pack: row.pack,
                        flavour: row.flavour,
                        warehouseId,
                    });
                    existingByName.set(row.name.toLowerCase(), createdDoc._id.toString());
                    created++;
                }
            } catch (rowErr: any) {
                skippedDetails.push({
                    rowNumber: row.rowNumber,
                    sheetName: row.sheetName,
                    productLabel: row.name,
                    reason: rowErr.message || "Database write failed",
                    kind: "invalid",
                });
            }
        }

        const duplicates = skippedDetails.filter((s) => s.kind === "duplicate").length;
        const skipped = skippedDetails.length;
        const errors = skippedDetails.map(
            (s) => `${s.sheetName} Row ${s.rowNumber} (${s.productLabel}): ${s.reason}`
        );

        return NextResponse.json({
            success: true,
            selectedSheetNames: parsed.selectedSheetNames,
            totalRowsDetected: parsed.totalRowsDetected,
            created,
            updated,
            duplicates,
            skipped,
            skippedDetails,
            errors,
            detectedSheets: parsed.detectedSheets,
            ignoredSheets: parsed.ignoredSheets,
            summaryRowsIgnored: parsed.summaryRowsIgnored,
        });
    } catch (error: any) {
        console.error("Excel Import Error:", error);
        return NextResponse.json({ error: error.message || "Failed to import Excel" }, { status: 500 });
    }
}
