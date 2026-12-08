import nodemailer from 'nodemailer';
import { CommunicationChannel } from '@prisma/client';
import { env } from '../config/env';

export interface DispatchInput {
  channel: CommunicationChannel;
  recipient: string;
  subject?: string;
  body: string;
}

export interface DispatchResult {
  providerReference: string;
  isSimulated: boolean;
  status: 'SIMULATED' | 'SENT';
  provider: string;
}

export async function dispatchCommunication(input: DispatchInput): Promise<DispatchResult> {
  if (input.channel === 'EMAIL' && env.smtpHost && env.smtpUser && env.smtpPass) {
    const transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      auth: { user: env.smtpUser, pass: env.smtpPass },
    });

    const info = await transporter.sendMail({
      from: env.smtpFrom,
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
