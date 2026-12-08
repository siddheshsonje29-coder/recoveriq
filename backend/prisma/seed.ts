import 'dotenv/config';
import bcrypt from 'bcryptjs';
import {
  CaseStatus,
  CommunicationChannel,
  CommunicationStatus,
  EMIStatus,
  PaymentMethod,
  PaymentStatus,
  PriorityLevel,
  PrismaClient,
  PromiseStatus,
  RiskCategory,
  RoleKey,
  SentimentLabel,
  VisitStatus,
} from '@prisma/client';

const prisma = new PrismaClient();

const CITIES = [
  { city: 'Mumbai', state: 'Maharashtra', pin: '400001', regionCode: 'WEST' },
  { city: 'Pune', state: 'Maharashtra', pin: '411001', regionCode: 'WEST' },
  { city: 'Ahmedabad', state: 'Gujarat', pin: '380001', regionCode: 'WEST' },
  { city: 'Delhi', state: 'Delhi', pin: '110001', regionCode: 'NORTH' },
  { city: 'Jaipur', state: 'Rajasthan', pin: '302001', regionCode: 'NORTH' },
  { city: 'Bengaluru', state: 'Karnataka', pin: '560001', regionCode: 'SOUTH' },
  { city: 'Hyderabad', state: 'Telangana', pin: '500001', regionCode: 'SOUTH' },
  { city: 'Chennai', state: 'Tamil Nadu', pin: '600001', regionCode: 'SOUTH' },
  { city: 'Kolkata', state: 'West Bengal', pin: '700001', regionCode: 'EAST' },
];

const FIRST_NAMES = [
  'Rahul', 'Amit', 'Priya', 'Sneha', 'Rohan', 'Ananya', 'Karthik', 'Neha', 'Suresh', 'Pooja',
  'Manish', 'Kavita', 'Arjun', 'Divya', 'Nikhil', 'Meera', 'Deepak', 'Swati', 'Rajesh', 'Shreya',
  'Varun', 'Nandini', 'Gaurav', 'Aarti', 'Siddharth', 'Ritu', 'Prakash', 'Komal', 'Harish', 'Pallavi',
];

const LAST_NAMES = [
  'Sharma', 'Patil', 'Verma', 'Kulkarni', 'Reddy', 'Nair', 'Gupta', 'Deshmukh', 'Iyer', 'Mehta',
  'Joshi', 'Chopra', 'Bose', 'Singh', 'Kaur', 'Chatterjee', 'Agarwal', 'Bhat', 'Rao', 'More',
];

const LOAN_TYPES = [
  'Personal Loan',
  'MSME Business Loan',
  'Two-Wheeler Loan',
  'Auto Loan',
  'Home Loan',
  'Consumer Durable Loan',
];

const LANGUAGES = ['en', 'hi', 'mr'] as const;

const SAMPLE_STATEMENTS = [
  {
    lang: 'en',
    text: 'I am facing a temporary financial problem. I can pay next Monday.',
    sentiment: SentimentLabel.FINANCIAL_HARDSHIP,
    commitment: 'Proposed payment next Monday',
    action: 'Log Promise-to-Pay (pending confirmation) and schedule gentle follow-up.',
  },
  {
    lang: 'en',
    text: 'I will clear my EMI next Monday via UPI payment link.',
    sentiment: SentimentLabel.POSITIVE_REPAYMENT_INTENT,
    commitment: 'Full EMI on next Monday',
    action: 'Send official payment link and remind on promised date.',
  },
  {
    lang: 'hi',
    text: 'मैं अगले सोमवार को अपनी किस्त का भुगतान कर दूंगा।',
    sentiment: SentimentLabel.POSITIVE_REPAYMENT_INTENT,
    commitment: 'Next Monday EMI clearance',
    action: 'Create pending Promise-to-Pay and send Hindi WhatsApp link.',
  },
  {
    lang: 'hi',
    text: 'मेरी नौकरी चली गई है और अभी भुगतान करना मुश्किल है।',
    sentiment: SentimentLabel.FINANCIAL_HARDSHIP,
    commitment: null,
    action: 'Route to Financial Hardship Review by Level-2 Manager.',
  },
  {
    lang: 'mr',
    text: 'पुढच्या सोमवारी मी माझा थकित हप्ता नक्की भरेन.',
    sentiment: SentimentLabel.POSITIVE_REPAYMENT_INTENT,
    commitment: 'Next Monday installment',
    action: 'Create pending Promise-to-Pay and send Marathi SMS link.',
  },
  {
    lang: 'mr',
    text: 'मी आधीच रक्कम भरली आहे, कृपया स्टेटमेंट तपासा.',
    sentiment: SentimentLabel.DISPUTE_OR_DISAGREEMENT,
    commitment: null,
    action: 'Freeze automated outreach and escalate for payment reconciliation.',
  },
];

