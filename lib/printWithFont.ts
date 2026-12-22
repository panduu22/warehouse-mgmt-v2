"use client";

export async function ensurePrintFontLoaded(): Promise<void> {
    if (typeof document === "undefined" || !("fonts" in document)) return;
    try {
        await Promise.all([
            document.fonts.load('400 12px "AdithyaPrintSerif"'),
            document.fonts.load('600 12px "AdithyaPrintSerif"'),
            document.fonts.load('700 12px "AdithyaPrintSerif"'),
        ]);
        await document.fonts.ready;
    } catch {
        // Never block printing if FontFaceSet check fails
    }
}

export async function triggerPrint(): Promise<void> {
    await ensurePrintFontLoaded();
    if (typeof window !== "undefined" && typeof window.print === "function") {
        window.print();
    }
}
