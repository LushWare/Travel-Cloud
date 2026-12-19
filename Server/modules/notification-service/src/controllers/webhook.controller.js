import asyncHandler from '../utils/asyncHandler.js';
import AppError from '../utils/appError.js';
import { verifyWebhookSignature, getLeadData, mapFacebookLeadToLead } from '../utils/facebook.js';
import { mapGoogleAdsLead } from '../utils/googleAds.js';
import { submitFacebookLead, submitGoogleAdsLead, logWhatsappCommunication } from '../services/lead.client.js';
import logger from '../config/logger.js';

export const verifyWebhook = asyncHandler(async (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (!mode || !token) throw new AppError('Missing mode or token', 403);

  if (mode === 'subscribe' && token === globalThis.__monolithEnv["notification-service"].FACEBOOK_VERIFY_TOKEN) {
    req.log.info('Facebook webhook verified');
    res.status(200).send(challenge);
  } else {
    throw new AppError('Verification failed', 403);
  }
});

export const handleLeadWebhook = asyncHandler(async (req, res) => {
  const signature = req.get('X-Hub-Signature-256');
  const appSecret = globalThis.__monolithEnv["notification-service"].FACEBOOK_APP_SECRET;

  if (signature && appSecret) {
    const valid = verifyWebhookSignature(signature, req.rawBody, appSecret);
    if (!valid) throw new AppError('Invalid webhook signature', 401);
  } else if (globalThis.__monolithEnv["notification-service"].NODE_ENV === 'production') {
    throw new AppError('Webhook signature verification failed', 401);
  }

  const entry = req.body.entry;
  if (!Array.isArray(entry)) return res.status(200).json({ received: true });

  for (const entryItem of entry) {
    for (const change of entryItem.changes || []) {
      if (change.value?.leadgen_id) {
        processFacebookLead(change.value.leadgen_id, change.value.platform).catch((e) =>
          req.log.error({ err: e }, 'FB lead processing error')
        );
      }
    }
  }

  res.status(200).json({ received: true });
});

export const handleGoogleAdsLeadWebhook = asyncHandler(async (req, res) => {
  const expectedKey = globalThis.__monolithEnv["notification-service"].GOOGLE_ADS_WEBHOOK_KEY;
  const receivedKey = req.body?.google_key;
  if (!expectedKey) throw new AppError('Google Ads webhook is not configured', 503);
  if (typeof receivedKey !== 'string' || receivedKey !== expectedKey) {
    throw new AppError('Invalid Google Ads webhook key', 401);
  }

  const lead = mapGoogleAdsLead(req.body);
  if (!lead.leadId || (!lead.email && !lead.phone)) {
    throw new AppError('Google Ads lead must include a lead ID and email or phone', 400);
  }

  const result = await submitGoogleAdsLead(lead);
  req.log?.info?.({ leadId: result?.data?.leadId, duplicate: result?.data?.duplicate, test: lead.isTest }, 'Google Ads lead processed');
  return res.status(200).json({ received: true });
});

export const verifyWhatsappWebhook = asyncHandler(async (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (!mode || !token) throw new AppError('Missing mode or token', 403);

  if (mode === 'subscribe' && token === globalThis.__monolithEnv["notification-service"].WHATSAPP_VERIFY_TOKEN) {
    req.log.info('WhatsApp webhook verified');
    res.status(200).send(challenge);
  } else {
    throw new AppError('Verification failed', 403);
  }
});

export const handleWhatsappWebhook = asyncHandler(async (req, res) => {
  const signature = req.get('X-Hub-Signature-256');
  const appSecret = globalThis.__monolithEnv["notification-service"].WHATSAPP_APP_SECRET;

  if (signature && appSecret) {
    const valid = verifyWebhookSignature(signature, req.rawBody, appSecret);
    if (!valid) throw new AppError('Invalid webhook signature', 401);
  } else if (globalThis.__monolithEnv["notification-service"].NODE_ENV === 'production') {
    throw new AppError('Webhook signature verification failed', 401);
  }

  const entry = req.body.entry;
  if (!Array.isArray(entry)) return res.status(200).json({ received: true });

  for (const entryItem of entry) {
    for (const change of entryItem.changes || []) {
      processWhatsappChange(change.value || {}).catch((e) =>
        req.log.error({ err: e }, 'WhatsApp webhook processing error')
      );
    }
  }

  res.status(200).json({ received: true });
});

// Inbound customer messages and outbound delivery-status callbacks both
// arrive as `entry[].changes[].value` — matched to a lead by phone number
// and appended to that lead's timeline. Fire-and-forget, same as Facebook's
// lead processing: Meta needs a fast 200, not a completed pipeline.
async function processWhatsappChange(value) {
  for (const message of value.messages || []) {
    const occurredAt = message.timestamp ? new Date(Number(message.timestamp) * 1000).toISOString() : undefined;
    const body = message.text?.body || `[${message.type} message]`;
    await logWhatsappCommunication({ phone: message.from, notes: `WhatsApp (customer): ${body}`, occurredAt });
  }

  for (const status of value.statuses || []) {
    const occurredAt = status.timestamp ? new Date(Number(status.timestamp) * 1000).toISOString() : undefined;
    await logWhatsappCommunication({
      phone: status.recipient_id,
      notes: `WhatsApp status: ${status.status}`,
      occurredAt,
    });
  }
}

async function processFacebookLead(leadgenId, platformHint) {
  const accessToken = globalThis.__monolithEnv["notification-service"].FACEBOOK_PAGE_ACCESS_TOKEN;
  if (!accessToken) throw new Error('Facebook Page Access Token not configured');

  const fbData = await getLeadData(leadgenId, accessToken);
  const leadData = mapFacebookLeadToLead(fbData, platformHint);

  if (!leadData.email && !leadData.phone) {
    throw new Error('Lead must have email or phone');
  }

  // lead-service owns dedup, creation, and assignment (round-robin honors
  // Settings.assignmentMode — no separate flag needed here).
  const result = await submitFacebookLead({
    leadgenId,
    name: leadData.name,
    email: leadData.email,
    phone: leadData.phone,
    message: leadData.message,
    source: leadData.source,
  });

  if (result?.data?.duplicate) {
    logger.info({ leadgenId, email: leadData.email }, 'Duplicate FB lead detected');
  } else {
    logger.info({ leadId: result?.data?.leadId }, 'Created FB lead');
  }
}
