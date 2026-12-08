"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const multer_1 = __importDefault(require("multer"));
const sync_1 = require("csv-parse/sync");
const XLSX = __importStar(require("xlsx"));
const prisma_1 = require("../config/prisma");
const auth_1 = require("../middleware/auth");
const errors_1 = require("../utils/errors");
const auditService_1 = require("../services/auditService");
const aiClient_1 = require("../services/aiClient");
const routingEngine_1 = require("../services/routingEngine");
const sockets_1 = require("../sockets");
const router = (0, express_1.Router)();
const upload = (0, multer_1.default)({ storage: multer_1.default.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
router.use(auth_1.authenticate);
const SAMPLE_CSV = `customer_id,full_name,phone,email,address,pin_code,city,state,preferred_language,loan_account_number,loan_type,loan_amount,outstanding_amount,emi_amount,due_date,last_payment_date,missed_emi_count,dpd,repayment_history_score
CUST-90001,Vikrant Gokhale,+91-9822011223,vikrant.g@demo-mail.in,"44 FC Road, Shivajinagar",411004,Pune,Maharashtra,mr,LN-IMP-90001,Personal Loan,200000,72000,9000,2026-10-15,2026-09-15,2,54,68
CUST-90002,Sonal Verma,+91-9811122334,sonal.v@demo-mail.in,"18 Connaught Place",110001,Delhi,Delhi,hi,LN-IMP-90002,Auto Loan,500000,195000,14500,2026-11-20,2026-10-20,1,18,86
CUST-90003,Mahesh Naidu,+91-9845033445,mahesh.n@demo-mail.in,"9 Indiranagar 100ft Rd",560001,Bengaluru,Karnataka,en,LN-IMP-90003,MSME Business Loan,600000,410000,24000,2026-08-25,2026-07-25,4,105,32
`;
router.get('/template', (_req, res) => {
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="recoveriq_import_template.csv"');
    return res.send(SAMPLE_CSV);
});
router.get('/', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const batches = await prisma_1.prisma.importBatch.findMany({
            where: { organizationId: req.user.organizationId },
            include: { uploadedBy: { select: { fullName: true, email: true } } },
            orderBy: { createdAt: 'desc' },
            take: 30,
        });
        return res.json({ batches });
    }
    catch (err) {
        return next(err);
    }
});
function normalizeRows(rawRows) {
    return rawRows.map((r, idx) => ({
        rowNumber: idx + 1,
        customer_id: String(r.customer_id || r.customerId || '').trim(),
        full_name: String(r.full_name || r.fullName || '').trim(),
        phone: String(r.phone || r.phoneNumber || '').trim(),
        email: String(r.email || '').trim(),
        address: String(r.address || '').trim(),
        pin_code: String(r.pin_code || r.pinCode || '').trim(),
        city: String(r.city || '').trim(),
        state: String(r.state || '').trim(),
        preferred_language: String(r.preferred_language || r.preferredLanguage || 'en').trim().toLowerCase(),
        loan_account_number: String(r.loan_account_number || r.loanAccountNumber || '').trim(),
        loan_type: String(r.loan_type || r.loanType || 'Personal Loan').trim(),
        loan_amount: Number(r.loan_amount || r.loanAmount || 0),
        outstanding_amount: Number(r.outstanding_amount || r.outstandingAmount || 0),
        emi_amount: Number(r.emi_amount || r.emiAmount || 0),
        due_date: String(r.due_date || r.dueDate || '').trim(),
        last_payment_date: String(r.last_payment_date || r.lastPaymentDate || '').trim(),
        missed_emi_count: Number(r.missed_emi_count || r.missedEmiCount || 0),
        dpd: Number(r.dpd || 0),
        repayment_history_score: Number(r.repayment_history_score || 70),
    }));
}
async function validateParsedRows(organizationId, rows) {
    const seenCustIds = new Set();
    const seenLoans = new Set();
    const validRecords = [];
    const errors = [];
    for (const row of rows) {
        const rowErrors = [];
        if (!row.customer_id)
            rowErrors.push('Missing customer_id');
        if (!row.full_name)
            rowErrors.push('Missing full_name');
        if (!row.loan_account_number)
            rowErrors.push('Missing loan_account_number');
        if (!row.city || !row.state)
            rowErrors.push('Missing city/state');
        if (!/^\+?[0-9\-\s]{10,15}$/.test(row.phone))
            rowErrors.push('Invalid phone number format');
        if (Number.isNaN(row.outstanding_amount) || row.outstanding_amount < 0)
            rowErrors.push('Invalid outstanding_amount');
        if (Number.isNaN(row.emi_amount) || row.emi_amount <= 0)
            rowErrors.push('Invalid emi_amount');
        if (rowErrors.length > 0) {
            errors.push({
                rowNumber: row.rowNumber,
                customer_id: row.customer_id,
                loan_account_number: row.loan_account_number,
                reason: rowErrors.join('; '),
                type: 'VALIDATION_ERROR',
            });
            continue;
        }
        if (seenCustIds.has(row.customer_id) || seenLoans.has(row.loan_account_number)) {
            errors.push({
                rowNumber: row.rowNumber,
                customer_id: row.customer_id,
                loan_account_number: row.loan_account_number,
                reason: 'Duplicate customer_id or loan_account_number within uploaded file',
                type: 'DUPLICATE_IN_FILE',
            });
            continue;
        }
        seenCustIds.add(row.customer_id);
        seenLoans.add(row.loan_account_number);
        const existingLoan = await prisma_1.prisma.loanAccount.findUnique({ where: { loanAccountNumber: row.loan_account_number } });
        if (existingLoan) {
            errors.push({
                rowNumber: row.rowNumber,
                customer_id: row.customer_id,
                loan_account_number: row.loan_account_number,
                reason: 'Existing loan_account_number found in database (silent overwrite blocked)',
                type: 'DUPLICATE_LOAN',
            });
            continue;
        }
        const existingCust = await prisma_1.prisma.customer.findUnique({
            where: { organizationId_externalCustomerId: { organizationId, externalCustomerId: row.customer_id } },
        });
        if (existingCust) {
            errors.push({
                rowNumber: row.rowNumber,
                customer_id: row.customer_id,
                loan_account_number: row.loan_account_number,
                reason: 'Existing customer_id found in database (duplicate customer blocked)',
                type: 'DUPLICATE_CUSTOMER',
            });
            continue;
        }
        validRecords.push(row);
    }
    return { validRecords, errors };
}
router.post('/upload', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), upload.single('file'), async (req, res, next) => {
    try {
        let rawRows = [];
        let fileName = 'manual-upload.csv';
        if (req.file) {
            fileName = req.file.originalname;
            if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
                const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
                const sheet = wb.Sheets[wb.SheetNames[0]];
                rawRows = XLSX.utils.sheet_to_json(sheet);
            }
            else {
                rawRows = (0, sync_1.parse)(req.file.buffer.toString('utf8'), { columns: true, skip_empty_lines: true, trim: true });
            }
        }
        else if (Array.isArray(req.body?.rows)) {
            fileName = req.body.fileName || 'api-batch.csv';
            rawRows = req.body.rows;
        }
        else if (typeof req.body?.csvText === 'string') {
            fileName = req.body.fileName || 'pasted-batch.csv';
            rawRows = (0, sync_1.parse)(req.body.csvText, { columns: true, skip_empty_lines: true, trim: true });
        }
        else {
            throw new errors_1.AppError('No CSV/Excel file or rows provided', 400);
        }
        const normalized = normalizeRows(rawRows);
        const { validRecords, errors } = await validateParsedRows(req.user.organizationId, normalized);
        const duplicateRows = errors.filter((e) => e.type.startsWith('DUPLICATE')).length;
        const batch = await prisma_1.prisma.importBatch.create({
            data: {
                organizationId: req.user.organizationId,
                uploadedById: req.user.userId,
                fileName,
                status: 'VALIDATED',
                totalRows: normalized.length,
                validRows: validRecords.length,
                duplicateRows,
                errorRows: errors.length,
                previewPayload: validRecords,
                errorReport: errors,
            },
        });
        return res.status(201).json({
            batch,
            preview: validRecords,
            errors,
        });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/:id/validate', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const batch = await prisma_1.prisma.importBatch.findUnique({ where: { id: String(req.params.id) } });
        if (!batch || batch.organizationId !== req.user.organizationId)
            throw new errors_1.AppError('Import batch not found', 404);
        const rows = (batch.previewPayload || []);
        const { validRecords, errors } = await validateParsedRows(req.user.organizationId, rows);
        const updated = await prisma_1.prisma.importBatch.update({
            where: { id: batch.id },
            data: {
                status: 'VALIDATED',
                validRows: validRecords.length,
                errorRows: errors.length,
                previewPayload: validRecords,
                errorReport: errors,
            },
        });
        return res.json({ batch: updated, preview: validRecords, errors });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/:id/confirm', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const batch = await prisma_1.prisma.importBatch.findUnique({ where: { id: String(req.params.id) } });
        if (!batch || batch.organizationId !== req.user.organizationId)
            throw new errors_1.AppError('Import batch not found', 404);
        if (batch.status === 'COMPLETED')
            throw new errors_1.AppError('Import batch already confirmed', 400);
        const rows = (batch.previewPayload || []);
        let importedCount = 0;
        const createdCases = [];
        for (const row of rows) {
            const existingLoan = await prisma_1.prisma.loanAccount.findUnique({ where: { loanAccountNumber: row.loan_account_number } });
            if (existingLoan)
                continue;
            const lang = (['en', 'hi', 'mr'].includes(row.preferred_language) ? row.preferred_language : 'en');
            const customer = await prisma_1.prisma.customer.create({
                data: {
                    organizationId: req.user.organizationId,
                    externalCustomerId: row.customer_id,
                    fullName: row.full_name,
                    phone: row.phone,
                    email: row.email || null,
                    address: row.address || `${row.city}, ${row.state}`,
                    pinCode: row.pin_code || '400001',
                    city: row.city,
                    state: row.state,
                    preferredLanguage: lang,
                },
            });
            const overdue = row.dpd > 0 ? Math.min(row.outstanding_amount, row.emi_amount * Math.max(1, row.missed_emi_count)) : 0;
            const loan = await prisma_1.prisma.loanAccount.create({
                data: {
                    organizationId: req.user.organizationId,
                    customerId: customer.id,
                    loanAccountNumber: row.loan_account_number,
                    loanType: row.loan_type || 'Personal Loan',
                    principalAmount: row.loan_amount || row.outstanding_amount,
                    outstandingAmount: row.outstanding_amount,
                    overdueAmount: overdue,
                    emiAmount: row.emi_amount,
                    dueDate: row.due_date ? new Date(row.due_date) : new Date(Date.now() - row.dpd * 86400000),
                    lastPaymentDate: row.last_payment_date ? new Date(row.last_payment_date) : null,
                    missedEmiCount: row.missed_emi_count,
                    dpd: row.dpd,
                    repaymentHistoryScore: row.repayment_history_score || 70,
                },
            });
            const risk = await (0, aiClient_1.callRiskAssessment)({
                customer_id: customer.id,
                loan_account_id: loan.id,
                dpd: row.dpd,
                missed_emi_count: row.missed_emi_count,
                outstanding_amount: row.outstanding_amount,
                emi_amount: row.emi_amount,
                repayment_history_score: row.repayment_history_score || 70,
                broken_promises_count: 0,
                total_promises_count: 0,
                loan_type: row.loan_type || 'Personal Loan',
                dispute_flag: false,
                hardship_flag: false,
            });
            const routing = (0, routingEngine_1.computeRoutingDecision)({
                riskCategory: risk.risk_category,
                dpd: row.dpd,
                preferredLanguage: lang,
                disputeFlag: false,
                hardshipFlag: false,
                optOutDigital: false,
                hasActivePromise: false,
                brokenPromisesCount: 0,
            });
            const recCase = await prisma_1.prisma.recoveryCase.create({
                data: {
                    organizationId: req.user.organizationId,
                    customerId: customer.id,
                    loanAccountId: loan.id,
                    caseNumber: `CASE-IMP-${Date.now().toString().slice(-5)}-${importedCount + 1}`,
                    status: 'RECOVERY_CHANNEL_SELECTED',
                    priority: routing.priority,
                    assignedManagerId: req.user.userId,
                    selectedChannel: routing.selectedChannel,
                    nextAction: routing.nextAction,
                    nextFollowUpAt: new Date(Date.now() + routing.scheduledFollowUpDays * 86400000),
                },
            });
            await prisma_1.prisma.riskAssessment.create({
                data: {
                    customerId: customer.id,
                    caseId: recCase.id,
                    riskScore: risk.risk_score,
                    riskCategory: risk.risk_category,
                    repaymentProbability: risk.repayment_probability,
                    factors: risk.factors,
                    explanation: risk.explanation,
                    recommendedAction: risk.recommended_action,
                    modelVersion: risk.model_version,
                    isBaselineRuleModel: true,
                },
            });
            await prisma_1.prisma.recoveryRecommendation.create({
                data: {
                    caseId: recCase.id,
                    selectedChannel: routing.selectedChannel,
                    reason: routing.reason,
                    nextAction: routing.nextAction,
                    priority: routing.priority,
                    assignedTeam: routing.assignedTeam,
                    scheduledFollowUp: new Date(Date.now() + routing.scheduledFollowUpDays * 86400000),
                },
            });
            (0, sockets_1.emitScopedEvent)('case.created', {
                organizationId: req.user.organizationId,
                assignedManagerId: req.user.userId,
                payload: { caseId: recCase.id, caseNumber: recCase.caseNumber, customerName: customer.fullName },
            });
            importedCount++;
            createdCases.push({
                caseNumber: recCase.caseNumber,
                customerName: customer.fullName,
                riskScore: risk.risk_score,
                riskCategory: risk.risk_category,
            });
        }
        const updatedBatch = await prisma_1.prisma.importBatch.update({
            where: { id: batch.id },
            data: { status: 'COMPLETED', importedRows: importedCount },
        });
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'IMPORT_BATCH_CONFIRMED',
            entityType: 'ImportBatch',
            entityId: batch.id,
            metadata: { fileName: batch.fileName, importedCount },
        });
        return res.json({ batch: updatedBatch, importedCount, createdCases });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/:id', async (req, res, next) => {
    try {
        const batch = await prisma_1.prisma.importBatch.findUnique({ where: { id: String(req.params.id) } });
        if (!batch || batch.organizationId !== req.user.organizationId)
            throw new errors_1.AppError('Import batch not found', 404);
        return res.json({ batch });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/:id/errors', async (req, res, next) => {
    try {
        const batch = await prisma_1.prisma.importBatch.findUnique({ where: { id: String(req.params.id) } });
        if (!batch || batch.organizationId !== req.user.organizationId)
            throw new errors_1.AppError('Import batch not found', 404);
        const errors = (batch.errorReport || []);
        const header = 'rowNumber,customer_id,loan_account_number,type,reason\n';
        const lines = errors.map((e) => `${e.rowNumber},"${e.customer_id || ''}","${e.loan_account_number || ''}","${e.type || ''}","${String(e.reason || '').replace(/"/g, '""')}"`);
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="import_errors_${batch.id.slice(0, 8)}.csv"`);
        return res.send(header + lines.join('\n'));
    }
    catch (err) {
        return next(err);
    }
});
exports.default = router;
//# sourceMappingURL=imports.js.map