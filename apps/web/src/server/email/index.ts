import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { serverEnv } from "@/server/env";
import { logger } from "@/server/logger";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Outcome of a send attempt. "not_configured" means no real delivery happened (console
 * provider) and callers must not tell the user that an email was sent.
 */
export type DeliveryStatus = "sent" | "not_configured";

export interface EmailProvider {
  readonly kind: "smtp" | "console";
  send(message: EmailMessage): Promise<DeliveryStatus>;
}

class ConsoleEmailProvider implements EmailProvider {
  readonly kind = "console" as const;
  async send(message: EmailMessage): Promise<DeliveryStatus> {
    // Development aid only. The link is logged so a local developer can complete flows.
    logger.warn("email NOT DELIVERED (EMAIL_PROVIDER=console)", {
      to: message.to,
      subject: message.subject,
      body: message.text,
    });
    return "not_configured";
  }
}

class SmtpEmailProvider implements EmailProvider {
  readonly kind = "smtp" as const;
  private transporter: Transporter;
  constructor(private readonly from: string) {
    const env = serverEnv();
    this.transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    });
  }
  async send(message: EmailMessage): Promise<DeliveryStatus> {
    await this.transporter.sendMail({ from: this.from, ...message });
    return "sent";
  }
}

let provider: EmailProvider | undefined;

export function emailProvider(): EmailProvider {
  if (!provider) {
    const env = serverEnv();
    provider =
      env.EMAIL_PROVIDER === "smtp"
        ? new SmtpEmailProvider(env.EMAIL_FROM)
        : new ConsoleEmailProvider();
  }
  return provider;
}

export function isEmailDeliveryConfigured(): boolean {
  return serverEnv().EMAIL_PROVIDER === "smtp";
}
