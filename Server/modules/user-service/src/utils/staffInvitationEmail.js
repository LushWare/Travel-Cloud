import { sendEmail } from '../services/email.client.js';
import logger from '../config/logger.js';

const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const roleLabel = (role) => ({ admin: 'administrator', salesRep: 'sales representative', vendor: 'vendor' }[role] || 'team member');

export async function sendStaffInvitationEmail({ email, name, tempPassword, role }) {
  const loginUrl = (globalThis.__monolithEnv["user-service"].MANAGEMENT_URL || 'http://localhost:5174').replace(/\/$/, '');
  const label = roleLabel(role);
  const safeName = escapeHtml(name);
  const safeRole = escapeHtml(label);
  const safePassword = escapeHtml(tempPassword);
  const safeLoginUrl = escapeHtml(loginUrl);

  const subject = 'Your LushTravel CRM account invitation';
  const text = `Hello ${name},\n\nYour ${label} account is ready. Sign in at ${loginUrl} with this temporary password: ${tempPassword}\n\nYou will be asked to create a new password on your first sign-in. If you were not expecting this invitation, contact your administrator.`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a"><main style="max-width:560px;margin:0 auto;padding:32px;background:#fff;border:1px solid #e2e8f0;border-radius:8px"><h1 style="font-size:22px">Your account is ready</h1><p>Hello ${safeName},</p><p>Your ${safeRole} account has been created. Sign in to LushTravel CRM using the temporary password below:</p><p><strong>Email:</strong> ${escapeHtml(email)}<br><strong>Temporary password:</strong> <code>${safePassword}</code></p><p><a href="${safeLoginUrl}">Open LushTravel CRM</a></p><p>You will be asked to choose a new password on your first sign-in. If you were not expecting this invitation, contact your administrator.</p><hr><small>This is an automated message. Please do not reply.</small></main></body></html>`;

  return sendEmail({
    to: email,
    subject,
    html,
    text,
    meta: { sourceService: 'user-service', kind: 'staff_invitation' },
  });
}

export async function sendStaffInvitationSafely({ email, name, tempPassword, role, requestId }) {
  try {
    await sendStaffInvitationEmail({ email, name, tempPassword, role });
    return true;
  } catch (err) {
    logger.error({ err, role, requestId }, 'Failed to deliver staff invitation email');
    return false;
  }
}