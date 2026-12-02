import "server-only";
import type { EmailMessage } from "./index";

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function layout(title: string, intro: string, actionLabel: string, url: string, outro: string) {
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;color:#1f2329;max-width:520px;margin:24px auto;padding:0 16px">
<p style="font-weight:600;letter-spacing:.04em">POST_WOMAN</p>
<h1 style="font-size:18px">${escapeHtml(title)}</h1>
<p>${escapeHtml(intro)}</p>
<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#0f8b8d;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${escapeHtml(actionLabel)}</a></p>
<p style="font-size:13px;color:#5b6270">If the button does not work, copy this link:<br>${escapeHtml(url)}</p>
<p style="font-size:13px;color:#5b6270">${escapeHtml(outro)}</p>
</body></html>`;
  const text = `${title}\n\n${intro}\n\n${actionLabel}: ${url}\n\n${outro}\n`;
  return { html, text };
}

export function verificationEmail(to: string, name: string, url: string): EmailMessage {
  const { html, text } = layout(
    "Verify your email address",
    `Hi ${name}, confirm this email address to finish setting up your POST_WOMAN account.`,
    "Verify email",
    url,
    "If you did not create an account, you can ignore this email.",
  );
  return { to, subject: "Verify your POST_WOMAN email address", html, text };
}

export function resetPasswordEmail(to: string, name: string, url: string): EmailMessage {
  const { html, text } = layout(
    "Reset your password",
    `Hi ${name}, we received a request to reset your POST_WOMAN password. The link expires in 1 hour.`,
    "Reset password",
    url,
    "If you did not request a password reset, you can ignore this email; your password stays unchanged.",
  );
  return { to, subject: "Reset your POST_WOMAN password", html, text };
}

export function invitationEmail(
  to: string,
  inviter: string,
  orgName: string,
  role: string,
  url: string,
): EmailMessage {
  const { html, text } = layout(
    `Join ${orgName} on POST_WOMAN`,
    `${inviter} invited you to join the organization "${orgName}" as ${role.toLowerCase()}. The invitation expires in 7 days.`,
    "View invitation",
    url,
    "If you weren't expecting this invitation, you can ignore this email.",
  );
  return { to, subject: `${inviter} invited you to ${orgName} on POST_WOMAN`, html, text };
}
