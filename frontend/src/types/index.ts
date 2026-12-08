export type RoleKey = 'FIELD_AGENT' | 'LEVEL2_MANAGER' | 'LEVEL1_MANAGER' | 'EXECUTIVE_ADMIN';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  role: RoleKey;
  roleName: string;
  organizationId: string;
  organizationName: string;
  branch?: { id: string; name: string; city: string; state: string } | null;
  agentProfile?: {
    id: string;
    agentCode: string;
    assignedPinCodes: string[];
    maxCaseCapacity: number;
    currentWorkload: number;
    isAvailable: boolean;
  } | null;
}

export type RiskCategory = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface CustomerSummary {
  id: string;
  externalCustomerId: string;
  fullName: string;
  phone: string;
  email?: string;
  city: string;
  state: string;
  pinCode: string;
  preferredLanguage: 'en' | 'hi' | 'mr';
  disputeFlag: boolean;
  hardshipFlag: boolean;
  loanAccountNumber: string | null;
  loanType: string | null;
  outstandingAmount: number;
  overdueAmount: number;
  dpd: number;
  riskScore: number | null;
  riskCategory: RiskCategory | null;
  caseId: string | null;
  caseNumber: string | null;
  recoveryStatus: string | null;
  assignedAgent: { id: string; fullName: string } | null;
  lastInteractionAt: string;
}
