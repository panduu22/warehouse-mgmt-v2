import { NextResponse } from "next/server";
import { NextRequest } from "next/server";
import dbConnect from "@/lib/mongodb";
import Product from "@/models/Product";
import Restock from "@/models/Restock";
import RestockHistory from "@/models/RestockHistory";
import Warehouse from "@/models/Warehouse";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { cookies } from "next/headers";
import mongoose from "mongoose";
import { logActivity } from "@/lib/activity";
import { requireWarehouseAccess, resolveWarehouseId } from "@/lib/warehouseAccess";
import { isoDateIST, formatIST } from "@/lib/dateUtils";

export const dynamic = "force-dynamic";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

function formatHistoryAsRestockResponse(doc: any) {
    return {
        ...doc,
        restockId: doc.restockId || doc.transactionId,
        userName: doc.userName || doc.createdBy?.userName || "Unknown User",
        transactionId: doc.transactionId,
        historyId: doc._id,
        totalCases: doc.totalCases ?? 0,
        totalBottles: doc.totalBottles ?? 0,
        totalReceivedBottles: doc.totalReceivedBottles ?? 0,
        totalDamagedBottles: doc.totalDamagedBottles ?? 0,
        totalAcceptedBottles: doc.totalAcceptedBottles ?? 0,
        grossAmount: doc.grossAmount ?? doc.grandTotal ?? 0,
        damagedValue: doc.damagedValue ?? 0,
        companyDiscount: doc.companyDiscount ?? 0,
        taxAmount: doc.taxAmount ?? 0,
        discountReason: doc.discountReason ?? "",
        netAmount: doc.netAmount ?? doc.grandTotal ?? 0,
        grandTotal: doc.grandTotal ?? doc.netAmount ?? 0,
    };
}

