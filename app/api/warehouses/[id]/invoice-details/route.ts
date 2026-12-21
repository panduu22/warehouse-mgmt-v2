import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import Warehouse from "@/models/Warehouse";
import mongoose from "mongoose";
import { requireWarehouseAccess, guardWarehouseParam } from "@/lib/warehouseAccess";
import { validateInvoiceDetails } from "@/lib/invoiceDetailsValidation";
import { logActivity } from "@/lib/activity";

export const dynamic = "force-dynamic";

function isWarehouseLocked(wh: any): boolean {
    if (wh?.invoiceDetailsLocked === true) return true;
    const hasGstin = typeof wh?.gstNo === "string" && wh.gstNo.trim().length > 0;
    const hasPhone = typeof wh?.phone === "string" && wh.phone.trim().length > 0;
    return hasGstin || hasPhone;
}

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { denied, isSuperAdmin, assignedWarehouseIds } = await requireWarehouseAccess(session);
        if (denied) return denied;

        const { id } = await params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return NextResponse.json({ error: "Invalid warehouse ID" }, { status: 400 });
        }

        const guard = guardWarehouseParam(id, isSuperAdmin, assignedWarehouseIds);
        if (guard) return guard;

        await dbConnect();
        const warehouse = await Warehouse.findById(id)
            .select("name address gstNo phone invoiceDetailsLocked invoiceDetailsSavedAt")
            .lean();

        if (!warehouse) {
            return NextResponse.json({ error: "Warehouse not found" }, { status: 404 });
        }

        const role: string = (session.user as any)?.role ?? "STAFF";
        const locked = isWarehouseLocked(warehouse);

        return NextResponse.json({
            warehouseId: warehouse._id.toString(),
            warehouseName: warehouse.name,
            address: warehouse.address || "",
            gstNo: warehouse.gstNo || "",
            phone: warehouse.phone || "",
            invoiceDetailsLocked: locked,
            invoiceDetailsSavedAt: warehouse.invoiceDetailsSavedAt || null,
            canInitialSetup: role === "WAREHOUSE_ADMIN" && !locked,
            canEdit: role === "SUPER_ADMIN",
        });
    } catch (error) {
        console.error("GET /api/warehouses/[id]/invoice-details error:", error);
        return NextResponse.json({ error: "Failed to load warehouse invoice details" }, { status: 500 });
    }
}

async function handleSave(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { denied, isSuperAdmin, assignedWarehouseIds } = await requireWarehouseAccess(session);
        if (denied) return denied;

        const role: string = (session.user as any)?.role ?? "STAFF";
        if (role !== "SUPER_ADMIN" && role !== "WAREHOUSE_ADMIN") {
            return NextResponse.json(
                { error: "Forbidden: Staff cannot create or edit warehouse invoice details." },
                { status: 403 }
            );
        }

        const { id } = await params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return NextResponse.json({ error: "Invalid warehouse ID" }, { status: 400 });
        }

        const guard = guardWarehouseParam(id, isSuperAdmin, assignedWarehouseIds);
        if (guard) return guard;

        let body: { gstNo?: unknown; phone?: unknown };
        try {
            body = await req.json();
        } catch {
            return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
        }

        const validation = validateInvoiceDetails(body.gstNo, body.phone);
        if (!validation.valid) {
            return NextResponse.json({ error: validation.error }, { status: 400 });
        }

        await dbConnect();
        const warehouseOid = new mongoose.Types.ObjectId(id);
        const userIdRaw = (session.user as any)?.id || (session.user as any)?._id;
        const userOid = mongoose.Types.ObjectId.isValid(userIdRaw)
            ? new mongoose.Types.ObjectId(userIdRaw)
            : undefined;

        const updateFields: Record<string, any> = {
            gstNo: validation.gstNo,
            phone: validation.phone,
            invoiceDetailsLocked: true,
            invoiceDetailsSavedAt: new Date(),
        };
        if (userOid) {
            updateFields.invoiceDetailsSavedBy = userOid;
        }

        let updated: any = null;

        if (role === "SUPER_ADMIN") {
            updated = await Warehouse.findByIdAndUpdate(
                warehouseOid,
                { $set: updateFields },
                { new: true }
            )
                .select("name address gstNo phone invoiceDetailsLocked invoiceDetailsSavedAt")
                .lean();

            if (!updated) {
                return NextResponse.json({ error: "Warehouse not found" }, { status: 404 });
            }
        } else {
            // WAREHOUSE_ADMIN: atomic one-time initial save only
            updated = await Warehouse.findOneAndUpdate(
                {
                    _id: warehouseOid,
                    invoiceDetailsLocked: { $ne: true },
                    $and: [
                        { $or: [{ gstNo: { $exists: false } }, { gstNo: "" }, { gstNo: null }] },
                        { $or: [{ phone: { $exists: false } }, { phone: "" }, { phone: null }] },
                    ],
                },
                { $set: updateFields },
                { new: true }
            )
                .select("name address gstNo phone invoiceDetailsLocked invoiceDetailsSavedAt")
                .lean();

            if (!updated) {
                const exists = await Warehouse.exists({ _id: warehouseOid });
                if (!exists) {
                    return NextResponse.json({ error: "Warehouse not found" }, { status: 404 });
                }
                return NextResponse.json(
                    {
                        error: "Invoice details have already been saved and are permanently locked. Only Super Admin can edit them.",
                    },
                    { status: 403 }
                );
            }
        }

        if (userOid) {
            await logActivity({
                userId: userOid.toString(),
                warehouseId: id,
                action: "UPDATE_INVOICE_DETAILS",
                details: `${role === "SUPER_ADMIN" ? "Updated" : "Completed initial setup of"} invoice details for "${updated.name}" (GSTIN: ${updated.gstNo}, Ph: ${updated.phone}).`,
                targetId: id,
                targetModel: "Warehouse",
            });
        }

        return NextResponse.json({
            warehouseId: updated._id.toString(),
            warehouseName: updated.name,
            address: updated.address || "",
            gstNo: updated.gstNo || "",
            phone: updated.phone || "",
            invoiceDetailsLocked: true,
            invoiceDetailsSavedAt: updated.invoiceDetailsSavedAt || null,
            canInitialSetup: false,
            canEdit: role === "SUPER_ADMIN",
        });
    } catch (error) {
        console.error("PUT /api/warehouses/[id]/invoice-details error:", error);
        return NextResponse.json({ error: "Failed to save warehouse invoice details" }, { status: 500 });
    }
}

export async function PUT(
    req: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    return handleSave(req, context);
}

export async function POST(
    req: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    return handleSave(req, context);
}
