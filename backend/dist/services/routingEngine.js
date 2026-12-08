"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.computeRoutingDecision = computeRoutingDecision;
function computeRoutingDecision(input) {
    if (input.disputeFlag) {
        return {
            selectedChannel: 'EMAIL',
            reason: 'Active borrower dispute flag requires compliance freeze and manager verification.',
            nextAction: 'Route to Manager Review for dispute evidence reconciliation.',
            priority: 'HIGH',
            assignedTeam: 'Dispute & Compliance Resolution Desk',
            scheduledFollowUpDays: 2,
        };
    }
    if (input.hardshipFlag) {
        return {
            selectedChannel: 'AI_VOICE',
            reason: 'Financial hardship indicator detected; supportive human-reviewed contact prioritized.',
            nextAction: 'Manager review for restructuring / temporary relief options.',
            priority: 'HIGH',
            assignedTeam: 'Hardship & Restructuring Care Team',
            scheduledFollowUpDays: 3,
        };
    }
    if (input.hasActivePromise) {
        return {
            selectedChannel: input.optOutDigital ? 'IN_PERSON' : 'WHATSAPP',
            reason: 'Borrower has an active Promise-to-Pay commitment.',
            nextAction: 'Send polite pre-due reminder and verify payment on promised date.',
            priority: 'MEDIUM',
            assignedTeam: 'Promise Tracking Desk',
            scheduledFollowUpDays: 1,
        };
    }
    switch (input.riskCategory) {
        case 'LOW':
            return {
                selectedChannel: input.optOutDigital ? 'IN_PERSON' : 'WHATSAPP',
                reason: `Low risk (${input.dpd} DPD) with good repayment trajectory; digital-first polite nudge selected.`,
                nextAction: `Send polite ${input.preferredLanguage.toUpperCase()} payment reminder with secure payment link.`,
                priority: 'LOW',
                assignedTeam: 'Automated Digital Engagement',
                scheduledFollowUpDays: 3,
            };
        case 'MEDIUM':
            return {
                selectedChannel: input.optOutDigital ? 'IN_PERSON' : 'AI_VOICE',
                reason: `Medium risk (${input.dpd} DPD) warrants assisted conversational outreach and PTP capture.`,
                nextAction: 'Trigger simulated AI voice reminder / scheduled call and capture Promise-to-Pay.',
                priority: 'MEDIUM',
                assignedTeam: 'Assisted Digital & Tele-Calling Team',
                scheduledFollowUpDays: 2,
            };
        case 'HIGH':
            return {
                selectedChannel: 'IN_PERSON',
                reason: `High risk (${input.dpd} DPD, ${input.brokenPromisesCount} broken PTPs) requires authorized field follow-up and manager review.`,
                nextAction: 'Assign to authorized Field Agent for verified visit & manager oversight.',
                priority: 'HIGH',
                assignedTeam: 'Regional Field Recovery Squad',
                scheduledFollowUpDays: 1,
            };
        case 'CRITICAL':
        default:
            return {
                selectedChannel: 'IN_PERSON',
                reason: `Critical risk (${input.dpd} DPD) requires Level-2/Level-1 manager review before any controlled field escalation.`,
                nextAction: 'Priority Manager Review & specialized authorized recovery team allocation.',
                priority: 'URGENT',
                assignedTeam: 'Senior Escalation & Specialized Recovery Unit',
                scheduledFollowUpDays: 1,
            };
    }
}
//# sourceMappingURL=routingEngine.js.map