import Bill from "@/models/Bill";
import { parsePack, toPacksAndBottles } from "@/lib/stock-utils";

export interface TopVehicleSalesEntry {
    _id: string;
    number: string;
    driver: string;
    totalSales: number;
    tripCount: number;
    casesSold: number;
    looseBottles: number;
}

/**
 * Aggregates Top Vehicles by Sales from Bill documents matching `matchFilter`.
 *
 * Safeguards:
 * - Each Bill corresponds 1-to-1 with a Trip (`tripId` is unique on Bill), and `totalAmount`
 *   is summed once per Bill (never multiplied by line items).
 * - Cases sold are computed from actual sold bottles (`normalQty + schemeQty`) using each
 *   product's `bottlesPerPack` configuration and `toPacksAndBottles()` from `lib/stock-utils.ts`.
 * - Product quantities for the same vehicle are grouped by product + `bottlesPerPack` before
 *   converting via `toPacksAndBottles()`, so loose bottles of the same product across trips
 *   accumulate accurately into full cases + remainder bottles.
 */
export async function getTopVehiclesBySales(
    matchFilter: Record<string, any>,
    limit = 5
): Promise<TopVehicleSalesEntry[]> {
    const bills = await Bill.aggregate([
        { $match: matchFilter },
        { $lookup: { from: "trips", localField: "tripId", foreignField: "_id", as: "trip" } },
        { $unwind: "$trip" },
        { $lookup: { from: "vehicles", localField: "trip.vehicleId", foreignField: "_id", as: "vehicle" } },
        { $unwind: "$vehicle" },
        {
            $project: {
                _id: 1,
                tripId: "$trip._id",
                totalAmount: 1,
                items: {
                    $map: {
                        input: { $ifNull: ["$items", []] },
                        as: "item",
                        in: {
                            name: "$$item.name",
                            pack: "$$item.pack",
                            flavour: "$$item.flavour",
                            normalQty: "$$item.normalQty",
                            schemeQty: "$$item.schemeQty",
                            bottlesPerPack: "$$item.bottlesPerPack",
                        },
                    },
                },
                vehicleId: "$vehicle._id",
                vehicleNumber: "$vehicle.number",
                vehicleDriver: "$vehicle.driverName",
            },
        },
    ]);

    const vehicleMap = new Map<
        string,
        {
            _id: string;
            number: string;
            driver: string;
            totalSales: number;
            tripIds: Set<string>;
            billIds: Set<string>;
            productBottles: Map<string, { bottles: number; bpp: number }>;
        }
    >();

    for (const bill of bills) {
        const billIdStr = bill._id?.toString();
        const vehicleIdStr = bill.vehicleId?.toString();
        if (!vehicleIdStr || !billIdStr) continue;

        let entry = vehicleMap.get(vehicleIdStr);
        if (!entry) {
            entry = {
                _id: vehicleIdStr,
                number: bill.vehicleNumber || "Unknown",
                driver: bill.vehicleDriver || "",
                totalSales: 0,
                tripIds: new Set<string>(),
                billIds: new Set<string>(),
                productBottles: new Map(),
            };
            vehicleMap.set(vehicleIdStr, entry);
        }

        // Prevent duplicate counting if a bill/trip somehow appeared more than once
        if (entry.billIds.has(billIdStr)) continue;
        entry.billIds.add(billIdStr);

        if (bill.tripId) {
            entry.tripIds.add(bill.tripId.toString());
        }
        entry.totalSales += Number(bill.totalAmount) || 0;

        for (const item of bill.items || []) {
            const soldBottles = (Number(item.normalQty) || 0) + (Number(item.schemeQty) || 0);
            if (soldBottles <= 0) continue;

            const bpp =
                item.bottlesPerPack && Number(item.bottlesPerPack) > 0
                    ? Number(item.bottlesPerPack)
                    : parsePack(item.pack, item.name);

            const productKey = `${item.name || ""}|${item.pack || ""}|${item.flavour || ""}|${bpp}`;
            const existingProd = entry.productBottles.get(productKey);
            if (existingProd) {
                existingProd.bottles += soldBottles;
            } else {
                entry.productBottles.set(productKey, { bottles: soldBottles, bpp });
            }
        }
    }

    const results: TopVehicleSalesEntry[] = [];
    for (const entry of vehicleMap.values()) {
        let casesSold = 0;
        let looseBottles = 0;

        for (const { bottles, bpp } of entry.productBottles.values()) {
            const converted = toPacksAndBottles(bottles, bpp);
            casesSold += converted.packs;
            looseBottles += converted.bottles;
        }

        results.push({
            _id: entry._id,
            number: entry.number,
            driver: entry.driver,
            totalSales: entry.totalSales,
            tripCount: entry.tripIds.size,
            casesSold,
            looseBottles,
        });
    }

    results.sort((a, b) => b.totalSales - a.totalSales);
    return results.slice(0, limit);
}
