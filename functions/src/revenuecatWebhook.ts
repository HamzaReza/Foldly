/**
 * revenuecatWebhook (HTTPS, spec §20.4). RevenueCat sends the configured Authorization header
 * value with every event; anything else gets 401. Grants are written once per document id in a
 * transaction, so RevenueCat's retries never grant twice.
 */
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions/v2';
import { onRequest } from 'firebase-functions/v2/https';

import { isAuthorized, parseWebhookBody, planWebhook } from './logic/webhook';
import { db } from './admin';

export const REVENUECAT_WEBHOOK_AUTH = defineSecret('REVENUECAT_WEBHOOK_AUTH');

export interface WebhookRequest {
  method: string;
  authorization: string | undefined;
  body: unknown;
}

export interface WebhookResponse {
  status: number;
  body: Record<string, unknown>;
}

export async function handleRevenueCatWebhook(
  store: Firestore,
  secret: string,
  req: WebhookRequest,
): Promise<WebhookResponse> {
  if (req.method !== 'POST') return { status: 405, body: { error: 'method_not_allowed' } };
  if (!isAuthorized(req.authorization, secret)) {
    return { status: 401, body: { error: 'unauthorized' } };
  }
  const event = parseWebhookBody(req.body);
  if (event === null) return { status: 400, body: { error: 'bad_body' } };

  const plan = planWebhook(event);
  if (plan.kind === 'ignore') {
    logger.info('revenuecatWebhook ignored', { type: event.type, reason: plan.reason });
    return { status: 200, body: { ok: true, result: 'ignored', reason: plan.reason } };
  }

  const ref = store.doc(`users/${plan.uid}/grants/${plan.docId}`);
  const created = await store.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) return false;
    tx.create(ref, { ...plan.grant, applied: false, createdAt: FieldValue.serverTimestamp() });
    return true;
  });
  logger.info('revenuecatWebhook grant', {
    type: event.type,
    uid: plan.uid,
    docId: plan.docId,
    refund: plan.refund,
    created,
  });
  return { status: 200, body: { ok: true, result: created ? 'granted' : 'duplicate' } };
}

export const revenuecatWebhook = onRequest(
  {
    region: 'us-central1',
    // Public at the network level; the handler itself rejects any request without the secret.
    invoker: 'public',
    secrets: [REVENUECAT_WEBHOOK_AUTH],
    memory: '256MiB',
    timeoutSeconds: 30,
    maxInstances: 5,
  },
  async (req, res) => {
    try {
      const out = await handleRevenueCatWebhook(db(), REVENUECAT_WEBHOOK_AUTH.value(), {
        method: req.method,
        authorization: req.get('authorization'),
        body: req.body,
      });
      res.status(out.status).json(out.body);
    } catch (e) {
      logger.error('revenuecatWebhook failed', { error: String(e) });
      res.status(500).json({ error: 'internal' });
    }
  },
);
