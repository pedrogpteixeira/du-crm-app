import type { ChargebackProration } from './chargeback.model';

export type WalletMovementType =
  | 'commission'
  | 'advance'
  | 'adjustment'
  | 'chargeback'
  | 'partial-chargeback'
  | 'payment';

export interface WalletMovement {
  id: string;
  type: WalletMovementType;
  occurredAt: string | null;
  dateSource: 'settledAt' | 'finalizedAt' | 'walletAppliedAt' | 'paidAt' | 'unknown';
  teamId: string;
  autoId: string;
  autoItemId: string;
  paymentId?: string;
  refundOfAutoItemId?: string;
  contractId: string;
  provider: string | null;
  companyId?: string;
  periodicity?: 'weekly' | 'monthly';
  clientName: string;
  state?: string;
  productType?: string;
  segment?: string;
  description: string;
  /** Signed financial movement, as supplied by the backend. */
  amount: number;
  balanceAfter: number | null;
  chargebackDays?: number | null;
  chargebackSource?: string;
  chargebackProration?: ChargebackProration;
  paymentMethod?: string;
}

export interface WalletTotals {
  /** Positive magnitudes, not signed movements. */
  credits: number;
  debits: number;
  net: number;
  count: number;
}

export interface TeamWalletStatement {
  teamId: string;
  teamName: string;
  registrationNumber?: number;
  currency: 'EUR';
  walletBalance: number;
  historyTotals: WalletTotals;
  filteredTotals: WalletTotals;
  reconciliation: {
    status: 'reconciled' | 'unreconciled';
    difference: number;
    undatedCount: number;
    excludedUnfinalizedCount: number;
    orphanedPaymentCount: number;
  };
  page: number;
  limit: number;
  total: number;
  items: WalletMovement[];
}

export interface TeamWalletMovementQuery {
  page?: number;
  limit?: number;
  /** Inclusive ISO timestamp, with explicit timezone. */
  from?: string;
  /** Exclusive ISO timestamp, with explicit timezone. */
  to?: string;
  type?: WalletMovementType;
  /** Historical providers are allowed; do not restrict to active Autos providers. */
  provider?: string;
  search?: string;
}
