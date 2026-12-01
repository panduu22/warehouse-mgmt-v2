import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";
import { logActivity } from "@/lib/activity";
import { validatePasswordStrength } from "@/lib/passwordValidation";
import bcrypt from "bcryptjs";

export async function POST(req: Request) {
    const session = await getServerSession(authOptions);

    if (!session || !session.user || !(session.user as any).email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const body = await req.json();
        const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
        const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
        const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : undefined;

        if (!newPassword) {
            return NextResponse.json({ error: "New password is required." }, { status: 400 });
        }

        if (confirmPassword !== undefined && newPassword !== confirmPassword) {
            return NextResponse.json({ error: "New passwords do not match." }, { status: 400 });
        }

        const strength = validatePasswordStrength(newPassword);
        if (!strength.isValid) {
            return NextResponse.json({ error: strength.error || "Password is too weak." }, { status: 400 });
        }

        await dbConnect();

        const userEmail = (session.user as any).email.trim().toLowerCase();
        const user = await User.findOne({ email: userEmail });

        if (!user) {
            return NextResponse.json({ error: "User not found" }, { status: 404 });
        }

        if (user.isActive === false) {
            return NextResponse.json({ error: "Account is inactive." }, { status: 403 });
        }

        const isTemporaryResetFlow = Boolean(
            user.mustChangePassword &&
            (user.temporaryPasswordExpiresAt || user.passwordResetAt)
        );

        if (isTemporaryResetFlow) {
            // Check temporary password expiry
            if (user.temporaryPasswordExpiresAt && new Date() > new Date(user.temporaryPasswordExpiresAt)) {
                return NextResponse.json(
                    { error: "Your temporary password has expired. Please contact your SUPER_ADMIN again." },
                    { status: 403 }
                );
            }

            // Ensure new password differs from the temporary password
            if (user.password && bcrypt.compareSync(newPassword, user.password)) {
                return NextResponse.json(
                    { error: "New password must be different from your temporary password." },
                    { status: 400 }
                );
            }
        } else {
            // Standard or legacy mandatory password change requires verifying current password
            if (!currentPassword || !user.password || !bcrypt.compareSync(currentPassword, user.password)) {
                return NextResponse.json({ error: "Incorrect current password." }, { status: 401 });
            }
        }

        // Hash new password
        const salt = bcrypt.genSaltSync(10);
        const hashedPassword = bcrypt.hashSync(newPassword, salt);

        user.password = hashedPassword;
        user.mustChangePassword = false;
        user.temporaryPasswordExpiresAt = null;
        user.passwordResetAt = null;
        user.passwordResetBy = null;
        await user.save();

        await logActivity({
            userId: user._id.toString(),
            action: "UPDATE_USER",
            details: isTemporaryResetFlow
                ? `User ${user.email} completed mandatory password setup after admin reset.`
                : `User ${user.email} changed their password.`,
            targetId: user._id.toString(),
            targetModel: "User",
        });

        return NextResponse.json({
            success: true,
            requireRelogin: isTemporaryResetFlow,
            message: isTemporaryResetFlow
                ? "Password updated successfully. Please sign in with your new password."
                : "Password updated successfully.",
        });
    } catch (error) {
        console.error("Error changing password:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
