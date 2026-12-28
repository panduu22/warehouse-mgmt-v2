import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import Bill from "@/models/Bill";
import Trip from "@/models/Trip";
import Restock from "@/models/Restock";
import Product from "@/models/Product";
import VehiclePayment from "@/models/VehiclePayment";
import User from "@/models/User";
import mongoose from "mongoose";
import { requireWarehouseAccess, guardWarehouseParam } from "@/lib/warehouseAccess";
import { requireWarehouseAdmin } from "@/lib/roleCheck";
import { getTopVehiclesBySales } from "@/lib/dashboardTopVehicles";
import { getTopSellingProducts } from "@/lib/dashboardTopProducts";
import { getMostReturnedItems } from "@/lib/dashboardMostReturned";
import { getMostRestockedItems } from "@/lib/dashboardMostRestocked";
import { getActiveVehicleLoadingSummary } from "@/lib/vehicleLoadSummary";

export async function GET(req: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

        const adminDenied = requireWarehouseAdmin(session);
        if (adminDenied) return adminDenied;

        // ── RBAC ──────────────────────────────────────────────────────────────
        const { denied, isSuperAdmin, assignedWarehouseIds } = await requireWarehouseAccess(session);
        if (denied) return denied;

        await dbConnect();

        // Defense-in-depth: confirm live DB role is SUPER_ADMIN or WAREHOUSE_ADMIN
        const callerEmail = (session.user as any)?.email?.trim().toLowerCase();
        const callerUser = callerEmail
            ? await User.findOne({ email: callerEmail }).select("role isActive").lean() as any
            : null;
        if (!callerUser || callerUser.isActive === false || (callerUser.role !== "SUPER_ADMIN" && callerUser.role !== "WAREHOUSE_ADMIN")) {
            return NextResponse.json(
                { error: "Forbidden: Dashboard access is restricted to administrators." },
                { status: 403 }
            );
        }
        const url = new URL(req.url);
        
        const warehouseIdStr = url.searchParams.get("warehouseId");
        const startDateStr = url.searchParams.get("startDate");
        const endDateStr = url.searchParams.get("endDate");
        const compareStartDateStr = url.searchParams.get("compareStartDate");
        const compareEndDateStr = url.searchParams.get("compareEndDate");

        // ── Warehouse filter with RBAC ────────────────────────────────────────────
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let warehouseFilter: any = {};
        if (warehouseIdStr && warehouseIdStr !== "ALL") {
            // Validate the requested warehouse against RBAC
            const guard = guardWarehouseParam(warehouseIdStr, isSuperAdmin, assignedWarehouseIds);
            if (guard) return guard;
            warehouseFilter.warehouseId = new mongoose.Types.ObjectId(warehouseIdStr);
        } else if (warehouseIdStr === "ALL") {
            // Only SUPER_ADMIN can query ALL warehouses
            if (!isSuperAdmin) {
                return NextResponse.json({ error: "Unauthorized for all warehouses" }, { status: 403 });
            }
        } else if (!isSuperAdmin) {
            // No warehouseId param — restrict to assigned warehouse
            if (assignedWarehouseIds.length > 0) {
                warehouseFilter.warehouseId = new mongoose.Types.ObjectId(assignedWarehouseIds[0]);
            }
        }

        // Helper: parse a YYYY-MM-DD or ISO string into UTC day start/end
        // Bills store generatedAt as new Date("YYYY-MM-DD") = UTC midnight
        // so we must also use UTC midnight boundaries here
        const parseDateUTCStart = (dateStr: string): Date => {
            // Extract just the date portion (YYYY-MM-DD) and build UTC midnight
            const datePart = dateStr.split("T")[0];
            return new Date(`${datePart}T00:00:00.000Z`);
        };
        const parseDateUTCEnd = (dateStr: string): Date => {
            const datePart = dateStr.split("T")[0];
            return new Date(`${datePart}T23:59:59.999Z`);
        };

        const now = new Date();
        const todayUTC = now.toISOString().split("T")[0];
        const startDate = startDateStr ? parseDateUTCStart(startDateStr) : parseDateUTCStart(todayUTC);
        const endDate = endDateStr ? parseDateUTCEnd(endDateStr) : parseDateUTCEnd(todayUTC);

        const primaryDateFilter = { $gte: startDate, $lte: endDate };
        
        const compareEnabled = !!(compareStartDateStr && compareEndDateStr);
        const compareStartDate = compareEnabled ? parseDateUTCStart(compareStartDateStr!) : undefined;
        const compareEndDate = compareEnabled ? parseDateUTCEnd(compareEndDateStr!) : undefined;
        
        const compareDateFilter = compareEnabled ? { $gte: compareStartDate, $lte: compareEndDate } : null;

        const [
            primaryBills, compareBills,
            primaryRestocks, compareRestocks,
            primaryTrips, compareTrips,
            currentActiveTrips, currentPendingVerifications,
            topProductsAgg, topVehiclesAgg, mostRestockedAgg, mostReturnedAgg,
            productsList,
            recentActivityTrips, recentActivityBills, recentActivityRestocks,
            totalOutstandingAgg, collectedTodayAgg, allCollectedAgg,
            vehiclesWithPendingAgg, todayOutstandingAgg,
            activeVehicleLoading
        ] = await Promise.all([
            // Primary Bills (Sales)
            Bill.aggregate([
                { $match: { ...warehouseFilter, generatedAt: primaryDateFilter } },
                { $group: { _id: null, total: { $sum: "$totalAmount" }, count: { $sum: 1 } } }
            ]),
            // Compare Bills
            compareEnabled ? Bill.aggregate([
                { $match: { ...warehouseFilter, generatedAt: compareDateFilter } },
                { $group: { _id: null, total: { $sum: "$totalAmount" }, count: { $sum: 1 } } }
            ]) : Promise.resolve([]),
            
            // Primary Restocks
            Restock.countDocuments({ ...warehouseFilter, createdAt: primaryDateFilter }),
            // Compare Restocks
            compareEnabled ? Restock.countDocuments({ ...warehouseFilter, createdAt: compareDateFilter }) : Promise.resolve(0),
            
            // Primary Trips (Count)
            Trip.countDocuments({ ...warehouseFilter, createdAt: primaryDateFilter }),
            // Compare Trips (Count)
            compareEnabled ? Trip.countDocuments({ ...warehouseFilter, createdAt: compareDateFilter }) : Promise.resolve(0),
            
            // Live Status counts (Not date filtered, represents current snapshot)
            Trip.countDocuments({ ...warehouseFilter, status: "LOADED" }),
            Trip.countDocuments({ ...warehouseFilter, status: "RETURNED" }),

            // Top Products (ranked by Cases Sold descending in primary period)
            getTopSellingProducts({ ...warehouseFilter, generatedAt: primaryDateFilter }),

            // Top Vehicles (By Sales Value generated in primary period)
            getTopVehiclesBySales({ ...warehouseFilter, generatedAt: primaryDateFilter }, 5),

            // Most Restocked
            getMostRestockedItems(warehouseFilter, primaryDateFilter, 5),

            // Most Returned Products
            getMostReturnedItems(warehouseFilter, primaryDateFilter, 5),

            // Fetch products for stock value and low stock
            Product.find(warehouseFilter).lean(),

            // Recent Activity limited to Primary Date Filter
            Trip.find({ ...warehouseFilter, updatedAt: primaryDateFilter }).sort({ updatedAt: -1 }).limit(10).populate("vehicleId").lean(),
            Bill.find({ ...warehouseFilter, generatedAt: primaryDateFilter }).sort({ generatedAt: -1 }).limit(10).lean(),
            Restock.find({ ...warehouseFilter, createdAt: primaryDateFilter }).sort({ createdAt: -1 }).limit(10).lean(),

            // Balance Stats: Total outstanding (all unpaid trip balances)
            Trip.aggregate([
                { $match: { ...warehouseFilter, status: "VERIFIED", balanceAmount: { $gt: 0 } } },
                { $group: { _id: null, total: { $sum: "$balanceAmount" } } }
            ]),
            // Balance collected today (VehiclePayments in primary date range)
            VehiclePayment.aggregate([
                { $match: { ...warehouseFilter, collectedAt: primaryDateFilter } },
                { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } }
            ]),
            // All VehiclePayments ever (to subtract from outstanding)
            VehiclePayment.aggregate([
                { $match: warehouseFilter },
                { $group: { _id: null, total: { $sum: "$amount" } } }
            ]),
            // Vehicles with pending balance (count)
            Trip.aggregate([
                { $match: { ...warehouseFilter, status: "VERIFIED", balanceAmount: { $gt: 0 } } },
                { $group: { _id: "$vehicleId" } },
                { $count: "count" }
            ]),
            // Today's outstanding balance (new balance created in primary date range)
            Trip.aggregate([
                { $match: { ...warehouseFilter, status: "VERIFIED", balanceAmount: { $gt: 0 },
                    $or: [
                        { endTime: primaryDateFilter },
                        { updatedAt: primaryDateFilter }
                    ]
                } },
                { $group: { _id: null, total: { $sum: "$balanceAmount" } } }
            ]),
            getActiveVehicleLoadingSummary(warehouseFilter),
        ]);

        // Process Products for names and stock snapshot
        let totalStockValue = 0;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const lowStockItems: any[] = [];
        const productMap = new Map();

        productsList.forEach(p => {
            productMap.set(p._id.toString(), { name: p.name, pack: p.pack, flavour: p.flavour });
            const qty = p.quantity || 0;
            const bpp = p.bottlesPerPack || 1;
            const price = p.price || p.salePrice || 0;
            totalStockValue += (qty * price) / bpp;
            
            if (qty < 20) {
                lowStockItems.push({
                    _id: p._id.toString(),
                    name: p.name,
                    pack: p.pack,
                    flavour: p.flavour,
                    quantity: qty,
                    bottlesPerPack: bpp
                });
            }
        });
        
        // Sort low stock by quantity (lowest first)
        lowStockItems.sort((a, b) => a.quantity - b.quantity).slice(0, 5);

        // Enhance Most Restocked and Most Returned with Product Names
        const enhancedMostRestocked = mostRestockedAgg;

        const enhancedMostReturned = mostReturnedAgg;

        // Combine Recent Activity
        const combinedActivity = [
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ...recentActivityTrips.map((t: any) => ({
                id: t._id.toString(), type: "TRIP", title: `Trip ${t.status}`, subtitle: `Vehicle: ${t.vehicleId?.number || 'Unknown'}`, status: t.status, date: t.updatedAt
            })),
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ...recentActivityBills.map((b: any) => ({
                id: b._id.toString(), type: "BILL", title: `Invoice Generated`, subtitle: `₹${b.totalAmount.toLocaleString()}`, status: "COMPLETED", date: b.generatedAt
            })),
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ...recentActivityRestocks.map((r: any) => ({
                id: r._id.toString(), type: "RESTOCK", title: `Stock Added`, subtitle: r.restockId || 'Manual Restock', status: "COMPLETED", date: r.createdAt
            }))
        ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 10);

        // Calculate KPI Growths
        const calculateGrowth = (current: number, previous: number) => {
            if (!compareEnabled) return undefined;
            if (previous === 0) return current > 0 ? 100 : 0;
            return Number((((current - previous) / previous) * 100).toFixed(1));
        };

        const primarySales = primaryBills[0]?.total || 0;
        const compareSales = compareBills[0]?.total || 0;
        
        const primaryInvoices = primaryBills[0]?.count || 0;
        const compareInvoices = compareBills[0]?.count || 0;

        // Balance widget stats
        const totalAllOutstanding = (totalOutstandingAgg[0]?.total || 0);
        const totalAllCollected = (allCollectedAgg[0]?.total || 0);
        const netOutstandingBalance = Math.max(0, totalAllOutstanding - totalAllCollected);
        const collectedToday = collectedTodayAgg[0]?.total || 0;
        const vehiclesWithPending = vehiclesWithPendingAgg[0]?.count || 0;
        const todayOutstanding = todayOutstandingAgg[0]?.total || 0;

        return NextResponse.json({
            metrics: {
                sales: { current: primarySales, growth: calculateGrowth(primarySales, compareSales) },
                invoices: { current: primaryInvoices, growth: calculateGrowth(primaryInvoices, compareInvoices) },
                restocks: { current: primaryRestocks, growth: calculateGrowth(primaryRestocks, compareRestocks) },
                trips: { current: primaryTrips, growth: calculateGrowth(primaryTrips, compareTrips) },
                activeTrips: currentActiveTrips,
                pendingVerifications: currentPendingVerifications,
            },
            totalStockValue,
            lowStockItems: lowStockItems.slice(0, 5),
            topProducts: topProductsAgg,
            topVehicles: topVehiclesAgg,
            mostRestocked: enhancedMostRestocked,
            mostReturned: enhancedMostReturned,
            recentActivity: combinedActivity,
            balanceStats: {
                totalOutstandingBalance: netOutstandingBalance,
                todayOutstandingBalance: todayOutstanding,
                totalCollectedToday: collectedToday,
                vehiclesWithPendingBalance: vehiclesWithPending,
            },
            activeVehicleLoading,
        });

    } catch (error) {
        console.error("Dashboard Stats API Error:", error);
        return NextResponse.json({ error: "Failed to fetch dashboard stats" }, { status: 500 });
    }
}