async function main() {
  console.log('Seeding RecoverIQ PostgreSQL database...');

  const existingOrg = await prisma.organization.findUnique({ where: { code: 'RECOVERIQ_DEMO' } });
  if (existingOrg) {
    console.log('Database already seeded (RECOVERIQ_DEMO found). Skipping duplicate seed.');
    return;
  }

  const org = await prisma.organization.create({
    data: {
      name: 'RecoverIQ FinTech NBFC (Demo)',
      code: 'RECOVERIQ_DEMO',
      country: 'India',
      currency: 'INR',
    },
  });

  // Regions
  const regionDefs = [
    { name: 'West Zone', state: 'Maharashtra', code: 'WEST' },
    { name: 'North Zone', state: 'Delhi', code: 'NORTH' },
    { name: 'South Zone', state: 'Karnataka', code: 'SOUTH' },
    { name: 'East Zone', state: 'West Bengal', code: 'EAST' },
  ];
  const regions: Record<string, string> = {};
  for (const r of regionDefs) {
    const created = await prisma.region.create({
      data: { organizationId: org.id, ...r },
    });
    regions[r.code] = created.id;
  }

  // Branches
  const branches: Record<string, string> = {};
  for (const c of CITIES) {
    const b = await prisma.branch.create({
      data: {
        organizationId: org.id,
        regionId: regions[c.regionCode],
        name: `${c.city} Central Branch`,
        city: c.city,
        state: c.state,
        pinCode: c.pin,
        code: `BR-${c.city.slice(0, 3).toUpperCase()}`,
      },
    });
    branches[c.city] = b.id;
  }

  // Roles
  const roleDefs: Array<{ key: RoleKey; name: string; description: string; permissions: string[] }> = [
    {
      key: 'EXECUTIVE_ADMIN',
      name: 'Executive / Admin',
      description: 'Full portfolio visibility, user management, policies, compliance & system settings',
      permissions: ['*'],
    },
    {
      key: 'LEVEL1_MANAGER',
      name: 'Level-1 Manager',
      description: 'Multi-region portfolio oversight, L2 manager review, escalation approval',
      permissions: ['cases:read', 'cases:assign', 'escalations:approve', 'analytics:read', 'compliance:read'],
    },
    {
      key: 'LEVEL2_MANAGER',
      name: 'Level-2 Manager',
      description: 'Team & agent supervision, case allocation, risk/PTP/payment verification',
      permissions: ['cases:read', 'cases:assign', 'agents:manage', 'payments:verify', 'voice:simulate'],
    },
    {
      key: 'FIELD_AGENT',
      name: 'Field Recovery Agent',
      description: 'Assigned cases only, mobile PWA, GPS check-in/out, notes, PTP & payment links',
      permissions: ['cases:assigned', 'visits:checkin', 'promises:create', 'payments:request'],
    },
  ];

  const roleMap: Record<RoleKey, string> = {} as Record<RoleKey, string>;
  for (const r of roleDefs) {
    const created = await prisma.role.create({
      data: { key: r.key, name: r.name, description: r.description, permissions: r.permissions },
    });
    roleMap[r.key] = created.id;
  }

  const passwordHash = await bcrypt.hash('RecoverIQ@2026', 10);

  // Core Demo Users
  const execUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      branchId: branches['Mumbai'],
      roleId: roleMap.EXECUTIVE_ADMIN,
      email: 'exec@recoveriq.demo',
      passwordHash,
      fullName: 'Aarav Kulkarni',
      phone: '+91-9800000001',
    },
  });

  const l1Manager = await prisma.user.create({
    data: {
      organizationId: org.id,
      branchId: branches['Mumbai'],
      roleId: roleMap.LEVEL1_MANAGER,
      managerId: execUser.id,
      email: 'l1manager@recoveriq.demo',
      passwordHash,
      fullName: 'Meenakshi Iyer',
      phone: '+91-9800000002',
    },
  });

  const l2Manager = await prisma.user.create({
    data: {
      organizationId: org.id,
      branchId: branches['Pune'],
      roleId: roleMap.LEVEL2_MANAGER,
      managerId: l1Manager.id,
      email: 'l2manager@recoveriq.demo',
      passwordHash,
      fullName: 'Raghavendra Rao',
      phone: '+91-9800000003',
    },
  });

  const agentSpecs = [
    {
      email: 'agent@recoveriq.demo',
      fullName: 'Vikram Desai',
      city: 'Pune',
      region: 'WEST',
      code: 'AGT-001',
      pins: ['411001', '400001', '411004'],
      quality: 96.5,
    },
    {
      email: 'ananya.agent@recoveriq.demo',
      fullName: 'Ananya Deshmukh',
      city: 'Mumbai',
      region: 'WEST',
      code: 'AGT-002',
      pins: ['400001', '380001'],
      quality: 94.2,
    },
    {
      email: 'rohan.agent@recoveriq.demo',
      fullName: 'Rohan Malhotra',
      city: 'Delhi',
      region: 'NORTH',
      code: 'AGT-003',
      pins: ['110001', '302001'],
      quality: 91.8,
    },
    {
      email: 'karthik.agent@recoveriq.demo',
      fullName: 'Karthik Subramanian',
      city: 'Bengaluru',
      region: 'SOUTH',
      code: 'AGT-004',
      pins: ['560001', '600001'],
      quality: 95.0,
    },
    {
      email: 'neha.agent@recoveriq.demo',
      fullName: 'Neha Chatterjee',
      city: 'Kolkata',
      region: 'EAST',
      code: 'AGT-005',
      pins: ['700001', '500001'],
      quality: 93.4,
    },
  ];

  const agents: Array<{ id: string; fullName: string; city: string; pins: string[] }> = [];
  for (const spec of agentSpecs) {
    const u = await prisma.user.create({
      data: {
        organizationId: org.id,
        branchId: branches[spec.city],
        roleId: roleMap.FIELD_AGENT,
        managerId: l2Manager.id,
        email: spec.email,
        passwordHash,
        fullName: spec.fullName,
        phone: `+91-9811000${agents.length + 1}`,
      },
    });
    await prisma.agentProfile.create({
      data: {
        userId: u.id,
        regionId: regions[spec.region],
        agentCode: spec.code,
        assignedPinCodes: spec.pins,
        maxCaseCapacity: 30,
        currentWorkload: 0,
        isAvailable: true,
        interactionQuality: spec.quality,
        complianceIncidents: 0,
      },
    });
    agents.push({ id: u.id, fullName: spec.fullName, city: spec.city, pins: spec.pins });
  }

  // Compliance Policies
  await prisma.compliancePolicy.createMany({
    data: [
      {
        organizationId: org.id,
        code: 'QUIET_HOURS',
        name: 'Permitted Contact Window (Quiet Hours)',
        description: 'Restricts borrower outreach and field visits to 08:00–19:00 IST.',
        isEnabled: true,
        config: { startHour: 8, endHour: 19, timezone: 'Asia/Kolkata' },
      },
      {
        organizationId: org.id,
        code: 'CONTACT_FREQUENCY_CAP',
        name: 'Daily Contact Frequency Cap',
        description: 'Limits automated and manual outreach attempts to max 3 per 24 hours.',
        isEnabled: true,
        config: { maxPerDay: 3 },
      },
      {
        organizationId: org.id,
        code: 'DISPUTE_FREEZE',
        name: 'Active Dispute Freeze Policy',
        description: 'Automatically blocks outreach/visits when borrower dispute flag is active.',
        isEnabled: true,
        config: { requireManagerResolution: true },
      },
      {
        organizationId: org.id,
        code: 'HARDSHIP_PROTECTION',
        name: 'Financial Hardship Protection',
        description: 'Requires manager review and blocks automated escalation for hardship cases.',
        isEnabled: true,
        config: { blockAutomatedEscalation: true },
      },
      {
        organizationId: org.id,
        code: 'CONSENT_OPT_OUT',
        name: 'Borrower Consent & Opt-Out Policy',
        description: 'Honors digital communication opt-outs and channel-specific consent records.',
        isEnabled: true,
        config: { enforceChannelConsent: true },
      },
    ],
  });

  // Multilingual Templates
  await prisma.communicationTemplate.createMany({
    data: [
      {
        organizationId: org.id,
        name: 'Gentle EMI Reminder (EN)',
        channel: 'SMS',
        language: 'en',
        body: 'Dear Customer, this is a reminder that your EMI payment is pending. Please use the official payment link or contact the authorized support team for assistance.',
      },
      {
        organizationId: org.id,
        name: 'Gentle EMI Reminder (HI)',
        channel: 'WHATSAPP',
        language: 'hi',
        body: 'प्रिय ग्राहक, आपकी EMI का भुगतान लंबित है। कृपया आधिकारिक भुगतान लिंक का उपयोग करें या सहायता के लिए संपर्क करें।',
      },
      {
        organizationId: org.id,
        name: 'Gentle EMI Reminder (MR)',
        channel: 'SMS',
        language: 'mr',
        body: 'प्रिय ग्राहक, आपला EMI भरणा प्रलंबित आहे. कृपया अधिकृत पेमेंट लिंक वापरा किंवा मदतीसाठी संपर्क साधा.',
      },
      {
        organizationId: org.id,
        name: 'Official Payment Link Email (EN)',
        channel: 'EMAIL',
        language: 'en',
        subject: 'RecoverIQ: Official EMI Payment Assistance & Link',
        body: 'Dear Customer, your loan installment is overdue. Use our verified payment portal to clear your balance securely or reply to request assistance.',
      },
    ],
  });

  // Model Versions & Evaluations
  const mv1 = await prisma.modelVersion.create({
    data: {
      modelName: 'RecoverIQ-Risk-Baseline',
      version: '1.0.0',
      modelType: 'CONFIGURABLE_RULE_BASED_BASELINE',
      description: 'Initial heuristic DPD + missed EMI baseline risk scoring rules.',
      isActive: false,
      config: { lowMax: 30, mediumMax: 60, highMax: 80 },
    },
  });
  const mv2 = await prisma.modelVersion.create({
    data: {
      modelName: 'RecoverIQ-Risk-Baseline',
      version: '1.2.0',
      modelType: 'CONFIGURABLE_RULE_BASED_BASELINE',
      description: 'Calibrated transparent baseline incorporating broken PTP weight and repayment history index.',
      isActive: true,
      config: { lowMax: 30, mediumMax: 60, highMax: 80, weights: { dpd: 38, missedEmi: 22, brokenPtp: 18, history: 15, exposure: 7 } },
    },
  });

  await prisma.modelEvaluation.createMany({
    data: [
      {
        modelVersionId: mv1.id,
        sampleSize: 120,
        accuracy: 0.785,
        precision: 0.76,
        recall: 0.74,
        driftScore: 0.08,
        overrideRate: 0.09,
        notes: 'Initial synthetic validation benchmark.',
      },
      {
        modelVersionId: mv2.id,
        sampleSize: 140,
        accuracy: 0.842,
        precision: 0.825,
        recall: 0.81,
        driftScore: 0.032,
        overrideRate: 0.045,
        notes: 'Improved calibration on broken promise patterns; zero protected-attribute inputs.',
      },
    ],
  });

  // Create 130 synthetic Indian customers + Rahul Sharma + Amit Patil = 132 records
  const totalCustomers = 132;
  const agentWorkloadCounts: Record<string, number> = {};
  for (const a of agents) agentWorkloadCounts[a.id] = 0;

  for (let i = 0; i < totalCustomers; i++) {
    const cityInfo = CITIES[i % CITIES.length];
    const isRahul = i === 0;
    const isAmit = i === 1;

    const fullName = isRahul
      ? 'Rahul Sharma'
      : isAmit
      ? 'Amit Patil'
      : `${FIRST_NAMES[(i * 7) % FIRST_NAMES.length]} ${LAST_NAMES[(i * 11) % LAST_NAMES.length]}`;

    const lang = isRahul ? 'en' : isAmit ? 'mr' : LANGUAGES[i % LANGUAGES.length];
    const dpd = isRahul ? 14 : isAmit ? 112 : ((i * 13) % 130);
    const missedEmi = isRahul ? 1 : isAmit ? 5 : Math.max(0, Math.min(6, Math.floor(dpd / 25) + (dpd > 0 ? 1 : 0)));
    const brokenPtp = isRahul ? 0 : isAmit ? 3 : dpd > 70 ? 2 : dpd > 35 ? 1 : 0;
    const repayHistoryScore = isRahul ? 92 : isAmit ? 28 : Math.max(20, 95 - Math.floor(dpd * 0.55));
    const principal = isRahul ? 150000 : isAmit ? 450000 : 80000 + ((i * 27500) % 620000);
    const emi = Math.round(principal / 24);
    const outstanding = isRahul
      ? 48000
      : isAmit
      ? 315000
      : Math.max(emi, Math.round(principal * (0.25 + ((i % 7) * 0.1))));
    const overdue = dpd === 0 ? 0 : Math.min(outstanding, Math.max(emi, emi * Math.max(1, missedEmi)));
    const loanType = isRahul ? 'Personal Loan' : isAmit ? 'MSME Business Loan' : LOAN_TYPES[i % LOAN_TYPES.length];

    const disputeFlag = !isRahul && !isAmit && i % 29 === 0;
    const hardshipFlag = !isRahul && !isAmit && i % 19 === 0;
    const optOutDigital = !isRahul && !isAmit && i % 23 === 0;

    const customer = await prisma.customer.create({
      data: {
        organizationId: org.id,
        externalCustomerId: `CUST-${10001 + i}`,
        fullName,
        phone: `+91-90001${String(10000 + i).slice(1)}`,
        email: `borrower.${10001 + i}@demo-mail.in`,
        address: `${12 + (i % 80)}, MG Road, Sector ${(i % 14) + 1}, ${cityInfo.city}`,
        pinCode: cityInfo.pin,
        city: cityInfo.city,
        state: cityInfo.state,
        preferredLanguage: lang,
        disputeFlag,
        hardshipFlag,
        optOutDigital,
      },
    });

    await prisma.consentRecord.createMany({
      data: [
        { customerId: customer.id, channel: 'SMS', consented: !optOutDigital, source: 'LOAN_APPLICATION_DEMO' },
        { customerId: customer.id, channel: 'WHATSAPP', consented: !optOutDigital, source: 'LOAN_APPLICATION_DEMO' },
        { customerId: customer.id, channel: 'EMAIL', consented: true, source: 'LOAN_APPLICATION_DEMO' },
      ],
    });

    const dueDate = new Date(Date.now() - dpd * 24 * 60 * 60 * 1000);
    const lastPaymentDate = new Date(Date.now() - (dpd + 30) * 24 * 60 * 60 * 1000);

    const loan = await prisma.loanAccount.create({
      data: {
        organizationId: org.id,
        branchId: branches[cityInfo.city],
        customerId: customer.id,
        loanAccountNumber: `LN-RIQ-${2026000 + i}`,
        loanType,
        principalAmount: principal,
        outstandingAmount: outstanding,
        overdueAmount: overdue,
        emiAmount: emi,
        dueDate,
        lastPaymentDate,
        missedEmiCount: missedEmi,
        dpd,
        contractualStatus: dpd >= 90 ? 'SMA_3_OR_NPA_DEMO_REVIEW' : dpd >= 61 ? 'SMA_2_DEMO' : dpd >= 31 ? 'SMA_1_DEMO' : dpd >= 1 ? 'SMA_0_DEMO' : 'CURRENT',
        regulatoryClass: 'DEMO_THRESHOLD_ONLY',
        repaymentHistoryScore: repayHistoryScore,
        repaymentHistoryNotes: isRahul
          ? 'Consistent past repayments; single missed EMI.'
          : isAmit
          ? 'Multiple missed EMIs and broken PTP history.'
          : 'Synthetic demo repayment history.',
        nextReviewDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      },
    });

    // Generate 3 EMI installments per loan
    await prisma.eMIInstallment.createMany({
      data: [
        {
          loanAccountId: loan.id,
          installmentNo: 1,
          dueDate: new Date(dueDate.getTime() - 60 * 86400000),
          amountDue: emi,
          amountPaid: emi,
          status: EMIStatus.PAID,
          paidAt: new Date(dueDate.getTime() - 61 * 86400000),
        },
        {
          loanAccountId: loan.id,
          installmentNo: 2,
          dueDate,
          amountDue: emi,
          amountPaid: dpd === 0 ? emi : 0,
          status: dpd === 0 ? EMIStatus.PAID : EMIStatus.OVERDUE,
          paidAt: dpd === 0 ? dueDate : null,
        },
        {
          loanAccountId: loan.id,
          installmentNo: 3,
          dueDate: new Date(dueDate.getTime() + 30 * 86400000),
          amountDue: emi,
          amountPaid: 0,
          status: EMIStatus.UPCOMING,
        },
      ],
    });

    // Compute transparent baseline risk score matching the Python AI service
    const dpdPts = dpd === 0 ? 2 : dpd <= 15 ? 8 + (dpd / 15) * 6 : dpd <= 45 ? 15 + ((dpd - 15) / 30) * 10 : dpd <= 90 ? 26 + ((dpd - 45) / 45) * 8 : 38;
    const missedPts = Math.min(22, missedEmi * 5.5);
    const brokenPts = Math.min(18, brokenPtp * 7.5);
    const repayPts = ((100 - repayHistoryScore) / 100) * 15;
    const exposurePts = Math.min(7, Math.log1p(outstanding / Math.max(1, emi)) * 2);
    const riskScore = isRahul ? 24 : isAmit ? 88 : Math.max(5, Math.min(98, Math.round(dpdPts + missedPts + brokenPts + repayPts + exposurePts)));

    const riskCategory: RiskCategory =
      riskScore <= 30 ? 'LOW' : riskScore <= 60 ? 'MEDIUM' : riskScore <= 80 ? 'HIGH' : 'CRITICAL';
    const repayProb = Number((1 / (1 + Math.exp(-(2.1 - riskScore / 22)))).toFixed(4));

    // Match agent by PIN code or fallback
    const matchedAgent =
      agents.find((a) => a.pins.includes(cityInfo.pin)) || agents[i % agents.length];
    const shouldAssignAgent = isAmit || riskCategory === 'HIGH' || riskCategory === 'CRITICAL' || i % 3 === 0;
    const assignedAgentId = shouldAssignAgent ? matchedAgent.id : null;
    if (assignedAgentId) {
      agentWorkloadCounts[assignedAgentId] += 1;
    }

    const isResolved = !isRahul && !isAmit && i % 9 === 0;
    const caseStatus: CaseStatus = isResolved
      ? 'CASE_RESOLVED'
      : disputeFlag
      ? 'DISPUTED'
      : hardshipFlag
      ? 'FINANCIAL_HARDSHIP_REVIEW'
      : riskCategory === 'CRITICAL'
      ? 'MANAGER_REVIEW'
      : assignedAgentId
      ? 'ACTION_ASSIGNED'
      : 'RECOVERY_CHANNEL_SELECTED';

    const priority: PriorityLevel =
      riskCategory === 'CRITICAL'
        ? 'URGENT'
        : riskCategory === 'HIGH'
        ? 'HIGH'
        : riskCategory === 'MEDIUM'
        ? 'MEDIUM'
        : 'LOW';

    const recoveryCase = await prisma.recoveryCase.create({
      data: {
        organizationId: org.id,
        customerId: customer.id,
        loanAccountId: loan.id,
        caseNumber: `CASE-RIQ-${5000 + i}`,
        status: caseStatus,
        priority,
        assignedAgentId,
        assignedManagerId: l2Manager.id,
        selectedChannel: riskCategory === 'LOW' ? 'WHATSAPP' : riskCategory === 'MEDIUM' ? 'AI_VOICE' : 'IN_PERSON',
        nextAction:
          riskCategory === 'LOW'
            ? 'Send polite digital payment reminder with secure payment link.'
            : riskCategory === 'MEDIUM'
            ? 'Run simulated AI voice outreach and capture Promise-to-Pay.'
            : 'Manager review & authorized field agent follow-up.',
        nextFollowUpAt: new Date(Date.now() + 2 * 86400000),
        closedAt: isResolved ? new Date(Date.now() - 86400000) : null,
        closureReason: isResolved ? 'Verified full overdue payment received' : null,
      },
    });

    if (assignedAgentId) {
      await prisma.caseAssignment.create({
        data: {
          caseId: recoveryCase.id,
          agentId: assignedAgentId,
          assignedById: l2Manager.id,
          reason: 'Initial territory/PIN-aware demo allocation',
          isActive: !isResolved,
        },
      });
    }

    await prisma.riskAssessment.create({
      data: {
        customerId: customer.id,
        caseId: recoveryCase.id,
        riskScore,
        riskCategory,
        repaymentProbability: repayProb,
        predictionWindowDays: 30,
        factors: [
          { factor: 'Days Past Due (DPD)', impact: dpd > 60 ? 'HIGH' : 'LOW', weight: Number(dpdPts.toFixed(1)), detail: `${dpd} days past due.` },
          { factor: 'Missed EMI Count', impact: missedEmi >= 3 ? 'HIGH' : 'LOW', weight: Number(missedPts.toFixed(1)), detail: `${missedEmi} missed EMI installment(s).` },
          { factor: 'Broken Promises', impact: brokenPtp > 0 ? 'HIGH' : 'POSITIVE', weight: Number(brokenPts.toFixed(1)), detail: `${brokenPtp} broken commitment(s).` },
        ],
        explanation: isRahul
          ? 'Recently missed one EMI. Previously maintained consistent repayments with no broken commitments.'
          : isAmit
          ? 'Multiple missed EMIs, extended overdue period (112 DPD), and multiple broken repayment commitments.'
          : `${dpd} DPD, ${missedEmi} missed EMIs, historical score ${repayHistoryScore}/100.`,
        recommendedAction:
          riskCategory === 'LOW'
            ? 'Send a polite digital payment reminder.'
            : riskCategory === 'CRITICAL'
            ? 'Manager review and appropriate assisted recovery.'
            : 'Structured follow-up per routing policy.',
        modelVersion: 'baseline-risk-rules-v1.2.0',
        isBaselineRuleModel: true,
      },
    });

    await prisma.recoveryRecommendation.create({
      data: {
        caseId: recoveryCase.id,
        selectedChannel: riskCategory === 'LOW' ? 'WHATSAPP' : riskCategory === 'MEDIUM' ? 'AI_VOICE' : 'IN_PERSON',
        reason: `Routed based on ${riskCategory} risk (${dpd} DPD) and ${lang.toUpperCase()} language preference.`,
        nextAction: recoveryCase.nextAction || 'Follow up',
        priority,
        assignedTeam: riskCategory === 'LOW' ? 'Automated Digital Engagement' : 'Regional Recovery Team',
        scheduledFollowUp: new Date(Date.now() + 2 * 86400000),
      },
    });

    // Seed verified & failed payments across realistic historical dates for charts
    if (isResolved || i % 4 === 0) {
      const daysAgo = (i * 3) % 45;
      const verifiedAt = new Date(Date.now() - daysAgo * 86400000);
      const payAmt = isResolved ? Math.max(emi, overdue) : emi;
      const isFailed = !isResolved && i % 12 === 0;
      await prisma.payment.create({
        data: {
          customerId: customer.id,
          loanAccountId: loan.id,
          caseId: recoveryCase.id,
          verifiedById: isFailed ? null : l2Manager.id,
          transactionReference: `TXN-RIQ-${90000 + i}`,
          idempotencyKey: `seed-pay-${i}`,
          amount: payAmt,
          paymentMethod: i % 2 === 0 ? PaymentMethod.RAZORPAY_TEST : PaymentMethod.UPI,
          status: isFailed ? PaymentStatus.FAILED : PaymentStatus.SUCCESSFUL,
          isTestPayment: true,
          gatewayOrderId: `order_demo_${90000 + i}`,
          gatewayPaymentId: isFailed ? null : `pay_demo_${90000 + i}`,
          receiptNumber: isFailed ? null : `RCPT-RIQ-${90000 + i}`,
          failureReason: isFailed ? 'Demo simulated UPI bank timeout' : null,
          initiatedAt: verifiedAt,
          verifiedAt: isFailed ? null : verifiedAt,
        },
      });
    }

    // Seed Promises-to-Pay
    if (i % 5 === 0) {
      const ptpStatus: PromiseStatus = isResolved
        ? PromiseStatus.FULFILLED
        : brokenPtp > 0
        ? PromiseStatus.BROKEN
        : i % 10 === 0
        ? PromiseStatus.PENDING_CONFIRMATION
        : PromiseStatus.ACTIVE;

      await prisma.promiseToPay.create({
        data: {
          customerId: customer.id,
          loanAccountId: loan.id,
          caseId: recoveryCase.id,
          recordedById: assignedAgentId || l2Manager.id,
          promisedAmount: emi,
          promisedDate: new Date(Date.now() + (ptpStatus === 'BROKEN' ? -4 : 4) * 86400000),
          promiseSource: i % 10 === 0 ? 'AI_VOICE_SIMULATION' : 'FIELD_AGENT',
          customerConfirmed: ptpStatus !== 'PENDING_CONFIRMATION',
          status: ptpStatus,
          followUpDate: new Date(Date.now() + 2 * 86400000),
          notes: 'Seeded demonstration promise-to-pay record.',
        },
      });
    }

    // Seed Communications, Voice Calls, Sentiment & Field Visits on a subset
    if (i < 30) {
      const sample = SAMPLE_STATEMENTS[i % SAMPLE_STATEMENTS.length];
      const commChannel: CommunicationChannel = i % 3 === 0 ? 'WHATSAPP' : i % 3 === 1 ? 'SMS' : 'EMAIL';
      await prisma.communication.create({
        data: {
          customerId: customer.id,
          caseId: recoveryCase.id,
          channel: commChannel,
          language: lang,
          recipient: commChannel === 'EMAIL' ? customer.email || '' : customer.phone,
          subject: commChannel === 'EMAIL' ? 'EMI Payment Reminder' : null,
          messageBody: `Polite payment reminder for Loan ${loan.loanAccountNumber} (Overdue INR ${overdue}).`,
          status: CommunicationStatus.SIMULATED,
          providerReference: `SIM-${commChannel}-${1000 + i}`,
          isSimulated: true,
          sentAt: new Date(Date.now() - (i % 10) * 86400000),
          replyText: sample.text,
          repliedAt: new Date(Date.now() - (i % 9) * 86400000),
        },
      });

      const voiceCall = await prisma.voiceCall.create({
        data: {
          customerId: customer.id,
          caseId: recoveryCase.id,
          language: sample.lang,
          status: 'SIMULATED_COMPLETED',
          isSimulated: true,
          durationSeconds: 42 + (i % 45),
          summary: `[Simulated AI Call] ${sample.action}`,
          extractedCommitment: sample.commitment,
          followUpStatus: 'SCHEDULED',
          aiDisclosureGiven: true,
        },
      });

      await prisma.voiceTranscript.createMany({
        data: [
          {
            voiceCallId: voiceCall.id,
            speaker: 'AI_ASSISTANT',
            text: 'Hello, this is RecoverIQ automated AI payment assistant calling regarding your overdue EMI.',
            language: sample.lang,
            timestampMs: 0,
          },
          {
            voiceCallId: voiceCall.id,
            speaker: 'BORROWER',
            text: sample.text,
            language: sample.lang,
            timestampMs: 5200,
          },
        ],
      });

      await prisma.sentimentAnalysis.create({
        data: {
          customerId: customer.id,
          voiceCallId: voiceCall.id,
          sourceType: 'VOICE_TRANSCRIPT',
          sourceText: sample.text,
          language: sample.lang,
          sentimentLabel: sample.sentiment,
          confidence: 0.89,
          extractedCommitment: sample.commitment,
          recommendedAction: sample.action,
          suggestedResponse: 'Thank you for sharing an update. We have logged your request.',
        },
      });
    }

    if (assignedAgentId && i < 18) {
      const visitDone = i % 2 === 0;
      await prisma.fieldVisit.create({
        data: {
          caseId: recoveryCase.id,
          agentId: assignedAgentId,
          status: visitDone ? VisitStatus.CHECKED_OUT : VisitStatus.SCHEDULED,
          checkInLat: visitDone ? 18.5204 + (i * 0.004) : null,
          checkInLng: visitDone ? 73.8567 + (i * 0.004) : null,
          checkInAccuracyM: visitDone ? 14.5 : null,
          checkInAt: visitDone ? new Date(Date.now() - i * 3600000) : null,
          checkOutLat: visitDone ? 18.5206 + (i * 0.004) : null,
          checkOutLng: visitDone ? 73.8569 + (i * 0.004) : null,
          checkOutAt: visitDone ? new Date(Date.now() - i * 3600000 + 1800000) : null,
          locationVerified: visitDone,
          outcome: visitDone ? 'Borrower met; payment discussion logged' : null,
          notes: visitDone ? 'Borrower requested official UPI link via WhatsApp.' : 'Scheduled morning visit within permitted hours.',
        },
      });
    }

    if (i === 1 || i === 15) {
      await prisma.escalation.create({
        data: {
          caseId: recoveryCase.id,
          raisedById: l2Manager.id,
          reason: isAmit
            ? 'Critical risk (112 DPD) with 3 broken commitments requires Level-1 Manager strategy review.'
            : 'Extended overdue period requiring supervisor guidance.',
          severity: 'URGENT',
          status: 'OPEN',
        },
      });
    }
  }

  // Update agent workloads accurately
  for (const [agentUserId, count] of Object.entries(agentWorkloadCounts)) {
    await prisma.agentProfile.update({
      where: { userId: agentUserId },
      data: { currentWorkload: count },
    });
  }

  // Seed a sample compliance violation alert & audit logs
  const quietPolicy = await prisma.compliancePolicy.findUnique({
    where: { organizationId_code: { organizationId: org.id, code: 'QUIET_HOURS' } },
  });
  if (quietPolicy) {
    await prisma.complianceViolation.create({
      data: {
        policyId: quietPolicy.id,
        userId: l2Manager.id,
        attemptedAction: 'AUTO_REMINDER',
        reason: 'Blocked automated SMS scheduled at 21:15 IST (outside 08:00–19:00 permitted window).',
        blocked: true,
        resolved: false,
      },
    });
  }

  await prisma.auditLog.createMany({
    data: [
      {
        organizationId: org.id,
        actorId: execUser.id,
        actorEmail: execUser.email,
        actorRole: 'EXECUTIVE_ADMIN',
        action: 'SYSTEM_SEED_INITIALIZED',
        entityType: 'Organization',
        entityId: org.id,
        metadata: { customersSeeded: totalCustomers, note: 'Synthetic Indian FinTech demo dataset initialized' },
      },
      {
        organizationId: org.id,
        actorId: l2Manager.id,
        actorEmail: l2Manager.email,
        actorRole: 'LEVEL2_MANAGER',
        action: 'POLICY_BLOCKED_OUTREACH',
        entityType: 'CompliancePolicy',
        entityId: quietPolicy?.id || null,
        metadata: { rule: 'QUIET_HOURS', blockedHourIST: 21 },
      },
    ],
  });

  console.log(`Seed complete: ${totalCustomers} customers, ${agents.length} field agents, policies, payments & AI records.`);
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
