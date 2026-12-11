import { formatIST, isoDateIST } from "@/lib/dateUtils";

export interface TripDateGroup<T = any> {
    dateKey: string;
    label: string;
    trips: T[];
}

/**
 * Groups trips by their creation date (createdAt) in Asia/Kolkata (IST).
 * - Date groups are ordered newest to oldest.
 * - Trips within each date group are sorted by createdAt using sortOrder ("desc" | "asc").
 * - Labels use "DD Month YYYY" with "(Today)" or "(Yesterday)" suffixes.
 */
export function groupTripsByDateIST<T extends { createdAt: string | Date }>(
    trips: T[],
    sortOrder: "desc" | "asc" = "desc",
    now: Date = new Date()
): TripDateGroup<T>[] {
    if (!Array.isArray(trips) || trips.length === 0) return [];

    const todayKey = isoDateIST(now);
    const yesterdayKey = isoDateIST(new Date(now.getTime() - 86_400_000));

    const groupsMap = new Map<string, { formattedDate: string; trips: T[] }>();

    for (const trip of trips) {
        const createdDate = new Date(trip.createdAt);
        const dateKey = isoDateIST(createdDate);
        let group = groupsMap.get(dateKey);
        if (!group) {
            const formattedDate = formatIST(createdDate, {
                day: "2-digit",
                month: "long",
                year: "numeric",
            });
            group = { formattedDate, trips: [] };
            groupsMap.set(dateKey, group);
        }
        group.trips.push(trip);
    }

    const sortedDateKeys = Array.from(groupsMap.keys()).sort((a, b) => b.localeCompare(a));

    return sortedDateKeys.map((dateKey) => {
        const group = groupsMap.get(dateKey)!;
        const sortedTrips = [...group.trips].sort((a, b) => {
            const timeA = new Date(a.createdAt).getTime();
            const timeB = new Date(b.createdAt).getTime();
            return sortOrder === "desc" ? timeB - timeA : timeA - timeB;
        });

        let label = group.formattedDate;
        if (dateKey === todayKey) {
            label = `${group.formattedDate} (Today)`;
        } else if (dateKey === yesterdayKey) {
            label = `${group.formattedDate} (Yesterday)`;
        }

        return {
            dateKey,
            label,
            trips: sortedTrips,
        };
    });
}