// ── POST /api/restocks ────────────────────────────────────────────────────────
// Body: { items: [{ productId, receivedCases, receivedBottles, damagedBottles, ... }], companyDiscount?, discountReason? }
// Atomically increments product quantities by accepted bottles only and creates Restock + RestockHistory records.
export async function POST(req: NextRequest) {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // ── RBAC ──────────────────────────────────────────────────────────────
    const { denied, isSuperAdmin, assignedWarehouseIds } = await requireWarehouseAccess(session);
    if (denied) return denied;

    let items: any[];
    let rawDiscount: unknown = 0;
    let rawDiscountReason: unknown = "";
    let idempotencyKey: string | undefined;
    try {
        const body = await req.json();
        items = body.items;
        rawDiscount = body.companyDiscount ?? 0;
        rawDiscountReason = body.discountReason ?? "";
        if (typeof body.idempotencyKey === "string" && body.idempotencyKey.trim()) {
            idempotencyKey = body.idempotencyKey.trim().slice(0, 128);
        }
    } catch {
        return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    if (!Array.isArray(items) || items.length === 0) {
        return NextResponse.json({ error: "No items provided" }, { status: 400 });
    }

    // Validate optional legacy transaction-level discount fallback
    const parsedFallbackDiscount = typeof rawDiscount === "string" && rawDiscount.trim() === ""
        ? 0
        : Number(rawDiscount);
    if (!Number.isFinite(parsedFallbackDiscount) || parsedFallbackDiscount < 0) {
        return NextResponse.json({ error: "Company discount must be a valid non-negative amount" }, { status: 400 });
    }
    const fallbackTransactionDiscount = round2(parsedFallbackDiscount);
    const discountReason = typeof rawDiscountReason === "string" ? rawDiscountReason.trim().slice(0, 200) : "";

    await dbConnect();

    // ── Resolve warehouse context ──────────────────────────────────────────
    const cookieStore = await cookies();
    const warehouseId = await resolveWarehouseId(
        cookieStore.get("activeWarehouseId")?.value,
        isSuperAdmin,
        assignedWarehouseIds
    );
    if (!warehouseId) return NextResponse.json({ error: "No warehouse context found" }, { status: 400 });

    const warehouseOid = new mongoose.Types.ObjectId(warehouseId);
    const warehouse = await Warehouse.findById(warehouseOid);
    const warehouseName = warehouse?.name ?? "Unknown Warehouse";

    // ── Resolve user ───────────────────────────────────────────────────────
    const user = session.user as any;
    const userIdRaw = user.id || user._id;
    const userName = user.name || user.email || "Unknown User";

    let userOid: mongoose.Types.ObjectId;
    try {
        userOid = new mongoose.Types.ObjectId(userIdRaw);
    } catch {
        console.error("Restock: could not cast userId to ObjectId, raw value:", userIdRaw);
        userOid = new mongoose.Types.ObjectId();
    }

    // ── Validate all products and collect authoritative product snapshots ──
    const enrichedItems: any[] = [];
    const historyProducts: any[] = [];
    let totalCases = 0;
    let totalBottles = 0;
    let totalReceivedBottles = 0;
    let totalDamagedBottles = 0;
    let totalAcceptedBottles = 0;
    let grossAmount = 0;
    let damagedValue = 0;
    let productDiscountSum = 0;
    let taxAmount = 0;

    for (const item of items) {
        let product: any;
        try {
            product = await Product.findOne({ _id: item.productId, warehouseId: warehouseOid }).lean();
        } catch (e) {
            console.error("Restock: product lookup failed for", item.productId, e);
            return NextResponse.json({ error: `Product lookup failed: ${item.productId}` }, { status: 500 });
        }
        if (!product) {
            return NextResponse.json(
                { error: `Product not found in active warehouse: ${item.productId}` },
                { status: 404 }
            );
        }

        const bpp = Math.max(1, Number(product.bottlesPerPack || item.bottlesPerPack || 1));
        const productName = product.name || [product.pack, product.flavour].filter(Boolean).join(" ") || "Product";

        // Received quantity (cases + bottles)
        let receivedCases: number;
        let receivedLooseBottles: number;
        let receivedTotalBottles: number;

        if (
            item.receivedCases !== undefined && item.receivedCases !== null ||
            item.receivedBottles !== undefined && item.receivedBottles !== null
        ) {
            const rc = Number(item.receivedCases ?? 0);
            const rb = Number(item.receivedBottles ?? 0);
            if (!Number.isFinite(rc) || !Number.isInteger(rc) || rc < 0 ||
                !Number.isFinite(rb) || !Number.isInteger(rb) || rb < 0) {
                return NextResponse.json(
                    { error: `Invalid received quantity for ${productName}` },
                    { status: 400 }
                );
            }
            receivedTotalBottles = rc * bpp + rb;
            receivedCases = Math.floor(receivedTotalBottles / bpp);
            receivedLooseBottles = receivedTotalBottles % bpp;
        } else {
            const fallbackQty = Number(item.qtyAdded ?? 0);
            if (!Number.isFinite(fallbackQty) || !Number.isInteger(fallbackQty) || fallbackQty < 0) {
                return NextResponse.json(
                    { error: `Invalid quantity for ${productName}` },
                    { status: 400 }
                );
            }
            receivedTotalBottles = fallbackQty;
            receivedCases = Math.floor(receivedTotalBottles / bpp);
            receivedLooseBottles = receivedTotalBottles % bpp;
        }

        if (receivedTotalBottles <= 0) {
            return NextResponse.json(
                { error: `Received quantity must be greater than 0 for ${productName}` },
                { status: 400 }
            );
        }

        // Damaged / Returned bottles validation
        const rawDamaged = item.damagedBottles ?? 0;
        const damagedBottles = Number(rawDamaged);
        if (!Number.isFinite(damagedBottles) || !Number.isInteger(damagedBottles) || damagedBottles < 0) {
            return NextResponse.json(
                { error: `Damaged bottles must be a non-negative whole number for ${productName}` },
                { status: 400 }
            );
        }
        if (damagedBottles > receivedTotalBottles) {
            return NextResponse.json(
                { error: `Damaged bottles (${damagedBottles}) cannot exceed received bottles (${receivedTotalBottles}) for ${productName}` },
                { status: 400 }
            );
        }

        // Product-level company discount validation
        const rawItemDiscount = item.discountAmount ?? 0;
        const parsedItemDiscount =
            typeof rawItemDiscount === "string" && rawItemDiscount.trim() === ""
                ? 0
                : Number(rawItemDiscount);
        if (!Number.isFinite(parsedItemDiscount) || parsedItemDiscount < 0) {
            return NextResponse.json(
                { error: `Company discount must be a valid non-negative amount for ${productName}` },
                { status: 400 }
            );
        }
        const productDiscount = round2(parsedItemDiscount);

        // Product-level TAX (%) validation (0 - 100%)
        const rawItemTaxPercent = item.taxPercent ?? 0;
        const parsedItemTaxPercent =
            typeof rawItemTaxPercent === "string" && rawItemTaxPercent.trim() === ""
                ? 0
                : Number(rawItemTaxPercent);
        if (!Number.isFinite(parsedItemTaxPercent) || parsedItemTaxPercent < 0 || parsedItemTaxPercent > 100) {
            return NextResponse.json(
                { error: `TAX (%) must be between 0 and 100 for ${productName}` },
                { status: 400 }
            );
        }
        const productTaxPercent = round2(parsedItemTaxPercent);
        const productTaxAmount = round2((productDiscount * productTaxPercent) / 100);

        const acceptedTotalBottles = receivedTotalBottles - damagedBottles;
        const returnedBottles = damagedBottles;
        const acceptedCases = Math.floor(acceptedTotalBottles / bpp);
        const acceptedLooseBottles = acceptedTotalBottles % bpp;

        // Invoice Cost per case: ALWAYS from product.invoiceCost (authoritative server snapshot)
        const invoiceCostPerCase = Number(product.invoiceCost) || 0;
        const costPerBottle = bpp > 0 ? (invoiceCostPerCase / bpp) : 0;

        // Gross Value (based on RECEIVED quantity)
        const receivedCaseCost = round2(receivedCases * invoiceCostPerCase);
        const receivedBottleCost = round2(receivedLooseBottles * costPerBottle);
        const productGrossCost = round2(receivedCaseCost + receivedBottleCost);

        // Damaged Bottles Value (deduction for returned damaged bottles)
        const damagedCases = Math.floor(damagedBottles / bpp);
        const damagedLooseBottles = damagedBottles % bpp;
        const productDamagedValue = round2(
            round2(damagedCases * invoiceCostPerCase) + round2(damagedLooseBottles * costPerBottle)
        );

        // Accepted bottle cost components & net product cost
        const caseCost = round2(acceptedCases * invoiceCostPerCase);
        const bottleCost = round2(acceptedLooseBottles * costPerBottle);
        const productTotalCost = round2(
            Math.max(0, productGrossCost - productDamagedValue - productDiscount - productTaxAmount)
        );

        totalCases += acceptedCases;
        totalBottles += acceptedLooseBottles;
        totalReceivedBottles += receivedTotalBottles;
        totalDamagedBottles += damagedBottles;
        totalAcceptedBottles += acceptedTotalBottles;
        grossAmount = round2(grossAmount + productGrossCost);
        damagedValue = round2(damagedValue + productDamagedValue);
        productDiscountSum = round2(productDiscountSum + productDiscount);
        taxAmount = round2(taxAmount + productTaxAmount);

        // Enrich with authoritative product data for Restock model
        // qtyAdded is strictly acceptedTotalBottles so usable stock & downstream analytics stay accurate
        enrichedItems.push({
            productId: product._id,
            pack: product.pack || item.pack || "",
            flavour: product.flavour || item.flavour || "",
            bottlesPerPack: bpp,
            qtyAdded: acceptedTotalBottles,
            receivedBottles: receivedTotalBottles,
            damagedBottles,
            returnedBottles,
            acceptedBottles: acceptedTotalBottles,
            damagedValue: productDamagedValue,
            discountAmount: productDiscount,
            taxPercent: productTaxPercent,
            taxAmount: productTaxAmount,
            returnStatus: "RETURNED_TO_COMPANY",
        });

        // Historical snapshot data for RestockHistory
        historyProducts.push({
            productId: product._id,
            productNameSnapshot: productName,
            flavourSnapshot: product.flavour || item.flavour || "",
            packSizeSnapshot: product.pack || item.pack || "",
            casesRestocked: acceptedCases,
            bottlesRestocked: acceptedLooseBottles,
            receivedCases,
            receivedBottles: receivedLooseBottles,
            receivedTotalBottles,
            damagedBottles,
            returnedBottles,
            acceptedTotalBottles,
            returnStatus: "RETURNED_TO_COMPANY",
            bottlesPerPack: bpp,
            invoiceCostPerCase,
            caseCost,
            bottleCost,
            grossCost: productGrossCost,
            damagedValue: productDamagedValue,
            discountAmount: productDiscount,
            taxPercent: productTaxPercent,
            taxAmount: productTaxAmount,
            totalCost: productTotalCost,
        });
    }

    const companyDiscount = productDiscountSum > 0 ? productDiscountSum : fallbackTransactionDiscount;
    const totalDeductions = round2(damagedValue + companyDiscount + taxAmount);
    if (totalDeductions > grossAmount) {
        return NextResponse.json(
            {
                error: `Total deductions (Damaged ₹${damagedValue.toFixed(2)} + Discount ₹${companyDiscount.toFixed(2)} + TAX ₹${taxAmount.toFixed(2)} = ₹${totalDeductions.toFixed(2)}) cannot exceed gross restocking value (₹${grossAmount.toFixed(2)})`,
            },
            { status: 400 }
        );
    }

    const netAmount = round2(Math.max(0, grossAmount - damagedValue - companyDiscount - taxAmount));
    const grandTotal = netAmount;

    // ── Idempotency & Duplicate prevention check ──────────────────────────
    if (idempotencyKey) {
        const existingByKey = await RestockHistory.findOne({
            warehouseId: warehouseOid,
            idempotencyKey,
        }).lean();
        if (existingByKey) {
            return NextResponse.json(formatHistoryAsRestockResponse(existingByKey), { status: 200 });
        }
    } else {
        // Fallback 3-second duplicate check for callers without an idempotencyKey
        const threeSecondsAgo = new Date(Date.now() - 3000);
        const recentDuplicate = await RestockHistory.findOne({
            warehouseId: warehouseOid,
            "createdBy.userId": userOid,
            createdAt: { $gte: threeSecondsAgo },
        }).lean();

        if (recentDuplicate && recentDuplicate.products.length === items.length) {
            const itemIds = items.map((i) => String(i.productId)).sort();
            const dupIds = recentDuplicate.products.map((p) => String(p.productId)).sort();
            const isExactMatch =
                itemIds.every((id, idx) => id === dupIds[idx]) &&
                (recentDuplicate.totalReceivedBottles ?? recentDuplicate.totalCases) === totalReceivedBottles &&
                (recentDuplicate.totalDamagedBottles ?? 0) === totalDamagedBottles &&
                (recentDuplicate.companyDiscount ?? 0) === companyDiscount;
            if (isExactMatch) {
                console.warn("Restock: duplicate submission detected and prevented within 3s window");
                return NextResponse.json(formatHistoryAsRestockResponse(recentDuplicate), { status: 200 });
            }
        }
    }

    // ── Generate collision-safe restock ID ────────────────────────────────
    const now = new Date();
    const dateStr = now
        .toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
        .replace(/-/g, "");
    const prefix = `RST-${dateStr}-`;
    const todayStart = new Date(`${dateStr.slice(0, 4)}-${dateStr.slice(4, 6)}-${dateStr.slice(6, 8)}T00:00:00+05:30`);

    let count = 0;
    try {
        count = await RestockHistory.countDocuments({ warehouseId: warehouseOid, createdAt: { $gte: todayStart } });
    } catch (e) {
        console.error("Restock: countDocuments failed", e);
    }

    const seq = String(count + 1).padStart(4, "0");
    const tiebreaker = Date.now().toString(36).slice(-4).toUpperCase();
    const restockId = `${prefix}${seq}-${tiebreaker}`;
    const transactionId = restockId;

    const restockDate = isoDateIST(now);
    const restockTime = formatIST(now, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });

    const restockPayload = {
        restockId,
        warehouseId: warehouseOid,
        userId: userOid,
        userName,
        warehouseName,
        items: enrichedItems,
        totalReceivedBottles,
        totalDamagedBottles,
        totalAcceptedBottles,
        grossAmount,
        damagedValue,
        companyDiscount,
        taxAmount,
        discountReason,
        netAmount,
        status: "CONFIRMED" as const,
    };

    const historyPayload: Record<string, any> = {
        transactionId,
        warehouseId: warehouseOid,
        warehouseName,
        createdBy: {
            userId: userOid,
            userName,
            userEmail: user.email || "",
        },
        restockDate,
        restockTime,
        products: historyProducts,
        totalProducts: historyProducts.length,
        totalCases,
        totalBottles,
        totalReceivedBottles,
        totalDamagedBottles,
        totalReturnedBottles: totalDamagedBottles,
        totalAcceptedBottles,
        grossAmount,
        damagedValue,
        companyDiscount,
        taxAmount,
        discountReason,
        netAmount,
        grandTotal,
    };
    if (idempotencyKey) {
        historyPayload.idempotencyKey = idempotencyKey;
    }

    // ── Execute stock updates + Restock + RestockHistory atomically ───────
    let restock: any = null;
    let historyRecord: any = null;

    const runWithCompensatingRollback = async () => {
        const updatedItems: typeof enrichedItems = [];
        let createdRestockId: mongoose.Types.ObjectId | null = null;
        try {
            for (const item of enrichedItems) {
                if (item.qtyAdded > 0) {
                    await Product.findOneAndUpdate(
                        { _id: item.productId, warehouseId: warehouseOid },
                        { $inc: { quantity: item.qtyAdded } }
                    );
                    updatedItems.push(item);
                }
            }

            restock = await Restock.create(restockPayload);
            createdRestockId = restock._id;
            historyRecord = await RestockHistory.create(historyPayload);
        } catch (err: any) {
            const rollbackErrors: string[] = [];
            if (createdRestockId) {
                await Restock.deleteOne({ _id: createdRestockId }).catch((e) =>
                    rollbackErrors.push(`Restock cleanup failed (${createdRestockId}): ${e?.message}`)
                );
            }
            for (const item of updatedItems) {
                await Product.findOneAndUpdate(
                    { _id: item.productId, warehouseId: warehouseOid },
                    { $inc: { quantity: -item.qtyAdded } }
                ).catch((e) =>
                    rollbackErrors.push(`Product rollback failed (${item.productId}): ${e?.message}`)
                );
            }
            if (rollbackErrors.length > 0) {
                console.error("Restock compensating rollback errors:", rollbackErrors);
            }
            throw err;
        }
    };

    const dbSession = await mongoose.startSession();
    try {
        try {
            await dbSession.withTransaction(async () => {
                for (const item of enrichedItems) {
                    if (item.qtyAdded > 0) {
                        await Product.findOneAndUpdate(
                            { _id: item.productId, warehouseId: warehouseOid },
                            { $inc: { quantity: item.qtyAdded } },
                            { session: dbSession }
                        );
                    }
                }
                const [createdRestock] = await Restock.create([restockPayload], { session: dbSession });
                const [createdHistory] = await RestockHistory.create([historyPayload], { session: dbSession });
                restock = createdRestock;
                historyRecord = createdHistory;
            });
        } catch (txErr: any) {
            const msg = String(txErr?.message || "");
            const isUnsupportedTx =
                txErr?.code === 20 ||
                msg.includes("Transaction numbers are only allowed on a replica set") ||
                msg.includes("does not support transactions");
            if (isUnsupportedTx) {
                await runWithCompensatingRollback();
            } else {
                throw txErr;
            }
        }
    } catch (e: any) {
        // Concurrent idempotent request lost the race on unique index (warehouseId, idempotencyKey)
        if (idempotencyKey && (e?.code === 11000 || String(e?.message || "").includes("E11000"))) {
            const existingByKey = await RestockHistory.findOne({
                warehouseId: warehouseOid,
                idempotencyKey,
            }).lean();
            if (existingByKey) {
                return NextResponse.json(formatHistoryAsRestockResponse(existingByKey), { status: 200 });
            }
        }
        console.error("Restock: atomic transaction failed:", e?.message);
        return NextResponse.json({ error: `Failed to save restock record: ${e?.message}` }, { status: 500 });
    } finally {
        await dbSession.endSession();
    }

    // ── Log activity (non-fatal) ───────────────────────────────────────────
    await logActivity({
        userId: userOid.toString(),
        warehouseId,
        action: "RESTOCK",
        details: `Restocked ${historyProducts.length} product(s) (${totalCases} cases, ${totalBottles} bottles accepted; ${totalDamagedBottles} damaged/returned worth ₹${damagedValue.toFixed(2)}; discount ₹${companyDiscount.toFixed(2)}; TAX ₹${taxAmount.toFixed(2)}; net ₹${netAmount.toFixed(2)}). Transaction ID: ${transactionId}`,
        targetId: historyRecord._id.toString(),
        targetModel: "Product",
    });

    return NextResponse.json({
        ...restock.toObject(),
        transactionId,
        historyId: historyRecord._id,
        totalCases,
        totalBottles,
        totalReceivedBottles,
        totalDamagedBottles,
        totalAcceptedBottles,
        grossAmount,
        damagedValue,
        companyDiscount,
        taxAmount,
        discountReason,
        netAmount,
        grandTotal,
    }, { status: 201 });
}

export async function GET() {
    try {
        const session = await getServerSession(authOptions);
        if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

        // ── RBAC ──────────────────────────────────────────────────────────────
        const { denied, isSuperAdmin, assignedWarehouseIds } = await requireWarehouseAccess(session);
        if (denied) return denied;

        const [, cookieStore] = await Promise.all([dbConnect(), cookies()]);

        const warehouseId = await resolveWarehouseId(
            cookieStore.get("activeWarehouseId")?.value,
            isSuperAdmin,
            assignedWarehouseIds
        );

        const filter = warehouseId ? { warehouseId } : {};
        const restocks = await Restock.find(filter).sort({ createdAt: -1 }).lean();

        return NextResponse.json(restocks);
    } catch (error) {
        return NextResponse.json({ error: "Failed to fetch restocks" }, { status: 500 });
    }
}
