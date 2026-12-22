"use client";

import { useEffect } from "react";
import { ensurePrintFontLoaded } from "@/lib/printWithFont";

export function PrintFontLoader() {
    useEffect(() => {
        ensurePrintFontLoaded();
    }, []);

    return null;
}
