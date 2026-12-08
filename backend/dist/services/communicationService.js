"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.dispatchCommunication = dispatchCommunication;
const nodemailer_1 = __importDefault(require("nodemailer"));
const env_1 = require("../config/env");
async function dispatchCommunication(input) {
    if (input.channel === 'EMAIL' && env_1.env.smtpHost && env_1.env.smtpUser && env_1.env.smtpPass) {
        const transporter = nodemailer_1.default.createTransport({
            host: env_1.env.smtpHost,
            port: env_1.env.smtpPort,
            secure: env_1.env.smtpPort === 465,
            auth: { user: env_1.env.smtpUser, pass: env_1.env.smtpPass },
        });
        const info = await transporter.sendMail({
            from: env_1.env.smtpFrom,
            to: input.recipient,
            subject: input.subject || 'RecoverIQ Payment Reminder',
            text: input.body,
        });
        return {
            providerReference: info.messageId,
            isSimulated: false,
            status: 'SENT',
            provider: 'nodemailer-smtp',
        };
    }
    // Simulation adapter for SMS / WhatsApp / Email without external credentials
    const ref = `SIM-${input.channel}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    return {
        providerReference: ref,
        isSimulated: true,
        status: 'SIMULATED',
        provider: `${input.channel.toLowerCase()}-simulation-adapter`,
    };
}
//# sourceMappingURL=communicationService.js.map