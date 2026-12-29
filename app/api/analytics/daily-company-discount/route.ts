import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";
import mongoose from "mongoose";
import { requireWarehouseAccess, guardWarehouseParam } from "@/lib/warehouseAccess";
import { requireWarehouseAdmin } from "@/lib/roleCheck";
import { computeDailyRestockingAnalytics } from "@/lib/dailyRestockingAnalytics";

export const dynamic = "force-dynamic";

/**
 * GET /api/analytics/daily-company-discount?warehouseId=...&from=YYYY-MM-DD&to=YYYY-MM-DD
 * Restricted to SUPER_ADMIN and WAREHOUSE_ADMIN. STAFF receives 403.
 * Returns: { totalCompanyDiscount: number, breakdown: { date: string, amount: number }[] }
 */
export async function GET(req: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

        const adminDenied = requireWarehouseAdmin(session);
        if (adminDenied) return adminDenied;

        const { denied, isSuperAdmin, assignedWarehouseIds } = await requireWarehouseAccess(session);
        if (denied) return denied;

        const url = new URL(req.url);
        const warehouseIdStr = url.searchParams.get("warehouseId");
        const from = url.searchParams.get("from");
        const to = url.searchParams.get("to");

        if (!warehouseIdStr || !from || !to) {
            return NextResponse.json(
                { error: "Missing required params: warehouseId, from, to" },
                { status: 400 }
            );
        }
        if (!mongoose.Types.ObjectId.isValid(warehouseIdStr)) {
            return NextResponse.json({ error: "Invalid warehouseId" }, { status: 400 });
        }

        const guard = guardWarehouseParam(warehouseIdStr, isSuperAdmin, assignedWarehouseIds);
        if (guard) return guard;

        await dbConnect();

        // Defense-in-depth: verify live DB role is SUPER_ADMIN or WAREHOUSE_ADMIN
        const callerEmail = (session.user as any)?.email?.trim().toLowerCase();
        const callerUser = callerEmail
            ? ((await User.findOne({ email: callerEmail }).select("role isActive").lean()) as any)
            : null;
        if (
            !callerUser ||
            callerUser.isActive === false ||
            (callerUser.role !== "SUPER_ADMIN" && callerUser.role !== "WAREHOUSE_ADMIN")
        ) {
            return NextResponse.json(
                { error: "Forbidden: Company Discount is restricted to administrators." },
                { status: 403 }
            );
        }

        const { totalCompanyDiscount, discountBreakdown } =
            await computeDailyRestockingAnalytics(warehouseIdStr, from, to);

        return NextResponse.json({
            totalCompanyDiscount,
            breakdown: discountBreakdown,
        });
    } catch (error) {
        console.error("daily-company-discount API error:", error);
        return NextResponse.json(
            { error: "Failed to calculate company discount" },
            { status: 500 }
        );
    }
}
