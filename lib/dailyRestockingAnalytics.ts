import mongoose from "mongoose";
import Restock from "@/models/Restock";
import Product from "@/models/Product";

export interface DailyRestockingAnalyticsResult {
    totalRestockingPrice: number;
    totalCompanyDiscount: number;
    breakdown: { date: string; amount: number }[];
    discountBreakdown: { date: string; amount: number }[];
}

/**
 * Computes net restocking cost, total company discount, and daily IST breakdowns
 * for all confirmed restocks in the given warehouse and inclusive IST date range.
 */
export async function computeDailyRestockingAnalytics(
    warehouseIdStr: string,
    from: string,
    to: string
): Promise<DailyRestockingAnalyticsResult> {
    const warehouseOid = new mongoose.Types.ObjectId(warehouseIdStr);

    // IST date range (full day inclusive)
    const fromDate = new Date(`${from}T00:00:00+05:30`);
    const toDate = new Date(`${to}T23:59:59.999+05:30`);

    const restocks = await Restock.find({
        warehouseId: warehouseOid,
        status: "CONFIRMED",
        createdAt: { $gte: fromDate, $lte: toDate },
    }).lean();

    if (restocks.length === 0) {
        return {
            totalRestockingPrice: 0,
            totalCompanyDiscount: 0,
            breakdown: [],
            discountBreakdown: [],
        };
    }

    const productIds = [
        ...new Set(
            restocks.flatMap((r) => r.items.map((i: any) => i.productId.toString()))
        ),
    ].map((id) => new mongoose.Types.ObjectId(id));

    const products = await Product.find(
        { _id: { $in: productIds }, warehouseId: warehouseOid },
        { invoiceCost: 1, bottlesPerPack: 1 }
    ).lean();

    const productMap = new Map(products.map((p: any) => [p._id.toString(), p]));

    let totalRestockingPrice = 0;
    let totalCompanyDiscount = 0;
    const breakdownMap = new Map<string, number>();
    const discountBreakdownMap = new Map<string, number>();

    for (const restock of restocks) {
        const dateObj = new Date(restock.createdAt);
        const istDateStr = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Kolkata",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
        }).format(dateObj);

        let restockGrossCost = 0;
        let itemDiscountSum = 0;
        let itemTaxSum = 0;

        for (const item of restock.items as any[]) {
            const prod = productMap.get(item.productId.toString());
            const invoiceCost = prod?.invoiceCost ?? 0;
            const bottlesPerPack = prod?.bottlesPerPack ?? item.bottlesPerPack ?? 1;
            const qty = item.qtyAdded ?? 0;
            const packs = Math.floor(qty / bottlesPerPack);
            const bottles = qty % bottlesPerPack;
            restockGrossCost +=
                packs * invoiceCost + bottles * (invoiceCost / bottlesPerPack);
            itemDiscountSum += Math.max(0, Number(item.discountAmount) || 0);
            itemTaxSum += Math.max(0, Number(item.taxAmount) || 0);
        }

        const rawDiscount =
            itemDiscountSum > 0
                ? itemDiscountSum
                : Math.max(0, Number((restock as any).companyDiscount) || 0);
        const rawTax =
            itemTaxSum > 0
                ? itemTaxSum
                : Math.max(0, Number((restock as any).taxAmount) || 0);
        const discount = Math.min(restockGrossCost, Math.round(rawDiscount * 100) / 100);
        const tax = Math.min(
            Math.max(0, restockGrossCost - discount),
            Math.round(rawTax * 100) / 100
        );
        const restockCost =
            Math.round(Math.max(0, restockGrossCost - discount - tax) * 100) / 100;

        totalCompanyDiscount = Math.round((totalCompanyDiscount + discount) * 100) / 100;
        totalRestockingPrice = Math.round((totalRestockingPrice + restockCost) * 100) / 100;

        breakdownMap.set(
            istDateStr,
            Math.round(((breakdownMap.get(istDateStr) || 0) + restockCost) * 100) / 100
        );
        discountBreakdownMap.set(
            istDateStr,
            Math.round(((discountBreakdownMap.get(istDateStr) || 0) + discount) * 100) / 100
        );
    }

    const breakdown = Array.from(breakdownMap.entries())
        .map(([date, amount]) => ({ date, amount }))
        .sort((a, b) => a.date.localeCompare(b.date));

    const discountBreakdown = Array.from(discountBreakdownMap.entries())
        .map(([date, amount]) => ({ date, amount }))
        .sort((a, b) => a.date.localeCompare(b.date));

    return {
        totalRestockingPrice,
        totalCompanyDiscount,
        breakdown,
        discountBreakdown,
    };
}
