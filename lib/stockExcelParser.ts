import * as XLSX from "xlsx";
import { parsePack } from "@/lib/stock-utils";

export type StandardField =
    | "pack"
    | "flavour"
    | "productName"
    | "bottlesPerPack"
    | "invoiceCost"
    | "invoiceAmount"
    | "mrp"
    | "salePrice"
    | "salesAmount"
    | "quantity";

export interface ColumnMapping {
    columnIndex: number;
    columnLetter: string;
    excelHeader: string;
    standardField: StandardField;
    note?: string;
}

export interface DetectedSheetInfo {
    sheetName: string;
    headerRowNumber: number; // 1-based Excel row
    columnMappings: ColumnMapping[];
    ambiguousMappings: string[];
    totalDataRows: number;
    validCount: number;
    invalidCount: number;
    duplicateCount: number;
}

export interface IgnoredSheetInfo {
    sheetName: string;
    reason: string;
}

export interface ParsedProductRow {
    rowNumber: number; // 1-based Excel row
    sheetName: string;
    pack: string;
    flavour: string;
    name: string;
    bottlesPerPack: number;
    invoiceCost: number;
    invoiceAmount: number;
    mrp: number;
    salePrice: number;
    salesAmount: number;
    quantity: number;
    displayOrder: number;
}

export interface SkippedRowDetail {
    rowNumber: number;
    sheetName: string;
    productLabel: string;
    reason: string;
    kind: "invalid" | "duplicate";
}

export interface MultiSheetOverlapInfo {
    hasRepeatedProducts: boolean;
    uniqueProductCount: number;
    totalRowsAcrossSheets: number;
    repeatedProductCount: number;
    sampleDifferences: {
        name: string;
        quantitiesBySheet: { sheetName: string; quantity: number }[];
    }[];
}

export interface WorkbookParseResult {
    totalSheetsInWorkbook: number;
    detectedSheets: DetectedSheetInfo[];
    allStockSheetNames: string[];
    selectedSheetNames: string[];
    ignoredSheets: IgnoredSheetInfo[];
    validRows: ParsedProductRow[];
    skippedRows: SkippedRowDetail[];
    totalRowsDetected: number;
    uniqueProductCount: number;
    duplicateCount: number;
    summaryRowsIgnored: number;
    multiSheetOverlap: MultiSheetOverlapInfo;
}

const STANDARD_FIELD_ALIASES: Record<StandardField, string[]> = {
    pack: ["pack", "package", "pack size", "packsize", "size", "volume", "pack name"],
    flavour: ["flavour", "flavor", "variant", "type", "flavour name", "flavor name"],
    productName: ["product", "product name", "item", "item name", "description", "sku name"],
    bottlesPerPack: [
        "bottles/pack",
        "bottles per pack",
        "bottle per pack",
        "bottlesperpack",
        "bottles_per_pack",
        "bottle/pack",
        "bpp",
        "pcs/case",
        "pcs per case",
        "bottles/case",
        "bottles per case",
    ],
    invoiceCost: [
        "invoice cost",
        "invoce cost",
        "invoicecost",
        "invocecost",
        "invoice rate",
        "invoce rate",
        "invoice price",
        "invoce price",
        "cost",
        "purchase price",
        "landing cost",
        "invoice",
    ],
    invoiceAmount: [
        "invoice amount",
        "invoce amount",
        "invoice amt",
        "invoce amt",
        "invoice value",
        "total invoice",
        "total cost",
        "inv amount",
        "inv amt",
    ],
    mrp: ["mrp (base)", "mrp base", "mrp", "base mrp", "label price"],
    salePrice: [
        "sale price",
        "saleprice",
        "selling price",
        "sellingprice",
        "retail price",
        "sale rate",
        "selling rate",
    ],
    salesAmount: [
        "sales amount",
        "sale amount",
        "sales amt",
        "sale amt",
        "sales value",
        "sale value",
        "total sales",
        "total sale",
    ],
    quantity: [
        "total pc",
        "total pcs",
        "totalpc",
        "total_pc",
        "quantity",
        "qty",
        "stock pc",
        "stock pcs",
        "stockpc",
        "stock",
        "balance",
        "closing stock",
        "available stock",
        "bottles",
    ],
};

