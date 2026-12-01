export interface PasswordStrengthResult {
    isValid: boolean;
    error: string | null;
    checks: {
        minLength: boolean;
        hasUppercase: boolean;
        hasLowercase: boolean;
        hasNumber: boolean;
    };
}

export function validatePasswordStrength(password: string): PasswordStrengthResult {
    const checks = {
        minLength: password.length >= 8,
        hasUppercase: /[A-Z]/.test(password),
        hasLowercase: /[a-z]/.test(password),
        hasNumber: /[0-9]/.test(password),
    };

    if (!checks.minLength) {
        return {
            isValid: false,
            error: "Password must be at least 8 characters long.",
            checks,
        };
    }
    if (!checks.hasUppercase) {
        return {
            isValid: false,
            error: "Password must include at least one uppercase letter.",
            checks,
        };
    }
    if (!checks.hasLowercase) {
        return {
            isValid: false,
            error: "Password must include at least one lowercase letter.",
            checks,
        };
    }
    if (!checks.hasNumber) {
        return {
            isValid: false,
            error: "Password must include at least one number.",
            checks,
        };
    }

    return { isValid: true, error: null, checks };
}
