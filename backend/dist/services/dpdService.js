"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.calculateDpd = calculateDpd;
exports.classifyDelinquency = classifyDelinquency;
function calculateDpd(dueDate, outstandingAmount, referenceDate = new Date()) {
    if (outstandingAmount <= 0)
        return 0;
    const diffMs = referenceDate.getTime() - dueDate.getTime();
    if (diffMs <= 0)
        return 0;
    return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}
function classifyDelinquency(dpd, missedEmiCount) {
    let contractualDelinquencyStatus = 'CURRENT';
    let demoClassificationReason = 'No unpaid overdue duration recorded.';
    let nextReviewDays = 7;
    if (dpd >= 90) {
        contractualDelinquencyStatus = 'SMA_3_OR_NPA_DEMO_REVIEW';
        demoClassificationReason = `${dpd} DPD (>=90 demo threshold) with ${missedEmiCount} missed EMI(s). Flagged for formal compliance & manager review.`;
        nextReviewDays = 1;
    }
    else if (dpd >= 61) {
        contractualDelinquencyStatus = 'SMA_2_DEMO';
        demoClassificationReason = `${dpd} DPD (61–89 days demo bucket) with ${missedEmiCount} missed EMI(s).`;
        nextReviewDays = 2;
    }
    else if (dpd >= 31) {
        contractualDelinquencyStatus = 'SMA_1_DEMO';
        demoClassificationReason = `${dpd} DPD (31–60 days demo bucket) with ${missedEmiCount} missed EMI(s).`;
        nextReviewDays = 3;
    }
    else if (dpd >= 1) {
        contractualDelinquencyStatus = 'SMA_0_DEMO';
        demoClassificationReason = `${dpd} DPD (1–30 days early delinquency demo bucket).`;
        nextReviewDays = 5;
    }
    return {
        dpd,
        contractualDelinquencyStatus,
        demoClassificationReason,
        regulatoryDisclaimer: 'Configurable demo delinquency buckets only; not a universal or automated formal regulatory NPA determination.',
        nextReviewDays,
    };
}
//# sourceMappingURL=dpdService.js.map