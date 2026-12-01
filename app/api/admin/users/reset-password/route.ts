import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";
import { logActivity } from "@/lib/activity";
import { requireSuperAdmin } from "@/lib/roleCheck";
import { cookies } from "next/headers";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import crypto from "crypto";

const TEMP_PASSWORD_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const TEMP_PASSWORD_CHARSET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function generateTemporaryPassword(): string {
    const segment = (length: number): string => {
        let out = "";
        for (let i = 0; i < length; i++) {
            out += TEMP_PASSWORD_CHARSET[crypto.randomInt(0, TEMP_PASSWORD_CHARSET.length)];
        }
        return out;
    };
    return `AT-${segment(4)}-${segment(4)}`;
}

export async function POST(req: Request) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Never trust client/JWT alone; check both session role and live DB record
    const superAdminDenied = requireSuperAdmin(session);
    if (superAdminDenied) {
        return superAdminDenied;
    }

    let body: { userId?: unknown };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
        return NextResponse.json({ error: "Valid userId is required." }, { status: 400 });
    }

    try {
        await dbConnect();

        // Verify caller is an active SUPER_ADMIN in the database
        const callerEmail = session.user.email.trim().toLowerCase();
        const callerUser = await User.findOne({ email: callerEmail }).select("_id name email role isActive");
        if (!callerUser || callerUser.isActive === false || callerUser.role !== "SUPER_ADMIN") {
            return NextResponse.json({ error: "Forbidden: Only SUPER_ADMIN can reset user passwords." }, { status: 403 });
        }

        const targetUser = await User.findById(userId);
        if (!targetUser) {
            return NextResponse.json({ error: "User not found" }, { status: 404 });
        }

        // Prevent resetting own password through the admin reset API
        if (targetUser._id.toString() === callerUser._id.toString()) {
            return NextResponse.json(
                { error: "You cannot reset your own password through the admin reset API." },
                { status: 403 }
            );
        }

        // Generate cryptographically secure temporary password on the server
        const temporaryPassword = generateTemporaryPassword();
        const salt = bcrypt.genSaltSync(10);
        const hashedPassword = bcrypt.hashSync(temporaryPassword, salt);

        const now = new Date();
        const expiresAt = new Date(now.getTime() + TEMP_PASSWORD_TTL_MS);

        // Overwrite password hash (invalidates old & any prior temp password) and set recovery metadata
        targetUser.password = hashedPassword;
        targetUser.mustChangePassword = true;
        targetUser.temporaryPasswordExpiresAt = expiresAt;
        targetUser.passwordResetAt = now;
        targetUser.passwordResetBy = callerUser._id as mongoose.Types.ObjectId;
        await targetUser.save();

        const cookieStore = await cookies();
        const activeWarehouseId = cookieStore.get("activeWarehouseId")?.value;
        const targetWarehouseId =
            targetUser.warehouseAdminOf?.toString() ||
            targetUser.assignedWarehouses?.[0]?.warehouseId?.toString() ||
            activeWarehouseId;

        await logActivity({
            userId: callerUser._id.toString(),
            warehouseId: targetWarehouseId,
            action: "ADMIN_PASSWORD_RESET",
            details: `Administrator ${callerUser.name} (${callerUser.email}) reset password for ${targetUser.name} (${targetUser.email}, ${targetUser.role}) at ${now.toISOString()}.`,
            targetId: targetUser._id.toString(),
            targetModel: "User",
        });

        // Return temporary password exactly once; never return password hashes
        return NextResponse.json({
            success: true,
            temporaryPassword,
            expiresAt: expiresAt.toISOString(),
            user: {
                id: targetUser._id.toString(),
                name: targetUser.name,
                email: targetUser.email,
                role: targetUser.role,
            },
        });
    } catch (error) {
        console.error("Error resetting password:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
