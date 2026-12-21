const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

export function normalizeGstin(raw: unknown): string {
    if (typeof raw !== "string") return "";
    return raw.replace(/\s+/g, "").toUpperCase();
}

export function normalizeMobile(raw: unknown): string {
    if (typeof raw !== "string") return "";
    let digits = raw.replace(/[\s\-().+]/g, "");
    if (digits.startsWith("91") && digits.length === 12) {
        digits = digits.slice(2);
    } else if (digits.startsWith("0") && digits.length === 11) {
        digits = digits.slice(1);
    }
    return digits;
}

export function validateInvoiceDetails(rawGstin: unknown, rawPhone: unknown): {
    valid: boolean;
    gstNo: string;
    phone: string;
    error?: string;
} {
    const gstNo = normalizeGstin(rawGstin);
    const phone = normalizeMobile(rawPhone);

    if (!gstNo) {
        return { valid: false, gstNo, phone, error: "Business GSTIN is required." };
    }
    if (!GSTIN_REGEX.test(gstNo)) {
        return {
            valid: false,
            gstNo,
            phone,
            error: "Invalid GSTIN format. Expected 15-character GSTIN (e.g., 37ABCDE1234F1Z5).",
        };
    }

    if (!phone) {
        return { valid: false, gstNo, phone, error: "Business Mobile Number is required." };
    }
    if (!INDIAN_MOBILE_REGEX.test(phone)) {
        return {
            valid: false,
            gstNo,
            phone,
            error: "Invalid Business Mobile Number. Enter a valid 10-digit Indian mobile number.",
        };
    }

    return { valid: true, gstNo, phone };
}