function colIndexToLetter(idx: number): string {
    let s = "";
    let n = idx;
    while (n >= 0) {
        s = String.fromCharCode((n % 26) + 65) + s;
        n = Math.floor(n / 26) - 1;
    }
    return s;
}

function normalizeHeader(raw: unknown): string {
    return String(raw ?? "")
        .toLowerCase()
        .replace(/[_-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function matchHeaderToField(
    rawHeader: unknown,
    prevMappedField: StandardField | null,
    seenFields: Set<StandardField>
): { field: StandardField; note?: string } | null {
    const norm = normalizeHeader(rawHeader);
    if (!norm) return null;

    // Context-aware disambiguation for generic "Amount" columns
    if (norm === "amount" || norm === "amt" || norm === "value") {
        if (prevMappedField === "invoiceCost" && !seenFields.has("invoiceAmount")) {
            return { field: "invoiceAmount", note: 'Mapped from "Amount" after Invoice Cost' };
        }
        if (prevMappedField === "salePrice" && !seenFields.has("salesAmount")) {
            return { field: "salesAmount", note: 'Mapped from "Amount" after Sale Price' };
        }
        return null;
    }

    // Exact alias match
    for (const [field, aliases] of Object.entries(STANDARD_FIELD_ALIASES) as [StandardField, string[]][]) {
        if (aliases.includes(norm)) return { field };
    }

    // Punctuation-stripped alias match
    const stripped = norm.replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
    for (const [field, aliases] of Object.entries(STANDARD_FIELD_ALIASES) as [StandardField, string[]][]) {
        if (aliases.includes(stripped)) return { field };
    }

    return null;
}

const EXCEL_ERROR_VALUES = new Set(["#REF!", "#DIV/0!", "#VALUE!", "#NAME?", "#N/A", "#NUM!", "#NULL!"]);

function parseNumericCell(
    raw: unknown,
    fieldLabel: string
): { ok: true; value: number; isMissing: boolean } | { ok: false; error: string } {
    if (raw === undefined || raw === null) {
        return { ok: true, value: 0, isMissing: true };
    }
    if (typeof raw === "number") {
        if (!Number.isFinite(raw)) {
            return { ok: false, error: `Invalid ${fieldLabel}: non-finite number` };
        }
        if (raw < 0) {
            return { ok: false, error: `Invalid ${fieldLabel}: negative value (${raw})` };
        }
        return { ok: true, value: raw, isMissing: false };
    }

    const str = String(raw).trim();
    if (str === "") {
        return { ok: true, value: 0, isMissing: true };
    }
    if (EXCEL_ERROR_VALUES.has(str.toUpperCase())) {
        return { ok: false, error: `Invalid ${fieldLabel}: Excel formula error (${str})` };
    }

    const cleaned = str.replace(/[₹$,\s]/g, "");
    const num = Number(cleaned);
    if (!Number.isFinite(num)) {
        return { ok: false, error: `Invalid ${fieldLabel}: "${str}" is not a valid number` };
    }
    if (num < 0) {
        return { ok: false, error: `Invalid ${fieldLabel}: negative value (${str})` };
    }
    return { ok: true, value: num, isMissing: false };
}

function isRowEmpty(row: unknown[]): boolean {
    return row.every((cell) => cell === undefined || cell === null || String(cell).trim() === "");
}

function isSummaryOrFooterRow(
    row: unknown[],
    packRaw: string,
    flavourRaw: string,
    productNameRaw: string
): boolean {
    const candidates = [packRaw, flavourRaw, productNameRaw, String(row[0] ?? "").trim()]
        .map((s) => s.toLowerCase())
        .filter(Boolean);

    for (const text of candidates) {
        if (
            /^(grand\s*total|sub\s*total|subtotal|total\b|summary|page\s+\d+|prepared\s+by|checked\s+by)/i.test(text)
        ) {
            return true;
        }
    }
    return false;
}

const PACK_PREFIXES = [
    "150 ml Tetra",
    "200 ml RGB",
    "250 ml PET",
    "300 ml RGB",
    "330 ml CAN",
    "300 ml CAN",
    "350 ml CAN",
    "400 ml CSD",
    "400 ml PET",
    "500 ml PET",
    "600 ml PET",
    "740 ml",
    "750 ml RGB",
    "750 ml",
    "850 ml",
    "1 Ltr PET",
    "1.2 Ltr",
    "1.25 Ltr PET",
    "1.5 Ltr PET",
    "1.75 Ltr",
    "2 Ltr PET",
    "2.25 Ltr PET",
];

function looksLikePackValue(val: unknown): boolean {
    const s = String(val ?? "").trim();
    if (!s) return false;
    return /\b\d+(\.\d+)?\s*(ml|ltr|l|can|rgb|pet|tetra|csd)\b/i.test(s);
}

const HIGH_PRIORITY_QUANTITY_HEADERS = new Set([
    "total pc",
    "total pcs",
    "totalpc",
    "total_pc",
    "quantity",
    "qty",
]);

function detectHeaderRow(
    matrix: unknown[][]
): { headerRowIndex: number; mappings: ColumnMapping[]; ambiguousMappings: string[] } | null {
    let bestScore = 0;
    let bestResult: { headerRowIndex: number; mappings: ColumnMapping[]; ambiguousMappings: string[] } | null = null;

    const scanLimit = Math.min(matrix.length, 30);
    for (let r = 0; r < scanLimit; r++) {
        const row = matrix[r];
        if (!Array.isArray(row) || isRowEmpty(row)) continue;

        const seenFields = new Set<StandardField>();
        const mappings: ColumnMapping[] = [];
        const ambiguousMappings: string[] = [];
        let prevMappedField: StandardField | null = null;

        for (let c = 0; c < row.length; c++) {
            const excelHeader = String(row[c] ?? "").trim();
            if (!excelHeader) {
                // Check if Column A (or blank header column) contains pack values below
                if (!seenFields.has("pack")) {
                    let packSampleHits = 0;
                    for (let sr = r + 1; sr < Math.min(matrix.length, r + 10); sr++) {
                        if (looksLikePackValue(matrix[sr]?.[c])) packSampleHits++;
                    }
                    if (packSampleHits >= 2) {
                        seenFields.add("pack");
                        const colLetter = colIndexToLetter(c);
                        mappings.push({
                            columnIndex: c,
                            columnLetter: colLetter,
                            excelHeader: `(Column ${colLetter} - Blank Header)`,
                            standardField: "pack",
                            note: "Auto-detected Pack from blank header column",
                        });
                        ambiguousMappings.push(
                            `Column ${colLetter} has a blank header; auto-mapped to Pack based on pack-size values.`
                        );
                        prevMappedField = "pack";
                    }
                }
                continue;
            }

            const matched = matchHeaderToField(excelHeader, prevMappedField, seenFields);
            if (matched) {
                const normHeader = normalizeHeader(excelHeader);
                const colLetter = colIndexToLetter(c);

                // Prefer Total PC / Quantity / Qty over Stock PC when both exist in the same sheet
                if (
                    matched.field === "quantity" &&
                    seenFields.has("quantity") &&
                    HIGH_PRIORITY_QUANTITY_HEADERS.has(normHeader)
                ) {
                    const prevIdx = mappings.findIndex((m) => m.standardField === "quantity");
                    if (prevIdx >= 0 && !HIGH_PRIORITY_QUANTITY_HEADERS.has(normalizeHeader(mappings[prevIdx].excelHeader))) {
                        mappings[prevIdx] = {
                            columnIndex: c,
                            columnLetter: colLetter,
                            excelHeader,
                            standardField: "quantity",
                            note: matched.note,
                        };
                        prevMappedField = "quantity";
                        continue;
                    }
                }

                if (!seenFields.has(matched.field)) {
                    seenFields.add(matched.field);
                    mappings.push({
                        columnIndex: c,
                        columnLetter: colLetter,
                        excelHeader,
                        standardField: matched.field,
                        note: matched.note,
                    });
                    if (matched.note) {
                        ambiguousMappings.push(`Column ${colLetter} ("${excelHeader}"): ${matched.note}.`);
                    }
                    prevMappedField = matched.field;
                } else {
                    prevMappedField = null;
                }
            } else {
                prevMappedField = null;
            }
        }

        const hasIdentity = seenFields.has("pack") || seenFields.has("flavour") || seenFields.has("productName");
        const hasStockOrPrice =
            seenFields.has("quantity") ||
            seenFields.has("invoiceCost") ||
            seenFields.has("salePrice") ||
            seenFields.has("mrp") ||
            seenFields.has("bottlesPerPack");

        if (hasIdentity && hasStockOrPrice && mappings.length >= 2) {
            if (mappings.length > bestScore) {
                bestScore = mappings.length;
                bestResult = { headerRowIndex: r, mappings, ambiguousMappings };
            }
        }
    }

    return bestResult;
}

/**
 * Reads a cell's numeric value from sheet_to_json matrix, with safe formula evaluation fallback
 * when a formula cell lacks a cached `.v` value.
 */
function readCellWithFormulaFallback(
    worksheet: XLSX.WorkSheet,
    matrixRow: unknown[],
    excelRowIdx0: number,
    colIdx0: number
): unknown {
    const raw = matrixRow[colIdx0];
    if (raw !== undefined && raw !== null && raw !== "") {
        return raw;
    }

    const addr = XLSX.utils.encode_cell({ r: excelRowIdx0, c: colIdx0 });
    const cell = worksheet[addr] as XLSX.CellObject | undefined;
    if (!cell) return raw;
    if (cell.v !== undefined && cell.v !== null && cell.v !== "") return cell.v;

    // Safe fallback for simple row-level formulas like "=E2+F2" or "=I2*E2"
    if (cell.f) {
        const expr = cell.f.replace(/^=/, "").trim();
        const addMatch = expr.match(/^([A-Z]+)(\d+)\+([A-Z]+)(\d+)$/i);
        if (addMatch) {
            const c1 = XLSX.utils.decode_col(addMatch[1].toUpperCase());
            const c2 = XLSX.utils.decode_col(addMatch[3].toUpperCase());
            if (Number(addMatch[2]) - 1 === excelRowIdx0 && Number(addMatch[4]) - 1 === excelRowIdx0) {
                return Number(matrixRow[c1] || 0) + Number(matrixRow[c2] || 0);
            }
        }
        const mulMatch = expr.match(/^([A-Z]+)(\d+)\*([A-Z]+)(\d+)$/i);
        if (mulMatch) {
            const c1 = XLSX.utils.decode_col(mulMatch[1].toUpperCase());
            const c2 = XLSX.utils.decode_col(mulMatch[3].toUpperCase());
            if (Number(mulMatch[2]) - 1 === excelRowIdx0 && Number(mulMatch[4]) - 1 === excelRowIdx0) {
                return Number(matrixRow[c1] || 0) * Number(matrixRow[c2] || 0);
            }
        }
    }

    return raw;
}

export function parseStockWorkbook(
    arrayBuffer: ArrayBuffer,
    options?: { selectedSheets?: string[] }
): WorkbookParseResult {
    const workbook = XLSX.read(arrayBuffer, { type: "array" });

    const allDetectedSheets: DetectedSheetInfo[] = [];
    const ignoredSheets: IgnoredSheetInfo[] = [];
    const perSheetParsed = new Map<
        string,
        {
            info: DetectedSheetInfo;
            rows: ParsedProductRow[];
            invalidRows: SkippedRowDetail[];
            summaryIgnored: number;
        }
    >();

    // Pass 1: Inspect ALL worksheets in the workbook
    for (const sheetName of workbook.SheetNames) {
        const worksheet = workbook.Sheets[sheetName];
        if (!worksheet) {
            ignoredSheets.push({ sheetName, reason: "Worksheet is empty" });
            continue;
        }

        const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
            header: 1,
            defval: "",
            raw: true,
        });

        if (!matrix || matrix.length === 0 || matrix.every((r) => !Array.isArray(r) || isRowEmpty(r))) {
            ignoredSheets.push({ sheetName, reason: "Worksheet has no populated cells" });
            continue;
        }

        const headerInfo = detectHeaderRow(matrix);
        if (!headerInfo) {
            ignoredSheets.push({ sheetName, reason: "No matching stock column headers found" });
            continue;
        }

        const { headerRowIndex, mappings, ambiguousMappings } = headerInfo;
        const fieldCol = new Map<StandardField, number>();
        for (const m of mappings) {
            fieldCol.set(m.standardField, m.columnIndex);
        }

        const getCell = (row: unknown[], rIdx: number, field: StandardField): unknown => {
            const cIdx = fieldCol.get(field);
            if (cIdx === undefined) return undefined;
            return readCellWithFormulaFallback(worksheet, row, rIdx, cIdx);
        };

        const sheetRows: ParsedProductRow[] = [];
        const sheetInvalidRows: SkippedRowDetail[] = [];
        let sheetDataRows = 0;
        let sheetSummaryIgnored = 0;
        let sheetDisplayOrder = 0;

        for (let r = headerRowIndex + 1; r < matrix.length; r++) {
            const row = matrix[r];
            if (!Array.isArray(row) || isRowEmpty(row)) continue;

            const excelRowNumber = r + 1;
            const packRaw = String(getCell(row, r, "pack") ?? "").trim();
            const flavourRaw = String(getCell(row, r, "flavour") ?? "").trim();
            const productNameRaw = String(getCell(row, r, "productName") ?? "").trim();

            if (isSummaryOrFooterRow(row, packRaw, flavourRaw, productNameRaw)) {
                sheetSummaryIgnored++;
                continue;
            }

            sheetDataRows++;

            let pack = packRaw;
            let flavour = flavourRaw;

            if ((!pack || !flavour) && productNameRaw) {
                const matchedPrefix = PACK_PREFIXES.find((prefix) =>
                    productNameRaw.toLowerCase().startsWith(prefix.toLowerCase())
                );
                if (matchedPrefix) {
                    pack = pack || productNameRaw.slice(0, matchedPrefix.length).trim();
                    flavour = flavour || productNameRaw.slice(matchedPrefix.length).trim();
                } else if (!pack) {
                    pack = "Other";
                    flavour = flavour || productNameRaw;
                } else if (!flavour) {
                    flavour = productNameRaw;
                }
            }

            const productLabel = [pack, flavour].filter(Boolean).join(" ") || productNameRaw || `Row ${excelRowNumber}`;

            if (!pack && !flavour) {
                sheetInvalidRows.push({
                    rowNumber: excelRowNumber,
                    sheetName,
                    productLabel,
                    reason: "Missing Pack and Flavour",
                    kind: "invalid",
                });
                continue;
            }
            if (!pack) {
                sheetInvalidRows.push({
                    rowNumber: excelRowNumber,
                    sheetName,
                    productLabel,
                    reason: "Missing Pack",
                    kind: "invalid",
                });
                continue;
            }
            if (!flavour) {
                sheetInvalidRows.push({
                    rowNumber: excelRowNumber,
                    sheetName,
                    productLabel,
                    reason: "Missing Flavour",
                    kind: "invalid",
                });
                continue;
            }

            const name = `${pack} ${flavour}`.replace(/\s+/g, " ").trim();

            const bppRes = parseNumericCell(getCell(row, r, "bottlesPerPack"), "Bottles/Pack");
            if (!bppRes.ok) {
                sheetInvalidRows.push({ rowNumber: excelRowNumber, sheetName, productLabel: name, reason: bppRes.error, kind: "invalid" });
                continue;
            }
            if (!bppRes.isMissing && (bppRes.value <= 0 || !Number.isInteger(bppRes.value))) {
                sheetInvalidRows.push({
                    rowNumber: excelRowNumber,
                    sheetName,
                    productLabel: name,
                    reason: `Invalid Bottles/Pack: must be a positive whole number (got ${bppRes.value})`,
                    kind: "invalid",
                });
                continue;
            }
            const bottlesPerPack = bppRes.isMissing ? parsePack(pack, name) : bppRes.value;

            const qtyRes = parseNumericCell(getCell(row, r, "quantity"), "Quantity");
            if (!qtyRes.ok) {
                sheetInvalidRows.push({ rowNumber: excelRowNumber, sheetName, productLabel: name, reason: qtyRes.error, kind: "invalid" });
                continue;
            }
            if (fieldCol.has("quantity") && qtyRes.isMissing) {
                sheetInvalidRows.push({
                    rowNumber: excelRowNumber,
                    sheetName,
                    productLabel: name,
                    reason: "Missing Quantity value",
                    kind: "invalid",
                });
                continue;
            }
            const quantity = Math.round(qtyRes.value);

            const invCostRes = parseNumericCell(getCell(row, r, "invoiceCost"), "Invoice Cost");
            if (!invCostRes.ok) {
                sheetInvalidRows.push({ rowNumber: excelRowNumber, sheetName, productLabel: name, reason: invCostRes.error, kind: "invalid" });
                continue;
            }
            if (fieldCol.has("invoiceCost") && invCostRes.isMissing) {
                sheetInvalidRows.push({
                    rowNumber: excelRowNumber,
                    sheetName,
                    productLabel: name,
                    reason: "Missing Invoice Cost value",
                    kind: "invalid",
                });
                continue;
            }

            const mrpRes = parseNumericCell(getCell(row, r, "mrp"), "MRP (Base)");
            if (!mrpRes.ok) {
                sheetInvalidRows.push({ rowNumber: excelRowNumber, sheetName, productLabel: name, reason: mrpRes.error, kind: "invalid" });
                continue;
            }

            const salePriceRes = parseNumericCell(getCell(row, r, "salePrice"), "Sale Price");
            if (!salePriceRes.ok) {
                sheetInvalidRows.push({ rowNumber: excelRowNumber, sheetName, productLabel: name, reason: salePriceRes.error, kind: "invalid" });
                continue;
            }
            if (fieldCol.has("salePrice") && salePriceRes.isMissing) {
                sheetInvalidRows.push({
                    rowNumber: excelRowNumber,
                    sheetName,
                    productLabel: name,
                    reason: "Missing Sale Price value",
                    kind: "invalid",
                });
                continue;
            }

            const invAmtRes = parseNumericCell(getCell(row, r, "invoiceAmount"), "Invoice Amount");
            if (!invAmtRes.ok) {
                sheetInvalidRows.push({ rowNumber: excelRowNumber, sheetName, productLabel: name, reason: invAmtRes.error, kind: "invalid" });
                continue;
            }

            const salesAmtRes = parseNumericCell(getCell(row, r, "salesAmount"), "Sales Amount");
            if (!salesAmtRes.ok) {
                sheetInvalidRows.push({ rowNumber: excelRowNumber, sheetName, productLabel: name, reason: salesAmtRes.error, kind: "invalid" });
                continue;
            }

            const totalPacks = quantity / bottlesPerPack;
            const invoiceCost = invCostRes.value;
            const salePrice = salePriceRes.value;
            const invoiceAmount = invAmtRes.isMissing ? totalPacks * invoiceCost : invAmtRes.value;
            const salesAmount = salesAmtRes.isMissing ? totalPacks * salePrice : salesAmtRes.value;

            sheetRows.push({
                rowNumber: excelRowNumber,
                sheetName,
                pack,
                flavour,
                name,
                bottlesPerPack,
                invoiceCost,
                invoiceAmount,
                mrp: mrpRes.value,
                salePrice,
                salesAmount,
                quantity,
                displayOrder: sheetDisplayOrder++,
            });
        }

        const info: DetectedSheetInfo = {
            sheetName,
            headerRowNumber: headerRowIndex + 1,
            columnMappings: mappings,
            ambiguousMappings,
            totalDataRows: sheetDataRows,
            validCount: sheetRows.length,
            invalidCount: sheetInvalidRows.length,
            duplicateCount: 0,
        };
        allDetectedSheets.push(info);
        perSheetParsed.set(sheetName, {
            info,
            rows: sheetRows,
            invalidRows: sheetInvalidRows,
            summaryIgnored: sheetSummaryIgnored,
        });
    }

    // Analyze cross-sheet overlap across all detected stock sheets
    const allStockSheetNames = allDetectedSheets.map((s) => s.sheetName);
    const productAcrossSheets = new Map<string, { name: string; entries: { sheetName: string; quantity: number }[] }>();
    let totalRowsAcrossSheets = 0;

    for (const sName of allStockSheetNames) {
        const parsed = perSheetParsed.get(sName)!;
        totalRowsAcrossSheets += parsed.info.totalDataRows;
        for (const r of parsed.rows) {
            const key = r.name.toLowerCase();
            let entry = productAcrossSheets.get(key);
            if (!entry) {
                entry = { name: r.name, entries: [] };
                productAcrossSheets.set(key, entry);
            }
            entry.entries.push({ sheetName: sName, quantity: r.quantity });
        }
    }

    const repeatedEntries = Array.from(productAcrossSheets.values()).filter((e) => e.entries.length > 1);
    const sampleDifferences = repeatedEntries
        .filter((e) => {
            const qs = new Set(e.entries.map((x) => x.quantity));
            return qs.size > 1;
        })
        .slice(0, 5)
        .map((e) => ({
            name: e.name,
            quantitiesBySheet: e.entries,
        }));

    const multiSheetOverlap: MultiSheetOverlapInfo = {
        hasRepeatedProducts: repeatedEntries.length > 0,
        uniqueProductCount: productAcrossSheets.size,
        totalRowsAcrossSheets,
        repeatedProductCount: repeatedEntries.length,
        sampleDifferences,
    };

    // Determine which sheets to include in validRows/skippedRows
    const requestedSheets = options?.selectedSheets?.filter((s) => perSheetParsed.has(s));
    const selectedSheetNames =
        requestedSheets && requestedSheets.length > 0 ? requestedSheets : allStockSheetNames;

    const validRows: ParsedProductRow[] = [];
    const skippedRows: SkippedRowDetail[] = [];
    const seenProductNames = new Map<string, { sheetName: string; rowNumber: number }>();
    let totalRowsDetected = 0;
    let duplicateCount = 0;
    let summaryRowsIgnored = 0;
    let globalOrder = 0;

    for (const sName of selectedSheetNames) {
        const sheetData = perSheetParsed.get(sName)!;
        totalRowsDetected += sheetData.info.totalDataRows;
        summaryRowsIgnored += sheetData.summaryIgnored;

        for (const inv of sheetData.invalidRows) {
            skippedRows.push(inv);
        }

        let sheetDup = 0;
        let sheetValid = 0;
        for (const row of sheetData.rows) {
            const key = row.name.toLowerCase();
            const firstSeen = seenProductNames.get(key);
            if (firstSeen) {
                sheetDup++;
                duplicateCount++;
                skippedRows.push({
                    rowNumber: row.rowNumber,
                    sheetName: sName,
                    productLabel: row.name,
                    reason:
                        firstSeen.sheetName === sName
                            ? `Duplicate product in sheet "${sName}" (already seen at row ${firstSeen.rowNumber})`
                            : `Duplicate product across sheets (already seen in "${firstSeen.sheetName}" row ${firstSeen.rowNumber})`,
                    kind: "duplicate",
                });
                continue;
            }
            seenProductNames.set(key, { sheetName: sName, rowNumber: row.rowNumber });
            sheetValid++;
            validRows.push({ ...row, displayOrder: globalOrder++ });
        }
        sheetData.info.validCount = sheetValid;
        sheetData.info.duplicateCount = sheetDup;
    }

    return {
        totalSheetsInWorkbook: workbook.SheetNames.length,
        detectedSheets: allDetectedSheets,
        allStockSheetNames,
        selectedSheetNames,
        ignoredSheets,
        validRows,
        skippedRows,
        totalRowsDetected,
        uniqueProductCount: seenProductNames.size,
        duplicateCount,
        summaryRowsIgnored,
        multiSheetOverlap,
    };
}
