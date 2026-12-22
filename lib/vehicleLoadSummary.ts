import { parsePack, toPacksAndBottles } from "@/lib/stock-utils";

export interface ActiveLoadSummary {
    hasActiveTrip: boolean;
    activeTripId?: string;
    casesLoaded: number;
    looseBottles: number;
    totalBottles: number;
    expectedSales: number;
}

/**
 * Calculates total cases loaded (handling per-product bottlesPerPack and loose bottles)
 * and expected total selling value at each product's applicable Sale Price for an active trip.
 * Returned/unloaded stock (qtyReturned) is excluded.
 */
export function calculateActiveTripLoadSummary(trip: any): ActiveLoadSummary {
    if (!trip || !Array.isArray(trip.loadedItems)) {
        return {
            hasActiveTrip: false,
            casesLoaded: 0,
            looseBottles: 0,
            totalBottles: 0,
            expectedSales: 0,
        };
    }

    const productBuckets = new Map<string, { bottles: number; bpp: number; packPrice: number }>();

    for (const item of trip.loadedItems) {
        const product = item?.productId;
        if (!product || typeof product !== "object") continue;

        const qtyLoaded = Math.round(Number(item.qtyLoaded || 0));
        const qtyReturned = Math.round(Number(item.qtyReturned || 0));
        const netBottles = Math.max(0, qtyLoaded - qtyReturned);
        if (netBottles <= 0) continue;

        const rawBpp = Number(product.bottlesPerPack);
        const bpp = rawBpp > 0 ? rawBpp : parsePack(product.pack, product.name);
        const packPrice = Number(product.salePrice) || Number(product.price) || 0;
        const key = product._id ? product._id.toString() : `${product.name || ""}|${product.pack || ""}|${bpp}`;

        const existing = productBuckets.get(key);
        if (existing) {
            existing.bottles += netBottles;
        } else {
            productBuckets.set(key, { bottles: netBottles, bpp, packPrice });
        }
    }

    let casesLoaded = 0;
    let looseBottles = 0;
    let totalBottles = 0;
    let expectedSales = 0;

    for (const { bottles, bpp, packPrice } of productBuckets.values()) {
        const { packs, bottles: remBottles } = toPacksAndBottles(bottles, bpp);
        casesLoaded += packs;
        looseBottles += remBottles;
        totalBottles += bottles;
        expectedSales += (packs * packPrice) + (remBottles * (packPrice / bpp));
    }

    return {
        hasActiveTrip: true,
        activeTripId: trip._id ? trip._id.toString() : undefined,
        casesLoaded,
        looseBottles,
        totalBottles,
        expectedSales: Math.round(expectedSales),
    };
}
