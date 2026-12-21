import mongoose, { Schema, Document, Model } from "mongoose";

export interface IRestockItem {
    productId: mongoose.Types.ObjectId;
    pack: string;
    flavour: string;
    bottlesPerPack: number;
    qtyAdded: number; // accepted bottles added to usable stock
    receivedBottles?: number;
    damagedBottles?: number;
    returnedBottles?: number;
    acceptedBottles?: number;
    damagedValue?: number;
    discountAmount?: number;
    taxPercent?: number;
    taxAmount?: number;
    returnStatus?: "RETURNED_TO_COMPANY" | "PENDING_RETURN";
}

export interface IRestock extends Document {
    restockId: string;           // Human-readable: RST-20260704-0001
    warehouseId: mongoose.Types.ObjectId;
    userId: mongoose.Types.ObjectId;
    userName: string;
    warehouseName: string;
    items: IRestockItem[];
    totalReceivedBottles?: number;
    totalDamagedBottles?: number;
    totalAcceptedBottles?: number;
    grossAmount?: number;
    damagedValue?: number;
    companyDiscount?: number;
    taxAmount?: number;
    discountReason?: string;
    netAmount?: number;
    status: "CONFIRMED";
    createdAt: Date;
    updatedAt: Date;
}

const RestockItemSchema = new Schema<IRestockItem>(
    {
        productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
        pack: { type: String, default: "" },
        flavour: { type: String, default: "" },
        bottlesPerPack: { type: Number, default: 1 },
        qtyAdded: { type: Number, required: true },
        receivedBottles: { type: Number, min: 0, default: 0 },
        damagedBottles: { type: Number, min: 0, default: 0 },
        returnedBottles: { type: Number, min: 0, default: 0 },
        acceptedBottles: { type: Number, min: 0, default: 0 },
        damagedValue: { type: Number, min: 0, default: 0 },
        discountAmount: { type: Number, min: 0, default: 0 },
        taxPercent: { type: Number, min: 0, max: 100, default: 0 },
        taxAmount: { type: Number, min: 0, default: 0 },
        returnStatus: {
            type: String,
            enum: ["RETURNED_TO_COMPANY", "PENDING_RETURN"],
            default: "RETURNED_TO_COMPANY",
        },
    },
    { _id: false }
);

const RestockSchema: Schema<IRestock> = new Schema(
    {
        restockId: { type: String, required: true, unique: true },
        warehouseId: { type: Schema.Types.ObjectId, ref: "Warehouse", required: true },
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        userName: { type: String, required: true },
        warehouseName: { type: String, required: true },
        items: [RestockItemSchema],
        totalReceivedBottles: { type: Number, min: 0, default: 0 },
        totalDamagedBottles: { type: Number, min: 0, default: 0 },
        totalAcceptedBottles: { type: Number, min: 0, default: 0 },
        grossAmount: { type: Number, min: 0, default: 0 },
        damagedValue: { type: Number, min: 0, default: 0 },
        companyDiscount: { type: Number, min: 0, default: 0 },
        taxAmount: { type: Number, min: 0, default: 0 },
        discountReason: { type: String, default: "" },
        netAmount: { type: Number, min: 0, default: 0 },
        status: { type: String, enum: ["CONFIRMED"], default: "CONFIRMED" },
    },
    { timestamps: true }
);

RestockSchema.index({ warehouseId: 1, createdAt: -1 });

const Restock: Model<IRestock> =
    (mongoose.models.Restock as Model<IRestock>) || mongoose.model<IRestock>("Restock", RestockSchema);

export default Restock;
