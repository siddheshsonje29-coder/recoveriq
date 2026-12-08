"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../config/prisma");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.get('/executive', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const orgId = req.user.organizationId;
        const regionFilter = String(req.query.region || '').trim();
        const cityFilter = String(req.query.city || '').trim();
        const loanTypeFilter = String(req.query.loanType || '').trim();
        const riskFilter = String(req.query.riskCategory || '').trim();
        const customerWhere = { organizationId: orgId, deletedAt: null };
        if (cityFilter)
            customerWhere.city = { equals: cityFilter, mode: 'insensitive' };
        const [loans, cases, payments, promises, agents, assessments, violations, recentAudits] = await Promise.all([
            prisma_1.prisma.loanAccount.findMany({
                where: {
                    organizationId: orgId,
                    deletedAt: null,
                    ...(loanTypeFilter ? { loanType: loanTypeFilter } : {}),
                    customer: customerWhere,
                },
                include: {
                    customer: { select: { city: true, state: true, fullName: true } },
                    branch: { include: { region: true } },
                },
            }),
            prisma_1.prisma.recoveryCase.findMany({
                where: {
                    organizationId: orgId,
                    deletedAt: null,
                    customer: customerWhere,
                    ...(riskFilter ? { riskAssessments: { some: { riskCategory: riskFilter } } } : {}),
                },
                include: {
                    customer: { select: { fullName: true, city: true, state: true } },
                    loanAccount: { select: { outstandingAmount: true, overdueAmount: true, dpd: true, loanType: true } },
                    assignedAgent: { select: { id: true, fullName: true } },
                    riskAssessments: { take: 1, orderBy: { assessedAt: 'desc' } },
                },
            }),
            prisma_1.prisma.payment.findMany({
                where: { customer: { organizationId: orgId }, status: 'SUCCESSFUL' },
                include: { recoveryCase: { select: { selectedChannel: true } } },
                orderBy: { verifiedAt: 'asc' },
            }),
            prisma_1.prisma.promiseToPay.findMany({
                where: { customer: { organizationId: orgId } },
            }),
            prisma_1.prisma.user.findMany({
                where: { organizationId: orgId, role: { key: 'FIELD_AGENT' }, isActive: true },
                include: {
                    agentProfile: true,
                    assignedCases: {
                        include: { payments: { where: { status: 'SUCCESSFUL' } } },
                    },
                },
            }),
            prisma_1.prisma.riskAssessment.findMany({
                where: { customer: { organizationId: orgId } },
                orderBy: { assessedAt: 'desc' },
            }),
            prisma_1.prisma.complianceViolation.findMany({
                where: { policy: { organizationId: orgId } },
                include: { policy: { select: { name: true, code: true } } },
                orderBy: { createdAt: 'desc' },
                take: 10,
            }),
            prisma_1.prisma.auditLog.findMany({
                where: { organizationId: orgId },
                orderBy: { createdAt: 'desc' },
                take: 12,
            }),
        ]);
        const filteredLoans = regionFilter
            ? loans.filter((l) => l.branch?.region?.code === regionFilter || l.branch?.region?.name === regionFilter)
            : loans;
        const totalLoanAccounts = filteredLoans.length;
        const totalOutstandingAmount = filteredLoans.reduce((s, l) => s + Number(l.outstandingAmount), 0);
        const totalOverdueAmount = filteredLoans.reduce((s, l) => s + Number(l.overdueAmount), 0);
        const amountRecovered = payments.reduce((s, p) => s + Number(p.amount), 0);
        const recoveryRate = totalOverdueAmount + amountRecovered > 0
            ? Number(((amountRecovered / (totalOverdueAmount + amountRecovered)) * 100).toFixed(1))
            : 0;
        // Latest risk per customer
        const latestRiskByCust = new Map();
        for (const r of assessments) {
            if (!latestRiskByCust.has(r.customerId))
                latestRiskByCust.set(r.customerId, r.riskCategory);
        }
        const riskDistCounts = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
        for (const cat of latestRiskByCust.values()) {
            riskDistCounts[cat] = (riskDistCounts[cat] || 0) + 1;
        }
        const highRiskBorrowers = (riskDistCounts.HIGH || 0) + (riskDistCounts.CRITICAL || 0);
        const pendingRecoveryCases = cases.filter((c) => c.status !== 'CASE_RESOLVED' && c.status !== 'CLOSED').length;
        // 1. Recovery trends over time (by week/month label)
        const trendMap = new Map();
        for (const p of payments) {
            const dt = p.verifiedAt || p.initiatedAt;
            const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(Math.ceil(dt.getDate() / 7)).padStart(1, '0')}W`;
            const prev = trendMap.get(key) || { period: key, recovered: 0, count: 0 };
            prev.recovered += Number(p.amount);
            prev.count += 1;
            trendMap.set(key, prev);
        }
        // 2. Regional performance
        const stateMap = new Map();
        for (const l of filteredLoans) {
            const st = l.customer.state || 'Other';
            const cur = stateMap.get(st) || { region: st, accounts: 0, overdue: 0, outstanding: 0 };
            cur.accounts += 1;
            cur.overdue += Number(l.overdueAmount);
            cur.outstanding += Number(l.outstandingAmount);
            stateMap.set(st, cur);
        }
        // 3. Agent performance
        const agentPerformance = agents
            .map((a) => {
            const rec = a.assignedCases.reduce((sum, c) => sum + c.payments.reduce((ps, p) => ps + Number(p.amount), 0), 0);
            return {
                id: a.id,
                name: a.fullName,
                casesAssigned: a.assignedCases.length,
                recoveredAmount: rec,
                quality: Number(a.agentProfile?.interactionQuality ?? 92),
            };
        })
            .sort((a, b) => b.recoveredAmount - a.recoveredAmount);
        // 4. Digital vs Field recovery
        let digitalRecovered = 0;
        let fieldRecovered = 0;
        for (const p of payments) {
            if (p.paymentMethod === 'RAZORPAY_TEST' || p.paymentMethod === 'UPI' || p.paymentMethod === 'PAYMENT_LINK') {
                if (p.recoveryCase?.selectedChannel === 'IN_PERSON')
                    fieldRecovered += Number(p.amount);
                else
                    digitalRecovered += Number(p.amount);
            }
            else {
                fieldRecovered += Number(p.amount);
            }
        }
        // 5. Promise-to-pay success rate
        const fulfilledPtp = promises.filter((p) => p.status === 'FULFILLED').length;
        const brokenPtp = promises.filter((p) => p.status === 'BROKEN').length;
        const activePtp = promises.filter((p) => p.status === 'ACTIVE' || p.status === 'PENDING_CONFIRMATION').length;
        const ptpSuccessRate = promises.length > 0 ? Math.round((fulfilledPtp / promises.length) * 100) : 0;
        // 6. Monthly collection cost estimate (derived from operational volume: visits + digital reminders)
        const visitCount = await prisma_1.prisma.fieldVisit.count({ where: { recoveryCase: { organizationId: orgId } } });
        const commCount = await prisma_1.prisma.communication.count({ where: { customer: { organizationId: orgId } } });
        const highPriorityCases = cases
            .filter((c) => c.priority === 'URGENT' || c.priority === 'HIGH')
            .slice(0, 8)
            .map((c) => ({
            id: c.id,
            caseNumber: c.caseNumber,
            customerName: c.customer.fullName,
            city: c.customer.city,
            overdueAmount: Number(c.loanAccount.overdueAmount),
            dpd: c.loanAccount.dpd,
            riskScore: c.riskAssessments[0]?.riskScore ?? null,
            riskCategory: c.riskAssessments[0]?.riskCategory ?? 'MEDIUM',
            status: c.status,
        }));
        return res.json({
            kpis: {
                totalLoanAccounts,
                totalOutstandingAmount,
                totalOverdueAmount,
                amountRecovered,
                recoveryRate,
                activeRecoveryAgents: agents.length,
                highRiskBorrowers,
                pendingRecoveryCases,
                ptpSuccessRate,
            },
            charts: {
                recoveryTrends: Array.from(trendMap.values()),
                outstandingVsRecovered: [
                    { name: 'Recovered', amount: amountRecovered },
                    { name: 'Remaining Overdue', amount: totalOverdueAmount },
                    { name: 'Total Outstanding', amount: totalOutstandingAmount },
                ],
                riskDistribution: Object.entries(riskDistCounts).map(([category, count]) => ({ category, count })),
                regionalPerformance: Array.from(stateMap.values()),
                agentPerformance,
                digitalVsField: [
                    { channel: 'Digital (UPI / Link / Razorpay)', amount: digitalRecovered },
                    { channel: 'Field Assisted', amount: fieldRecovered },
                ],
                collectionCostBreakdown: [
                    { category: 'Field Operations', cost: visitCount * 350 },
                    { category: 'Digital Messaging', cost: commCount * 8 },
                    { category: 'AI Voice & QA', cost: Math.round(totalLoanAccounts * 22) },
                ],
                ptpOutcomes: [
                    { status: 'Fulfilled', count: fulfilledPtp },
                    { status: 'Active / Pending', count: activePtp },
                    { status: 'Broken', count: brokenPtp },
                ],
            },
            highPriorityCases,
            topAgents: agentPerformance.slice(0, 5),
            recentActivities: recentAudits,
            complianceAlerts: violations,
            aiInsights: [
                `${riskDistCounts.LOW || 0} low-risk accounts are eligible for low-cost digital WhatsApp/SMS payment links.`,
                `${highRiskBorrowers} high/critical accounts represent ${totalOverdueAmount > 0 ? 'priority' : '0'} manager review workload.`,
                `Promise-to-Pay verified fulfillment stands at ${ptpSuccessRate}% across ${promises.length} tracked commitments.`,
            ],
        });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/manager', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const orgId = req.user.organizationId;
        const [cases, brokenPromises, paymentQueue, agents, escalations] = await Promise.all([
            prisma_1.prisma.recoveryCase.findMany({
                where: { organizationId: orgId, deletedAt: null },
                include: { riskAssessments: { take: 1, orderBy: { assessedAt: 'desc' } } },
            }),
            prisma_1.prisma.promiseToPay.findMany({
                where: { customer: { organizationId: orgId }, status: 'BROKEN' },
                include: { customer: { select: { fullName: true } }, loanAccount: { select: { loanAccountNumber: true } } },
                take: 15,
            }),
            prisma_1.prisma.payment.findMany({
                where: {
                    customer: { organizationId: orgId },
                    status: { in: ['INITIATED', 'PENDING', 'RECONCILIATION_REQUIRED'] },
                },
                include: { customer: { select: { fullName: true } }, loanAccount: { select: { loanAccountNumber: true } } },
                take: 15,
            }),
            prisma_1.prisma.user.findMany({
                where: { organizationId: orgId, role: { key: 'FIELD_AGENT' } },
                include: { agentProfile: true },
            }),
            prisma_1.prisma.escalation.findMany({
                where: { recoveryCase: { organizationId: orgId }, status: 'OPEN' },
                include: {
                    recoveryCase: { include: { customer: { select: { fullName: true } } } },
                    raisedBy: { select: { fullName: true } },
                },
            }),
        ]);
        return res.json({
            kpis: {
                totalCases: cases.length,
                pendingCases: cases.filter((c) => c.status !== 'CASE_RESOLVED' && c.status !== 'CLOSED').length,
                completedCases: cases.filter((c) => c.status === 'CASE_RESOLVED').length,
                highRiskCases: cases.filter((c) => ['HIGH', 'CRITICAL'].includes(c.riskAssessments[0]?.riskCategory || '')).length,
                brokenPromisesCount: brokenPromises.length,
                paymentVerificationQueueCount: paymentQueue.length,
                openEscalationsCount: escalations.length,
            },
            brokenPromises,
            paymentQueue: paymentQueue.map((p) => ({ ...p, amount: Number(p.amount) })),
            agentWorkload: agents.map((a) => ({
                id: a.id,
                fullName: a.fullName,
                currentWorkload: a.agentProfile?.currentWorkload ?? 0,
                maxCaseCapacity: a.agentProfile?.maxCaseCapacity ?? 25,
                isAvailable: a.agentProfile?.isAvailable ?? true,
                pins: a.agentProfile?.assignedPinCodes ?? [],
            })),
            escalations,
        });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/sentiment', async (req, res, next) => {
    try {
        const analyses = await prisma_1.prisma.sentimentAnalysis.findMany({
            where: { customer: { organizationId: req.user.organizationId } },
            include: { customer: { select: { city: true, state: true, preferredLanguage: true } } },
            orderBy: { createdAt: 'desc' },
        });
        const labelCounts = {};
        const langCounts = {};
        const stateCounts = {};
        for (const a of analyses) {
            labelCounts[a.sentimentLabel] = (labelCounts[a.sentimentLabel] || 0) + 1;
            langCounts[a.language] = (langCounts[a.language] || 0) + 1;
            const st = a.customer.state || 'Unknown';
            if (!stateCounts[st])
                stateCounts[st] = {};
            stateCounts[st][a.sentimentLabel] = (stateCounts[st][a.sentimentLabel] || 0) + 1;
        }
        return res.json({
            totalAnalyzed: analyses.length,
            sentimentDistribution: Object.entries(labelCounts).map(([label, count]) => ({ label, count })),
            languageDistribution: Object.entries(langCounts).map(([language, count]) => ({ language: language.toUpperCase(), count })),
            stateSentiment: Object.entries(stateCounts).map(([state, counts]) => ({ state, ...counts })),
            recentAnalyses: analyses.slice(0, 20).map((a) => ({
                id: a.id,
                sourceText: a.sourceText,
                language: a.language,
                sentimentLabel: a.sentimentLabel,
                confidence: Number(a.confidence),
                extractedCommitment: a.extractedCommitment,
                recommendedAction: a.recommendedAction,
                city: a.customer.city,
                state: a.customer.state,
                createdAt: a.createdAt,
            })),
        });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/regions', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const loans = await prisma_1.prisma.loanAccount.findMany({
            where: { organizationId: req.user.organizationId, deletedAt: null },
            include: {
                customer: { select: { city: true, state: true } },
                payments: { where: { status: 'SUCCESSFUL' } },
            },
        });
        const byCity = new Map();
        for (const l of loans) {
            const key = `${l.customer.city}|${l.customer.state}`;
            const cur = byCity.get(key) || {
                city: l.customer.city,
                state: l.customer.state,
                accounts: 0,
                outstanding: 0,
                overdue: 0,
                recovered: 0,
            };
            cur.accounts += 1;
            cur.outstanding += Number(l.outstandingAmount);
            cur.overdue += Number(l.overdueAmount);
            cur.recovered += l.payments.reduce((s, p) => s + Number(p.amount), 0);
            byCity.set(key, cur);
        }
        return res.json({ regions: Array.from(byCity.values()) });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/agents', async (req, res, next) => {
    try {
        const agents = await prisma_1.prisma.user.findMany({
            where: { organizationId: req.user.organizationId, role: { key: 'FIELD_AGENT' } },
            include: {
                agentProfile: true,
                assignedCases: {
                    include: {
                        payments: { where: { status: 'SUCCESSFUL' } },
                        fieldVisits: true,
                        promises: true,
                    },
                },
            },
        });
        const leaderboard = agents
            .map((a) => {
            const recoveredAmount = a.assignedCases.reduce((s, c) => s + c.payments.reduce((ps, p) => ps + Number(p.amount), 0), 0);
            const visitsCompleted = a.assignedCases.reduce((s, c) => s + c.fieldVisits.filter((v) => v.status === 'CHECKED_OUT').length, 0);
            const promises = a.assignedCases.flatMap((c) => c.promises);
            const fulfilled = promises.filter((p) => p.status === 'FULFILLED').length;
            return {
                id: a.id,
                agentCode: a.agentProfile?.agentCode || 'AGT',
                fullName: a.fullName,
                casesAssigned: a.assignedCases.length,
                visitsCompleted,
                verifiedPayments: a.assignedCases.reduce((s, c) => s + c.payments.length, 0),
                recoveredAmount,
                ptpFulfillmentRate: promises.length > 0 ? Math.round((fulfilled / promises.length) * 100) : 0,
                interactionQuality: Number(a.agentProfile?.interactionQuality ?? 93),
                complianceIncidents: a.agentProfile?.complianceIncidents ?? 0,
            };
        })
            .sort((a, b) => b.recoveredAmount - a.recoveredAmount);
        return res.json({ leaderboard });
    }
    catch (err) {
        return next(err);
    }
});
exports.default = router;
//# sourceMappingURL=analytics.js.map