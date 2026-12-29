import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import mongoose from "mongoose";
import { requireWarehouseAccess, guardWarehouseParam } from "@/lib/warehouseAccess";
import { computeDailyRestockingAnalytics } from "@/lib/dailyRestockingAnalytics";

export const dynamic = "force-dynamic";

/**
 * GET /api/analytics/daily-restocking?warehouseId=...&from=YYYY-MM-DD&to=YYYY-MM-DD
 * Returns: { totalRestockingPrice: number, breakdown: { date: string, amount: number }[] }
 *
 * Sums invoice cost for all confirmed restocks in the given warehouse + IST date range.
 * Loose bottles are costed proportionally: invoiceCost / bottlesPerPack × bottles.
 */
export async function GET(req: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

        const { denied, isSuperAdmin, assignedWarehouseIds } = await requireWarehouseAccess(session);
        if (denied) return denied;

        const url = new URL(req.url);
        const warehouseIdStr = url.searchParams.get("warehouseId");
        const from = url.searchParams.get("from");
        const to   = url.searchParams.get("to");

        if (!warehouseIdStr || !from || !to) {
            return NextResponse.json({ error: "Missing required params: warehouseId, from, to" }, { status: 400 });
        }
        if (!mongoose.Types.ObjectId.isValid(warehouseIdStr)) {
            return NextResponse.json({ error: "Invalid warehouseId" }, { status: 400 });
        }

        const guard = guardWarehouseParam(warehouseIdStr, isSuperAdmin, assignedWarehouseIds);
        if (guard) return guard;

        await dbConnect();

        const { totalRestockingPrice, totalCompanyDiscount, breakdown } =
            await computeDailyRestockingAnalytics(warehouseIdStr, from, to);

        return NextResponse.json({ totalRestockingPrice, totalCompanyDiscount, breakdown });
    } catch (error) {
        console.error("daily-restocking API error:", error);
        return NextResponse.json({ error: "Failed to calculate restocking price" }, { status: 500 });
    }
}
