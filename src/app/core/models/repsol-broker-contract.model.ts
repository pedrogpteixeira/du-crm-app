import type { BrokerDecisionSnapshot } from './repsol-broker-history.model';

export interface BrokerContractRecommendationResponse {
  currentState: string;
  acceptanceReady?: boolean;
  matrixOutdated?: boolean;
  recommendation: {
    provider: 'repsol'; contractId: string; idRegisto: string;
    observedAt: string; sourceStateAt: string | null;
    publicationMode?: 'recommendation-only';
    outcome: 'updated' | 'unchanged' | 'review';
    appliedDates: { field: string; before: string | null; after: string }[];
    detail: BrokerDecisionSnapshot & { jobId: string; runId: string; createdAt: string; hasDateChanges: boolean; hasDateReview: boolean };
  };
}

export type BrokerAcceptanceField = 'estado' | 'dataAssinatura' | 'dataAtivacaoCPE' | 'dataAtivacaoCUI' | 'dataBaixaCPE' | 'dataBaixaCUI';
export interface BrokerAcceptanceRequest { jobId:string; observedAt:string; updatedAt:string; fields:BrokerAcceptanceField[]; confirmed:true }
