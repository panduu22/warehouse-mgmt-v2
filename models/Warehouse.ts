import mongoose, { Schema, Document, Model } from "mongoose";

export interface IWarehouse extends Document {
    name: string;
    address?: string;
    gstNo?: string;
    phone?: string;
    invoiceDetailsLocked?: boolean;
    invoiceDetailsSavedAt?: Date;
    invoiceDetailsSavedBy?: mongoose.Types.ObjectId;
    isMain: boolean;
    accessValidityDays?: number;
    createdBy: mongoose.Types.ObjectId;
    adminId?: mongoose.Types.ObjectId;
    createdAt: Date;
    updatedAt: Date;
}

const WarehouseSchema: Schema<IWarehouse> = new Schema(
    {
        name: { type: String, required: true },
        address: { type: String },
        gstNo: { type: String, trim: true, uppercase: true, default: "" },
        phone: { type: String, trim: true, default: "" },
        invoiceDetailsLocked: { type: Boolean, default: false },
        invoiceDetailsSavedAt: { type: Date },
        invoiceDetailsSavedBy: { type: Schema.Types.ObjectId, ref: "User" },
        isMain: { type: Boolean, default: false },
        accessValidityDays: { type: Number },
        createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
        // Optional reference to the Warehouse Admin
        adminId: { type: Schema.Types.ObjectId, ref: "User", required: false },
    },
    { timestamps: true }
);

WarehouseSchema.index({ adminId: 1 }, { unique: true, sparse: true });
WarehouseSchema.index({ isMain: 1 }, { sparse: true });

const Warehouse: Model<IWarehouse> = mongoose.models.Warehouse || mongoose.model<IWarehouse>("Warehouse", WarehouseSchema);

export default Warehouse;
