import Restock from "@/models/Restock";
import { parsePack, toPacksAndBottles } from "@/lib/stock-utils";

export interface MostRestockedItemEntry {
    _id: string;
    qtyAdded: number;
    casesRestocked: number;
    looseBottles: number;
    bottlesPerPack: number;
    product: {
        name: string;
        pack: string;
        flavour: string;
    };
}

/**
 * Aggregates the top restocked products from Restock documents (`items.qtyAdded`).
 *
 * - Ranks strictly by total restocked bottles (`qtyAdded`) descending.
 * - Uses each product's `bottlesPerPack` (from `products` collection, falling back to
 *   the restock item's snapshot `bottlesPerPack` or `parsePack`) to convert bottles into
 *   `casesRestocked` and `looseBottles`.
 */
export async function getMostRestockedItems(
    warehouseFilter: Record<string, any>,
    dateFilter: { $gte: Date; $lte: Date },
    limit = 5
): Promise<MostRestockedItemEntry[]> {
    const agg = await Restock.aggregate([
        {
            $match: {
                ...warehouseFilter,
                createdAt: dateFilter,
            },
        },
        { $unwind: "$items" },
        { $match: { "items.qtyAdded": { $gt: 0 } } },
        {
            $group: {
                _id: "$items.productId",
                qtyAdded: { $sum: "$items.qtyAdded" },
                itemBpp: { $first: "$items.bottlesPerPack" },
                itemPack: { $first: "$items.pack" },
                itemFlavour: { $first: "$items.flavour" },
            },
        },
        { $match: { qtyAdded: { $gt: 0 } } },
        { $sort: { qtyAdded: -1 } },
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
        const qtyAdded = Number(r.qtyAdded) || 0;
        const pack = r.productDoc?.pack || r.itemPack || "";
        const flavour = r.productDoc?.flavour || r.itemFlavour || "";
        const name = r.productDoc?.name || [pack, flavour].filter(Boolean).join(" ") || "Unknown Product";

        const bpp =
            r.productDoc?.bottlesPerPack && Number(r.productDoc.bottlesPerPack) > 0
                ? Number(r.productDoc.bottlesPerPack)
                : r.itemBpp && Number(r.itemBpp) > 0
                ? Number(r.itemBpp)
                : parsePack(pack, name);

        const { packs, bottles } = toPacksAndBottles(qtyAdded, bpp);

        return {
            _id: r._id?.toString() || "",
            qtyAdded,
            casesRestocked: packs,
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
