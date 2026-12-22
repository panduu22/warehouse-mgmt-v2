import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import Trip from "@/models/Trip";
import Product from "@/models/Product";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { cookies } from "next/headers";
import { logActivity } from "@/lib/activity";
import { requireWarehouseAccess, resolveWarehouseId } from "@/lib/warehouseAccess";

export const dynamic = "force-dynamic";

function isUnsupportedTransactionError(err: any): boolean {
    const msg = String(err?.message || "");
    return (
        err?.code === 20 ||
        msg.includes("Transaction numbers are only allowed on a replica set") ||
        msg.includes("does not support transactions")
    );
}

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const session = await getServerSession(authOptions);
    if (!session) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { denied, isSuperAdmin, assignedWarehouseIds } = await requireWarehouseAccess(session);
    if (denied) return denied;

    try {
        const { id } = await params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return NextResponse.json({ error: "Invalid trip ID" }, { status: 400 });
        }

        const body = await req.json();
        const rawItems: any[] = body?.items;
        const idempotencyKey =
            typeof body?.idempotencyKey === "string" && body.idempotencyKey.trim()
                ? body.idempotencyKey.trim().slice(0, 128)
                : undefined;

        if (!Array.isArray(rawItems) || rawItems.length === 0) {
            return NextResponse.json({ error: "At least one product is required." }, { status: 400 });
        }

        // Aggregate quantities per productId and validate input shape
        const qtyByProduct = new Map<string, number>();
        for (const item of rawItems) {
            const pid = String(item?.productId || "");
            const qty = Number(item?.qtyLoaded);
            if (!mongoose.Types.ObjectId.isValid(pid)) {
                return NextResponse.json({ error: `Invalid productId: ${pid}` }, { status: 400 });
            }
            if (!Number.isFinite(qty) || !Number.isInteger(qty) || qty <= 0) {
                return NextResponse.json(
                    { error: "Loaded quantity must be a positive whole number." },
                    { status: 400 }
                );
            }
            qtyByProduct.set(pid, (qtyByProduct.get(pid) || 0) + qty);
        }

        const [, cookieStore] = await Promise.all([dbConnect(), cookies()]);
        const warehouseId = await resolveWarehouseId(
            cookieStore.get("activeWarehouseId")?.value,
            isSuperAdmin,
            assignedWarehouseIds
        );
        if (!warehouseId) {
            return NextResponse.json({ error: "No warehouse context found" }, { status: 400 });
        }

        const warehouseOid = new mongoose.Types.ObjectId(warehouseId);
        const tripOid = new mongoose.Types.ObjectId(id);

        const applyLoadedItemsToTrip = (targetTrip: any) => {
            for (const [pid, qty] of qtyByProduct.entries()) {
                const existing = targetTrip.loadedItems.find(
                    (li: any) => li.productId.toString() === pid
                );
                if (existing) {
                    existing.qtyLoaded = Number(existing.qtyLoaded || 0) + qty;
                } else {
                    targetTrip.loadedItems.push({
                        productId: new mongoose.Types.ObjectId(pid),
                        qtyLoaded: qty,
                        qtyReturned: 0,
                    });
                }
            }
            if (idempotencyKey) {
                if (!targetTrip.appliedLoadingKeys) {
                    targetTrip.appliedLoadingKeys = [];
                }
                targetTrip.appliedLoadingKeys.push(idempotencyKey);
            }
        };

        let resultTrip: any = null;
        let isDuplicate = false;

        // Compensating rollback fallback when MongoDB transactions are unsupported
        // (e.g. standalone local mongod). Uses optimistic concurrency on updatedAt + status.
        const runWithCompensatingRollback = async () => {
            const trip = await Trip.findOne({ _id: tripOid, warehouseId: warehouseOid });
            if (!trip) {
                throw Object.assign(new Error("Trip not found"), { statusCode: 404 });
            }
            if (trip.status === "VERIFIED") {
                throw Object.assign(
                    new Error("Cannot add stock after trip has been verified."),
                    { statusCode: 400 }
                );
            }
            if (idempotencyKey && (trip.appliedLoadingKeys || []).includes(idempotencyKey)) {
                resultTrip = trip;
                isDuplicate = true;
                return;
            }

            // Pre-validate stock before mutating
            for (const [pid, qty] of qtyByProduct.entries()) {
                const prod = await Product.findOne({ _id: pid, warehouseId: warehouseOid }).lean();
                if (!prod) {
                    throw Object.assign(
                        new Error(`Product not found in active warehouse: ${pid}`),
                        { statusCode: 404 }
                    );
                }
                if ((prod as any).quantity < qty) {
                    throw Object.assign(
                        new Error(`Insufficient stock for ${(prod as any).name}`),
                        { statusCode: 400 }
                    );
                }
            }

            const deducted: { productId: string; qty: number }[] = [];
            try {
                for (const [pid, qty] of qtyByProduct.entries()) {
                    const updatedProd = await Product.findOneAndUpdate(
                        { _id: pid, warehouseId: warehouseOid, quantity: { $gte: qty } },
                        { $inc: { quantity: -qty } },
                        { new: true }
                    );
                    if (!updatedProd) {
                        throw Object.assign(
                            new Error(`Insufficient stock while deducting product ${pid}`),
                            { statusCode: 400 }
                        );
                    }
                    deducted.push({ productId: pid, qty });
                }

                const expectedUpdatedAt = trip.updatedAt;
                applyLoadedItemsToTrip(trip);

                const updateDoc: any = {
                    $set: { loadedItems: trip.loadedItems },
                };
                if (idempotencyKey) {
                    updateDoc.$addToSet = { appliedLoadingKeys: idempotencyKey };
                }

                const savedTrip = await Trip.findOneAndUpdate(
                    {
                        _id: tripOid,
                        warehouseId: warehouseOid,
                        status: { $ne: "VERIFIED" },
                        updatedAt: expectedUpdatedAt,
                        ...(idempotencyKey ? { appliedLoadingKeys: { $ne: idempotencyKey } } : {}),
                    },
                    updateDoc,
                    { new: true }
                );

                if (!savedTrip) {
                    const latest = await Trip.findOne({ _id: tripOid, warehouseId: warehouseOid });
                    if (latest && idempotencyKey && (latest.appliedLoadingKeys || []).includes(idempotencyKey)) {
                        for (const d of [...deducted].reverse()) {
                            await Product.findOneAndUpdate(
                                { _id: d.productId, warehouseId: warehouseOid },
                                { $inc: { quantity: d.qty } }
                            ).catch(() => {});
                        }
                        resultTrip = latest;
                        isDuplicate = true;
                        return;
                    }
                    if (latest?.status === "VERIFIED") {
                        throw Object.assign(
                            new Error("Cannot add stock after trip has been verified."),
                            { statusCode: 400 }
                        );
                    }
                    throw Object.assign(
                        new Error("Trip was modified concurrently. Please retry."),
                        { statusCode: 409 }
                    );
                }

                resultTrip = savedTrip;
            } catch (err) {
                for (const d of [...deducted].reverse()) {
                    await Product.findOneAndUpdate(
                        { _id: d.productId, warehouseId: warehouseOid },
                        { $inc: { quantity: d.qty } }
                    ).catch(() => {});
                }
                throw err;
            }
        };

        const dbSession = await mongoose.startSession();
        try {
            try {
                await dbSession.withTransaction(async () => {
                    const txTrip = await Trip.findOne({ _id: tripOid, warehouseId: warehouseOid }).session(
                        dbSession
                    );
                    if (!txTrip) {
                        throw Object.assign(new Error("Trip not found"), { statusCode: 404 });
                    }
                    if (txTrip.status === "VERIFIED") {
                        throw Object.assign(
                            new Error("Cannot add stock after trip has been verified."),
                            { statusCode: 400 }
                        );
                    }
                    if (idempotencyKey && (txTrip.appliedLoadingKeys || []).includes(idempotencyKey)) {
                        resultTrip = txTrip;
                        isDuplicate = true;
                        return;
                    }

                    for (const [pid, qty] of qtyByProduct.entries()) {
                        const updatedProd = await Product.findOneAndUpdate(
                            { _id: pid, warehouseId: warehouseOid, quantity: { $gte: qty } },
                            { $inc: { quantity: -qty } },
                            { session: dbSession, new: true }
                        );
                        if (!updatedProd) {
                            const existingProd = await Product.findOne({
                                _id: pid,
                                warehouseId: warehouseOid,
                            })
                                .session(dbSession)
                                .lean();
                            if (!existingProd) {
                                throw Object.assign(
                                    new Error(`Product not found in active warehouse: ${pid}`),
                                    { statusCode: 404 }
                                );
                            }
                            throw Object.assign(
                                new Error(`Insufficient stock for ${(existingProd as any).name}`),
                                { statusCode: 400 }
                            );
                        }
                    }

                    applyLoadedItemsToTrip(txTrip);
                    await txTrip.save({ session: dbSession });
                    resultTrip = txTrip;
                });
            } catch (txErr: any) {
                if (isUnsupportedTransactionError(txErr)) {
                    await runWithCompensatingRollback();
                } else {
                    throw txErr;
                }
            }
        } catch (err: any) {
            if (err?.statusCode) {
                return NextResponse.json({ error: err.message }, { status: err.statusCode });
            }
            throw err;
        } finally {
            await dbSession.endSession();
        }

        if (isDuplicate) {
            return NextResponse.json({ trip: resultTrip, duplicate: true }, { status: 200 });
        }

        await logActivity({
            userId: (session.user as any).id || (session.user as any)._id,
            warehouseId: warehouseId.toString(),
            action: "ADD_STOCK_TO_TRIP",
            details: `Added ${qtyByProduct.size} product(s) to active trip ${tripOid.toString()}.`,
            targetId: tripOid.toString(),
            targetModel: "Trip",
        });

        return NextResponse.json({ trip: resultTrip }, { status: 200 });
    } catch (error: any) {
        console.error("Add stock to trip error:", error);
        return NextResponse.json(
            { error: error?.message || "Failed to add stock to trip" },
            { status: 500 }
        );
    }
}
