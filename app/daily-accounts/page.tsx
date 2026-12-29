"use client";

import React, { useState, useCallback, useRef } from 'react';
import { BarChart3 } from 'lucide-react';
import { DailyAccountsCard } from '@/components/DailyAccountsCard';
import { AmountPaidCard } from '@/components/AmountPaidCard';
import { useWarehouse } from '@/components/WarehouseContext';
import { useSession } from 'next-auth/react';
import { RestockingDetailsModal } from '@/components/RestockingDetailsModal';
import { SchemeDetailsModal } from '@/components/SchemeDetailsModal';
import { PaymentDetailsModal } from '@/components/PaymentDetailsModal';
import { CompanyDiscountDetailsModal } from '@/components/CompanyDiscountDetailsModal';
import clsx from 'clsx';
import { triggerPrint } from '@/lib/printWithFont';

type PrintReport = {
  title: string;
  from: string;
  to: string;
  breakdown: { date: string; amount: number }[];
  total: number;
};

type ModalState = {
  open: boolean;
  from: string;
  to: string;
  total: number;
};

const DEFAULT_MODAL: ModalState = { open: false, from: '', to: '', total: 0 };

export default function DailyAccountsPage() {
  const { activeWarehouse } = useWarehouse();
  const { data: session } = useSession();
  const userRole = (session?.user as any)?.role;
  const canViewCompanyDiscount =
    userRole === 'SUPER_ADMIN' || userRole === 'WAREHOUSE_ADMIN';

  // Track totals from the cards to calculate balance
  const [restockTotal, setRestockTotal] = useState(0);
  const [companyDiscountTotal, setCompanyDiscountTotal] = useState(0);
  const [schemeTotal, setSchemeTotal] = useState(0);
  const [paidTotal, setPaidTotal] = useState(0);

  // Ref used to imperatively trigger a re-fetch in AmountPaidCard after edit/delete
  const refetchPaidRef = useRef<(() => void) | null>(null);

  // Print state
  const [activePrintReport, setActivePrintReport] = useState<PrintReport | null>(null);

  // Drill-down modal state — populated lazily when user clicks "View Details"
  const [restockModal, setRestockModal] = useState<ModalState>(DEFAULT_MODAL);
  const [schemeModal,  setSchemeModal]  = useState<ModalState>(DEFAULT_MODAL);
  const [paymentModal, setPaymentModal] = useState<ModalState>(DEFAULT_MODAL);
  const [discountModal, setDiscountModal] = useState<ModalState>(DEFAULT_MODAL);

  const handlePrint = useCallback((title: string, from: string, to: string, breakdown: { date: string; amount: number }[], total: number) => {
    setActivePrintReport({ title, from, to, breakdown, total });
  }, []);

  React.useEffect(() => {
    if (activePrintReport) {
      const timer = setTimeout(() => {
        void triggerPrint().then(() => setActivePrintReport(null));
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [activePrintReport]);

  const handleRestockChange = useCallback((v: number | null) => setRestockTotal(v || 0), []);
  const handleRestockDataChange = useCallback(
    (d: { totalCompanyDiscount?: number }) => setCompanyDiscountTotal(Number(d?.totalCompanyDiscount) || 0),
    []
  );
  const handleSchemeChange  = useCallback((v: number | null) => setSchemeTotal(v || 0), []);
  const handlePaidChange    = useCallback((v: number | null) => setPaidTotal(v || 0), []);

  // View Details — lazy open, passes exact date range and total from the card
  const handleRestockViewDetails  = useCallback((from: string, to: string, total: number) => setRestockModal({ open: true, from, to, total }), []);
  const handleSchemeViewDetails   = useCallback((from: string, to: string, total: number) => setSchemeModal({ open: true, from, to, total }), []);
  const handlePaymentViewDetails  = useCallback((from: string, to: string, total: number) => setPaymentModal({ open: true, from, to, total }), []);
  const handleDiscountViewDetails = useCallback((from: string, to: string, total: number) => setDiscountModal({ open: true, from, to, total }), []);

  // Balance = Total Scheme Value + Total Amount Paid - Total Restocking Price + Total Company Discount
  const balance =
    Math.round((schemeTotal + paidTotal - restockTotal + companyDiscountTotal) * 100) / 100;

  const balanceColor =
    balance > 0
      ? 'text-green-600'
      : balance < 0
      ? 'text-red-600'
      : 'text-primary';

  const formattedBalance = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format(balance);

  if (activePrintReport) {
    return (
      <div className="p-8 bg-white min-h-screen text-black">
        <h1 className="text-3xl font-bold text-center mb-2">{activeWarehouse?.name}</h1>
        <h2 className="text-xl font-bold text-center mb-6 uppercase tracking-wider">{activePrintReport.title}</h2>
        <p className="text-center mb-8 font-medium">
          From: {new Date(activePrintReport.from).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} — To: {new Date(activePrintReport.to).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
        </p>

        <div className="max-w-3xl mx-auto">
          {activePrintReport.breakdown.length === 0 ? (
            <p className="text-center italic text-gray-500">No data available in this date range.</p>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b-2 border-black">
                  <th className="py-2 text-left font-bold uppercase tracking-wider text-sm">Date</th>
                  <th className="py-2 text-right font-bold uppercase tracking-wider text-sm">Amount</th>
                </tr>
              </thead>
              <tbody>
                {activePrintReport.breakdown.map((item, i) => (
                  <tr key={i} className="border-b border-gray-300">
                    <td className="py-3">
                      {new Date(item.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}
                    </td>
                    <td className="py-3 text-right font-medium">
                      {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-black font-bold text-lg">
                  <td className="py-4 uppercase tracking-wider">Total</td>
                  <td className="py-4 text-right">
                    {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(activePrintReport.total)}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="max-w-6xl mx-auto pb-12">
        {/* Header */}
        <div className="flex items-center gap-4 mb-8">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
            <BarChart3 className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Daily Accounts</h1>
            <p className="text-sm text-muted-foreground">
              Financial summary for{' '}
              <span className="font-semibold text-primary">
                {activeWarehouse?.name || 'your warehouse'}
              </span>
            </p>
          </div>
        </div>

        {!activeWarehouse ? (
          <div className="text-center py-20 text-muted-foreground text-sm">
            Please select a warehouse to view Daily Accounts.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="flex flex-col gap-6">
              <DailyAccountsCard
                title="Total Restocking Price"
                apiPath="/api/analytics/daily-restocking"
                responseKey="totalRestockingPrice"
                onTotalChange={handleRestockChange}
                onDataChange={handleRestockDataChange}
                onPrint={handlePrint}
                onViewDetails={handleRestockViewDetails}
                colorClass="text-primary"
              />
              <AmountPaidCard
                onTotalChange={handlePaidChange}
                onPrint={handlePrint}
                onViewDetails={handlePaymentViewDetails}
                refetchRef={refetchPaidRef}
              />
            </div>
            <div className="flex flex-col gap-6">
              <DailyAccountsCard
                title="Total Scheme Value"
                apiPath="/api/analytics/daily-scheme"
                responseKey="totalSchemeValue"
                onTotalChange={handleSchemeChange}
                onPrint={handlePrint}
                onViewDetails={handleSchemeViewDetails}
                colorClass="text-purple-600"
              />

              {canViewCompanyDiscount && (
                <DailyAccountsCard
                  title="Total Company Discount"
                  apiPath="/api/analytics/daily-company-discount"
                  responseKey="totalCompanyDiscount"
                  onPrint={handlePrint}
                  onViewDetails={handleDiscountViewDetails}
                  colorClass="text-emerald-600"
                />
              )}

              {/* Automatic Balance Card */}
              <div className="bg-card rounded-2xl shadow-erp-card border border-border p-6 flex flex-col gap-4">
                <h2 className="text-base font-bold text-foreground uppercase tracking-wide">Balance</h2>
                <div className="text-xs font-medium text-muted-foreground">
                  Total Scheme Value + Total Amount Paid – Total Restocking Price + Total Company Discount
                </div>
                <div className={clsx('mt-2 text-4xl font-black tracking-tight', balanceColor)}>
                  {formattedBalance}
                </div>
                {companyDiscountTotal > 0 && (
                  <div className="text-xs font-semibold text-emerald-700">
                    Total Company Discount: +{new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(companyDiscountTotal)}
                  </div>
                )}
              </div>

            </div>
          </div>
        )}
      </div>

      {/* Drill-Down Modals — rendered outside the page grid to avoid overflow clipping */}
      {activeWarehouse && (
        <>
          <RestockingDetailsModal
            open={restockModal.open}
            onClose={() => setRestockModal(DEFAULT_MODAL)}
            warehouseId={activeWarehouse.id}
            from={restockModal.from}
            to={restockModal.to}
            cardTotal={restockModal.total}
          />
          <SchemeDetailsModal
            open={schemeModal.open}
            onClose={() => setSchemeModal(DEFAULT_MODAL)}
            warehouseId={activeWarehouse.id}
            from={schemeModal.from}
            to={schemeModal.to}
            cardTotal={schemeModal.total}
          />
          <PaymentDetailsModal
            open={paymentModal.open}
            onClose={() => setPaymentModal(DEFAULT_MODAL)}
            warehouseId={activeWarehouse.id}
            from={paymentModal.from}
            to={paymentModal.to}
            cardTotal={paymentModal.total}
            onMutated={() => refetchPaidRef.current?.()}
          />
          {canViewCompanyDiscount && (
            <CompanyDiscountDetailsModal
              open={discountModal.open}
              onClose={() => setDiscountModal(DEFAULT_MODAL)}
              warehouseId={activeWarehouse.id}
              from={discountModal.from}
              to={discountModal.to}
              cardTotal={discountModal.total}
            />
          )}
        </>
      )}
    </>
  );
}
