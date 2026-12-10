import Bill from "@/models/Bill";
import { parsePack, toPacksAndBottles } from "@/lib/stock-utils";

export interface TopSellingProductEntry {
    _id: string;
    name: string;
    pack: string;
    flavour: string;
    bottlesPerPack: number;
    totalBottles: number;
    casesSold: number;
    looseBottles: number;
    totalSales: number;
    rank: number;
}

/**
 * Aggregates Top Selling Products from Bill documents matching `matchFilter`.
 *
 * - Sums BOTH `normalQty` and `schemeQty` (fixes the bug where scheme-only sales showed 0 units).
 * - Uses each product's actual `bottlesPerPack` (with `parsePack` fallback only if missing/0).
 * - Converts total bottles per product into cases + loose bottles via `toPacksAndBottles()`.
 * - Ranks strictly by `casesSold` descending (tie-broken by `looseBottles` descending, then name)
 *   so revenue never influences ranking.
 */
export async function getTopSellingProducts(
    matchFilter: Record<string, any>
): Promise<TopSellingProductEntry[]> {
    const agg = await Bill.aggregate([
        { $match: matchFilter },
        { $unwind: "$items" },
        {
            $group: {
                _id: {
                    name: "$items.name",
                    pack: "$items.pack",
                    flavour: "$items.flavour",
                },
                bottlesPerPack: { $first: "$items.bottlesPerPack" },
                totalBottles: {
                    $sum: {
                        $add: [
                            { $ifNull: ["$items.normalQty", 0] },
                            { $ifNull: ["$items.schemeQty", 0] },
                        ],
                    },
                },
                totalSales: { $sum: { $ifNull: ["$items.total", 0] } },
            },
        },
    ]);

    const products: TopSellingProductEntry[] = agg
        .filter((doc) => (Number(doc.totalBottles) || 0) > 0 || (Number(doc.totalSales) || 0) > 0)
        .map((doc) => {
            const name = doc._id?.name || "Unknown Product";
            const pack = doc._id?.pack || "";
            const flavour = doc._id?.flavour || "";
            const totalBottles = Number(doc.totalBottles) || 0;
            const totalSales = Number(doc.totalSales) || 0;

            const bpp =
                doc.bottlesPerPack && Number(doc.bottlesPerPack) > 0
                    ? Number(doc.bottlesPerPack)
                    : parsePack(pack, name);

            const { packs, bottles } = toPacksAndBottles(totalBottles, bpp);

            return {
                _id: name,
                name,
                pack,
                flavour,
                bottlesPerPack: bpp,
                totalBottles,
                casesSold: packs,
                looseBottles: bottles,
                totalSales,
                rank: 0,
            };
        });

    // Rank strictly by casesSold descending (revenue must NOT influence ranking)
    products.sort((a, b) => {
        if (b.casesSold !== a.casesSold) return b.casesSold - a.casesSold;
        if (b.looseBottles !== a.looseBottles) return b.looseBottles - a.looseBottles;
        return a.name.localeCompare(b.name);
    });

    return products.map((p, idx) => ({
        ...p,
        rank: idx + 1,
    }));
}
