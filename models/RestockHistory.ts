import mongoose, { Schema, Document, Model } from "mongoose";

export interface IRestockProductSnapshot {
    productId: mongoose.Types.ObjectId;
    productNameSnapshot: string;
    flavourSnapshot?: string;
    packSizeSnapshot?: string;
    casesRestocked: number; // accepted cases
    bottlesRestocked: number; // accepted loose bottles
    receivedCases?: number;
    receivedBottles?: number;
    receivedTotalBottles?: number;
    damagedBottles?: number;
    returnedBottles?: number;
    acceptedTotalBottles?: number;
    returnStatus?: "RETURNED_TO_COMPANY" | "PENDING_RETURN";
    bottlesPerPack: number;
    invoiceCostPerCase: number;
    caseCost: number;
    bottleCost: number;
    grossCost?: number;
    damagedValue?: number;
    discountAmount?: number;
    taxPercent?: number;
    taxAmount?: number;
    totalCost: number;
}

export interface IRestockHistory extends Document {
    transactionId: string;
    idempotencyKey?: string;
    warehouseId: mongoose.Types.ObjectId;
    warehouseName: string;
    createdBy: {
        userId: mongoose.Types.ObjectId;
        userName: string;
        userEmail?: string;
    };
    restockDate: string; // YYYY-MM-DD in Asia/Kolkata
    restockTime: string; // e.g. "04:30 PM" in Asia/Kolkata
    products: IRestockProductSnapshot[];
    totalProducts: number;
    totalCases: number;
    totalBottles: number;
    totalReceivedBottles?: number;
    totalDamagedBottles?: number;
    totalReturnedBottles?: number;
    totalAcceptedBottles?: number;
    grossAmount?: number;
    damagedValue?: number;
    companyDiscount?: number;
    taxAmount?: number;
    discountReason?: string;
    netAmount?: number;
    grandTotal: number;
    createdAt: Date;
    updatedAt: Date;
}

const RestockProductSnapshotSchema = new Schema<IRestockProductSnapshot>(
    {
        productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
        productNameSnapshot: { type: String, required: true },
        flavourSnapshot: { type: String, default: "" },
        packSizeSnapshot: { type: String, default: "" },
        casesRestocked: { type: Number, required: true, min: 0, default: 0 },
        bottlesRestocked: { type: Number, required: true, min: 0, default: 0 },
        receivedCases: { type: Number, min: 0, default: 0 },
        receivedBottles: { type: Number, min: 0, default: 0 },
        receivedTotalBottles: { type: Number, min: 0, default: 0 },
        damagedBottles: { type: Number, min: 0, default: 0 },
        returnedBottles: { type: Number, min: 0, default: 0 },
        acceptedTotalBottles: { type: Number, min: 0, default: 0 },
        returnStatus: {
            type: String,
            enum: ["RETURNED_TO_COMPANY", "PENDING_RETURN"],
            default: "RETURNED_TO_COMPANY",
        },
        bottlesPerPack: { type: Number, required: true, min: 1, default: 24 },
        invoiceCostPerCase: { type: Number, required: true, default: 0 },
        caseCost: { type: Number, required: true, default: 0 },
        bottleCost: { type: Number, required: true, default: 0 },
        grossCost: { type: Number, min: 0, default: 0 },
        damagedValue: { type: Number, min: 0, default: 0 },
        discountAmount: { type: Number, min: 0, default: 0 },
        taxPercent: { type: Number, min: 0, max: 100, default: 0 },
        taxAmount: { type: Number, min: 0, default: 0 },
        totalCost: { type: Number, required: true, default: 0 },
    },
    { _id: false }
);

const RestockHistorySchema: Schema<IRestockHistory> = new Schema(
    {
        transactionId: { type: String, required: true, unique: true, index: true },
        idempotencyKey: { type: String, default: undefined },
        warehouseId: { type: Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
        warehouseName: { type: String, required: true },
        createdBy: {
            userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
            userName: { type: String, required: true },
            userEmail: { type: String, default: "" },
        },
        restockDate: { type: String, required: true, index: true },
        restockTime: { type: String, required: true },
        products: { type: [RestockProductSnapshotSchema], required: true },
        totalProducts: { type: Number, required: true, default: 0 },
        totalCases: { type: Number, required: true, default: 0 },
        totalBottles: { type: Number, required: true, default: 0 },
        totalReceivedBottles: { type: Number, min: 0, default: 0 },
        totalDamagedBottles: { type: Number, min: 0, default: 0 },
        totalReturnedBottles: { type: Number, min: 0, default: 0 },
        totalAcceptedBottles: { type: Number, min: 0, default: 0 },
        grossAmount: { type: Number, min: 0, default: 0 },
        damagedValue: { type: Number, min: 0, default: 0 },
        companyDiscount: { type: Number, min: 0, default: 0 },
        taxAmount: { type: Number, min: 0, default: 0 },
        discountReason: { type: String, default: "" },
        netAmount: { type: Number, min: 0, default: 0 },
        grandTotal: { type: Number, required: true, default: 0 },
    },
    { timestamps: true }
);

RestockHistorySchema.index({ warehouseId: 1, createdAt: -1 });
RestockHistorySchema.index({ warehouseId: 1, restockDate: -1 });
RestockHistorySchema.index(
    { warehouseId: 1, idempotencyKey: 1 },
    { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } }
);
RestockHistorySchema.index({ "products.productNameSnapshot": 1 });
RestockHistorySchema.index({ "products.flavourSnapshot": 1 });

const RestockHistory: Model<IRestockHistory> =
    (mongoose.models.RestockHistory as Model<IRestockHistory>) ||
    mongoose.model<IRestockHistory>("RestockHistory", RestockHistorySchema);

export default RestockHistory;

