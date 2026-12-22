import { NextResponse } from "next/server";
import dbConnect from "@/lib/mongodb";
import Vehicle from "@/models/Vehicle";
import Trip from "@/models/Trip";
import "@/models/Product";
import { calculateActiveTripLoadSummary, type ActiveLoadSummary } from "@/lib/vehicleLoadSummary";

export const dynamic = "force-dynamic";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { cookies } from "next/headers";
import {
    requireWarehouseAccess,
    resolveWarehouseId,
} from "@/lib/warehouseAccess";

export async function POST(req: Request) {
    const session = await getServerSession(authOptions);
    if (!session) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // ── RBAC ──────────────────────────────────────────────────────────────
    const { denied, isSuperAdmin, assignedWarehouseIds } =
        await requireWarehouseAccess(session);
    if (denied) return denied;

    try {
        const { number, driverName } = await req.json();
        await dbConnect();

        const cookieStore = await cookies();
        const cookieWarehouseId = cookieStore.get("activeWarehouseId")?.value;

        const warehouseId = await resolveWarehouseId(
            cookieWarehouseId,
            isSuperAdmin,
            assignedWarehouseIds
        );
        if (!warehouseId) {
            return NextResponse.json(
                { error: "No warehouse context found" },
                { status: 400 }
            );
        }

        const vehicle = await Vehicle.create({ number, driverName, warehouseId });
        return NextResponse.json(vehicle, { status: 201 });
    } catch (error: any) {
        console.error("Vehicle Creation Error:", error);
        return NextResponse.json(
            { error: error.message || "Failed to create vehicle" },
            { status: 500 }
        );
    }
}

export async function GET() {
    const session = await getServerSession(authOptions);
    if (!session) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // ── RBAC ──────────────────────────────────────────────────────────────
    const { denied, isSuperAdmin, assignedWarehouseIds } =
        await requireWarehouseAccess(session);
    if (denied) return denied;

    try {
        const [, cookieStore] = await Promise.all([dbConnect(), cookies()]);
        const cookieWarehouseId = cookieStore.get("activeWarehouseId")?.value;

        const warehouseId = await resolveWarehouseId(
            cookieWarehouseId,
            isSuperAdmin,
            assignedWarehouseIds
        );

        const filter = warehouseId ? { warehouseId } : {};
        const vehicles = await Vehicle.find(filter).sort({ createdAt: -1 }).lean();

        const busyVehicleIds = vehicles
            .filter((v: any) => v.status !== "AVAILABLE")
            .map((v: any) => v._id);

        const activeLoadByVehicle = new Map<string, ActiveLoadSummary>();

        if (busyVehicleIds.length > 0) {
            const activeTrips = await Trip.find({
                ...(warehouseId ? { warehouseId } : {}),
                vehicleId: { $in: busyVehicleIds },
                status: { $in: ["LOADED", "RETURNED"] },
            })
                .populate("loadedItems.productId", "name pack bottlesPerPack price salePrice")
                .sort({ createdAt: -1 })
                .lean();

            for (const trip of activeTrips as any[]) {
                const vid = trip.vehicleId?.toString();
                if (!vid || activeLoadByVehicle.has(vid)) continue;
                const summary = calculateActiveTripLoadSummary(trip);
                activeLoadByVehicle.set(vid, {
                    ...summary,
                    activeTripId: summary.activeTripId || trip._id?.toString(),
                });
            }
        }

        const enrichedVehicles = vehicles.map((v: any) => {
            if (v.status === "AVAILABLE") return v;
            const activeLoad = activeLoadByVehicle.get(v._id.toString()) ?? {
                hasActiveTrip: false,
                activeTripId: undefined,
                casesLoaded: 0,
                looseBottles: 0,
                totalBottles: 0,
                expectedSales: 0,
            };
            return { ...v, activeTripId: activeLoad.activeTripId, activeLoad };
        });

        return NextResponse.json(enrichedVehicles);
    } catch (error) {
        return NextResponse.json(
            { error: "Failed to fetch vehicles" },
            { status: 500 }
        );
    }
}
