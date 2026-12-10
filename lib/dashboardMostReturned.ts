import Trip from "@/models/Trip";
import { parsePack, toPacksAndBottles } from "@/lib/stock-utils";

export interface MostReturnedItemEntry {
    _id: string;
    qtyReturned: number;
    casesReturned: number;
    looseBottles: number;
    bottlesPerPack: number;
    product: {
        name: string;
        pack: string;
        flavour: string;
    };
}

/**
 * Aggregates the top returned products from Trip documents (`loadedItems.qtyReturned`).
 *
 * - Reads actual `qtyReturned` values stored on `loadedItems` for `RETURNED` / `VERIFIED` trips.
 * - Filters out items with `qtyReturned <= 0` so products with no returns are never included.
 * - Ranks strictly by total returned bottles (`qtyReturned`) descending.
 * - Converts `qtyReturned` into `casesReturned` and `looseBottles` using each product's `bottlesPerPack`.
 */
export async function getMostReturnedItems(
    warehouseFilter: Record<string, any>,
    dateFilter: { $gte: Date; $lte: Date },
    limit = 5
): Promise<MostReturnedItemEntry[]> {
    const agg = await Trip.aggregate([
        {
            $match: {
                ...warehouseFilter,
                status: { $in: ["RETURNED", "VERIFIED"] },
                $or: [
                    { endTime: dateFilter },
                    { endTime: { $exists: false }, createdAt: dateFilter },
                    { endTime: null, createdAt: dateFilter },
                ],
            },
        },
        { $unwind: "$loadedItems" },
        { $match: { "loadedItems.qtyReturned": { $gt: 0 } } },
        {
            $group: {
                _id: "$loadedItems.productId",
                qtyReturned: { $sum: "$loadedItems.qtyReturned" },
            },
        },
        { $match: { qtyReturned: { $gt: 0 } } },
        { $sort: { qtyReturned: -1 } },
        { $limit: limit },
        {
            $lookup: {
                from: "products",
                localField: "_id",
                foreignField: "_id",
                as: "productDoc",
            },
        },
        {
            $unwind: {
                path: "$productDoc",
                preserveNullAndEmptyArrays: true,
            },
        },
    ]);

    return agg.map((r) => {
        const qtyReturned = Number(r.qtyReturned) || 0;
        const name = r.productDoc?.name || "Unknown Product";
        const pack = r.productDoc?.pack || "";
        const flavour = r.productDoc?.flavour || "";
        const bpp =
            r.productDoc?.bottlesPerPack && Number(r.productDoc.bottlesPerPack) > 0
                ? Number(r.productDoc.bottlesPerPack)
                : parsePack(pack, name);

        const { packs, bottles } = toPacksAndBottles(qtyReturned, bpp);

        return {
            _id: r._id?.toString() || "",
            qtyReturned,
            casesReturned: packs,
            looseBottles: bottles,
            bottlesPerPack: bpp,
            product: {
                name,
                pack,
                flavour,
            },
        };
    });
}
