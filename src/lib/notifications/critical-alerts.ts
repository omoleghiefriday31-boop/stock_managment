import nodemailer from 'nodemailer';
import type { AsyncInventoryStore } from '@/lib/data/store-types';
import {
  buildWhatsAppShareUrl,
  CRITICAL_ALERT_RECIPIENT_IDS,
  normalizeWhatsAppE164,
  resolveAlertRecipients,
} from '@/lib/notifications/whatsapp-links';
import type {
  AlertChannelOutcome,
  AlertRecipientTarget,
  AlertTransportConfigStatus,
  CriticalAlertDispatchSummary,
  DataEnvironment,
  StaffMember,
  VariantDetailView,
} from '@/lib/types/inventory';

export {
  buildWhatsAppShareUrl,
  CRITICAL_ALERT_RECIPIENT_IDS,
  normalizeWhatsAppE164,
  resolveAlertRecipients,
};

export interface CriticalAlertMessageContent {
  subject: string;
  text: string;
  html: string;
}

export interface AlertTransportOverrides {
  sendMail?: (params: {
    recipients: AlertRecipientTarget[];
    subject: string;
    text: string;
    html: string;
  }) => Promise<AlertChannelOutcome>;
  sendWhatsapp?: (params: {
    recipients: AlertRecipientTarget[];
    text: string;
    detail: VariantDetailView;
  }) => Promise<AlertChannelOutcome>;
  allowInTest?: boolean;
}

export function resolveAppBaseUrl(explicitOrigin?: string | null): string {
  const envUrl = (
    explicitOrigin ||
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '') ||
    'https://stock-managment-cni1.vercel.app'
  ).trim();
  return envUrl.replace(/\/+$/, '');
}

export function getAlertTransportConfig(
  staffList: StaffMember[] = []
): AlertTransportConfigStatus {
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();

  const emailProvider: AlertTransportConfigStatus['emailProvider'] =
    smtpUser && smtpPass ? 'smtp' : resendKey ? 'resend' : 'none';
  const emailFrom =
    emailProvider === 'smtp'
      ? process.env.SMTP_FROM?.trim() || smtpUser || null
      : emailProvider === 'resend'
        ? process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev'
        : null;

  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = process.env.TWILIO_WHATSAPP_FROM?.trim();

  const metaToken = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  const metaPhoneId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();

  const whatsappProvider: AlertTransportConfigStatus['whatsappProvider'] =
    twilioSid && twilioToken && twilioFrom
      ? 'twilio'
      : metaToken && metaPhoneId
        ? 'meta_cloud'
        : webhookUrl
          ? 'webhook'
          : 'none';

  return {
    emailProvider,
    emailConfigured: emailProvider !== 'none',
    emailFrom,
    whatsappProvider,
    whatsappConfigured: whatsappProvider !== 'none',
    recipients: resolveAlertRecipients(staffList),
  };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function buildCriticalAlertMessage(
  detail: VariantDetailView,
  appBaseUrl: string
): CriticalAlertMessageContent {
  const isOut = detail.stockStatus === 'out_of_stock' || detail.currentQuantity <= 0;
  const isLow = detail.stockStatus === 'low_stock';
  const statusBadge = isOut
    ? 'OUT OF STOCK'
    : isLow
      ? 'RUNNING LOW'
      : 'CRITICAL STOCK ALERT';
  const productLabel = `${detail.productType.name} — ${detail.variant.name}`;
  const productLink = `${appBaseUrl}/products/${detail.variant.id}`;
  const subject = `${isOut ? 'OUT OF STOCK' : isLow ? 'RUNNING LOW' : 'CRITICAL'}: ${detail.productType.name} (${detail.variant.name} · ${detail.variant.sku}) ${isLow ? 'is running low' : 'is about to finish'}`;

  const text = [
    `${statusBadge} — Xtreme Cardz Inventory`,
    ``,
    `Product Type: ${detail.productType.name}`,
    `Category: ${detail.category.name}`,
    `Variant / Item: ${detail.variant.name} (SKU: ${detail.variant.sku})`,
    `Remaining Stock: ${detail.currentQuantity} ${detail.variant.unitCode} (${detail.remainingPercent}% left)`,
    `Critical Threshold: ${detail.effectiveCriticalQuantity} ${detail.variant.unitCode} | Minimum: ${detail.effectiveMinQuantity} ${detail.variant.unitCode}`,
    detail.variant.reorderQuantity > 0
      ? `Suggested Reorder: ${detail.variant.reorderQuantity} ${detail.variant.unitCode}`
      : null,
    ``,
    `${detail.productType.name} (${detail.variant.name}) needs immediate restocking.`,
    `Open item: ${productLink}`,
  ]
    .filter((line) => line !== null)
    .join('\n');

  const accentColor = isOut ? '#DC4444' : '#D77A27';
  const html = `
  <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background:#F7F8FC; padding:24px; color:#172033;">
    <div style="max-width:560px; margin:0 auto; background:#FFFFFF; border:1px solid #E7EAF0; border-radius:16px; overflow:hidden;">
      <div style="background:${accentColor}; color:#FFFFFF; padding:16px 22px;">
        <div style="font-size:11px; font-weight:700; letter-spacing:0.12em; text-transform:uppercase; opacity:0.9;">
          Xtreme Cardz Stock Alert
        </div>
        <div style="font-size:18px; font-weight:700; margin-top:4px;">
          ${escapeHtml(statusBadge)}: ${escapeHtml(productLabel)}
        </div>
      </div>
      <div style="padding:22px;">
        <p style="margin:0 0 16px; font-size:14px; line-height:1.5; color:#475569;">
          Stock for product type <strong style="color:#172033;">${escapeHtml(detail.productType.name)}</strong>
          (${escapeHtml(detail.variant.name)}) has reached a critical level and is about to finish.
        </p>
        <table style="width:100%; border-collapse:collapse; font-size:13px; background:#F8FAFC; border-radius:12px; overflow:hidden;">
          <tr>
            <td style="padding:10px 14px; color:#64748B; border-bottom:1px solid #E7EAF0;">Category</td>
            <td style="padding:10px 14px; font-weight:600; text-align:right; border-bottom:1px solid #E7EAF0;">${escapeHtml(detail.category.name)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px; color:#64748B; border-bottom:1px solid #E7EAF0;">Product Type</td>
            <td style="padding:10px 14px; font-weight:600; text-align:right; border-bottom:1px solid #E7EAF0;">${escapeHtml(detail.productType.name)}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px; color:#64748B; border-bottom:1px solid #E7EAF0;">Variant &amp; SKU</td>
            <td style="padding:10px 14px; font-weight:600; text-align:right; border-bottom:1px solid #E7EAF0;">${escapeHtml(detail.variant.name)} (${escapeHtml(detail.variant.sku)})</td>
          </tr>
          <tr>
            <td style="padding:10px 14px; color:#64748B; border-bottom:1px solid #E7EAF0;">Remaining Stock</td>
            <td style="padding:10px 14px; font-weight:700; color:${accentColor}; text-align:right; border-bottom:1px solid #E7EAF0;">${detail.currentQuantity} ${escapeHtml(detail.variant.unitCode)} (${detail.remainingPercent}%)</td>
          </tr>
          <tr>
            <td style="padding:10px 14px; color:#64748B;">Minimum / Critical</td>
            <td style="padding:10px 14px; font-weight:600; text-align:right;">${detail.effectiveMinQuantity} / ${detail.effectiveCriticalQuantity} ${escapeHtml(detail.variant.unitCode)}</td>
          </tr>
        </table>
        <div style="margin-top:20px;">
          <a href="${escapeHtml(productLink)}" style="display:inline-block; background:#4263EB; color:#FFFFFF; text-decoration:none; font-size:13px; font-weight:600; padding:11px 18px; border-radius:10px;">
            Open Item &amp; Restock
          </a>
        </div>
      </div>
    </div>
  </div>`;

  return { subject, text, html };
}

async function sendEmailsViaConfiguredProvider(params: {
  recipients: AlertRecipientTarget[];
  subject: string;
  text: string;
  html: string;
}): Promise<AlertChannelOutcome> {
  const emailTargets = params.recipients.filter((r) => Boolean(r.email));
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();

  if (smtpUser && smtpPass) {
    const host = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
    const port = Number(process.env.SMTP_PORT || 465);
    const secure = process.env.SMTP_SECURE
      ? process.env.SMTP_SECURE === 'true'
      : port === 465;
    const from =
      process.env.SMTP_FROM?.trim() || `Xtreme Cardz Alerts <${smtpUser}>`;

    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user: smtpUser, pass: smtpPass },
      });

      const failedRecipients: string[] = [];
      let deliveredCount = 0;

      for (const recipient of emailTargets) {
        try {
          await transporter.sendMail({
            from,
            to: recipient.email,
            subject: params.subject,
            text: params.text,
            html: params.html,
          });
          deliveredCount += 1;
        } catch {
          failedRecipients.push(`${recipient.fullName} (${recipient.email})`);
        }
      }

      return {
        provider: 'smtp',
        configured: true,
        attempted: true,
        sent: deliveredCount > 0 && failedRecipients.length === 0,
        alreadySent: false,
        deliveredCount,
        failedRecipients,
        ...(failedRecipients.length > 0
          ? { error: `Failed sending to ${failedRecipients.join(', ')}` }
          : {}),
      };
    } catch (err) {
      return {
        provider: 'smtp',
        configured: true,
        attempted: true,
        sent: false,
        alreadySent: false,
        deliveredCount: 0,
        failedRecipients: emailTargets.map((r) => `${r.fullName} (${r.email})`),
        error: err instanceof Error ? err.message : 'SMTP delivery failed.',
      };
    }
  }

  if (resendKey) {
    const from =
      process.env.RESEND_FROM_EMAIL?.trim() ||
      'Xtreme Cardz Alerts <onboarding@resend.dev>';
    const failedRecipients: string[] = [];
    const errorMessages: string[] = [];
    let deliveredCount = 0;

    for (const recipient of emailTargets) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from,
            to: [recipient.email],
            subject: params.subject,
            text: params.text,
            html: params.html,
          }),
        });
        if (res.ok) {
          deliveredCount += 1;
        } else {
          const errBody = await res.text().catch(() => res.statusText);
          failedRecipients.push(`${recipient.fullName} (${recipient.email})`);
          errorMessages.push(errBody);
        }
      } catch (err) {
        failedRecipients.push(`${recipient.fullName} (${recipient.email})`);
        errorMessages.push(err instanceof Error ? err.message : 'Network error');
      }
    }

    return {
      provider: 'resend',
      configured: true,
      attempted: true,
      sent: deliveredCount > 0 && failedRecipients.length === 0,
      alreadySent: false,
      deliveredCount,
      failedRecipients,
      ...(errorMessages.length > 0 ? { error: errorMessages[0] } : {}),
    };
  }

  return {
    provider: 'none',
    configured: false,
    attempted: false,
    sent: false,
    alreadySent: false,
    deliveredCount: 0,
    failedRecipients: [],
  };
}

async function sendWhatsAppViaConfiguredProvider(params: {
  recipients: AlertRecipientTarget[];
  text: string;
  detail: VariantDetailView;
}): Promise<AlertChannelOutcome> {
  const targets = params.recipients.filter((r) => Boolean(r.whatsappE164));

  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = process.env.TWILIO_WHATSAPP_FROM?.trim();

  if (twilioSid && twilioToken && twilioFrom) {
    const normalizedFrom = twilioFrom.startsWith('whatsapp:')
      ? twilioFrom
      : `whatsapp:${twilioFrom}`;
    const authHeader = `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64')}`;
    const failedRecipients: string[] = [];
    const errorMessages: string[] = [];
    let deliveredCount = 0;

    for (const recipient of targets) {
      const to = `whatsapp:${recipient.whatsappE164}`;
      try {
        const body = new URLSearchParams({
          From: normalizedFrom,
          To: to,
          Body: params.text,
        });
        const res = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: authHeader,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body,
          }
        );
        if (res.ok) {
          deliveredCount += 1;
        } else {
          const errBody = await res.text().catch(() => res.statusText);
          failedRecipients.push(`${recipient.fullName} (${recipient.whatsappE164})`);
          errorMessages.push(errBody);
        }
      } catch (err) {
        failedRecipients.push(`${recipient.fullName} (${recipient.whatsappE164})`);
        errorMessages.push(err instanceof Error ? err.message : 'Network error');
      }
    }

    return {
      provider: 'twilio',
      configured: true,
      attempted: true,
      sent: deliveredCount > 0 && failedRecipients.length === 0,
      alreadySent: false,
      deliveredCount,
      failedRecipients,
      ...(errorMessages.length > 0 ? { error: errorMessages[0] } : {}),
    };
  }

  const metaToken = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  const metaPhoneId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME?.trim();
  const templateLang = process.env.WHATSAPP_TEMPLATE_LANG?.trim() || 'en_US';

  if (metaToken && metaPhoneId) {
    const failedRecipients: string[] = [];
    const errorMessages: string[] = [];
    let deliveredCount = 0;

    for (const recipient of targets) {
      const toDigits = String(recipient.whatsappE164).replace(/\D/g, '');
      const payload = templateName
        ? {
          messaging_product: 'whatsapp',
          to: toDigits,
          type: 'template',
          template: {
            name: templateName,
            language: { code: templateLang },
            components: [
              {
                type: 'body',
                parameters: [
                  {
                    type: 'text',
                    text: `${params.detail.productType.name} — ${params.detail.variant.name} (${params.detail.variant.sku})`,
                  },
                  {
                    type: 'text',
                    text: `${params.detail.currentQuantity} ${params.detail.variant.unitCode} (${params.detail.remainingPercent}%)`,
                  },
                ],
              },
            ],
          },
        }
        : {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: toDigits,
          type: 'text',
          text: { preview_url: false, body: params.text },
        };

      try {
        const res = await fetch(
          `https://graph.facebook.com/v21.0/${metaPhoneId}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${metaToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          }
        );
        if (res.ok) {
          deliveredCount += 1;
        } else {
          const errBody = await res.text().catch(() => res.statusText);
          failedRecipients.push(`${recipient.fullName} (${recipient.whatsappE164})`);
          errorMessages.push(errBody);
        }
      } catch (err) {
        failedRecipients.push(`${recipient.fullName} (${recipient.whatsappE164})`);
        errorMessages.push(err instanceof Error ? err.message : 'Network error');
      }
    }

    return {
      provider: 'meta_cloud',
      configured: true,
      attempted: true,
      sent: deliveredCount > 0 && failedRecipients.length === 0,
      alreadySent: false,
      deliveredCount,
      failedRecipients,
      ...(errorMessages.length > 0 ? { error: errorMessages[0] } : {}),
    };
  }

  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL?.trim();
  const webhookSecret = process.env.WHATSAPP_WEBHOOK_SECRET?.trim();
  if (webhookUrl) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (webhookSecret) {
        headers.Authorization = `Bearer ${webhookSecret}`;
      }
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          event: 'critical_stock_alert',
          category: params.detail.category.name,
          productType: params.detail.productType.name,
          variantName: params.detail.variant.name,
          sku: params.detail.variant.sku,
          currentQuantity: params.detail.currentQuantity,
          unitCode: params.detail.variant.unitCode,
          remainingPercent: params.detail.remainingPercent,
          stockStatus: params.detail.stockStatus,
          message: params.text,
          recipients: targets.map((r) => ({
            name: r.fullName,
            phone: r.whatsappE164,
            email: r.email,
          })),
        }),
      });
      if (res.ok) {
        return {
          provider: 'webhook',
          configured: true,
          attempted: true,
          sent: true,
          alreadySent: false,
          deliveredCount: targets.length,
          failedRecipients: [],
        };
      }
      const errBody = await res.text().catch(() => res.statusText);
      return {
        provider: 'webhook',
        configured: true,
        attempted: true,
        sent: false,
        alreadySent: false,
        deliveredCount: 0,
        failedRecipients: targets.map((r) => r.fullName),
        error: errBody,
      };
    } catch (err) {
      return {
        provider: 'webhook',
        configured: true,
        attempted: true,
        sent: false,
        alreadySent: false,
        deliveredCount: 0,
        failedRecipients: targets.map((r) => r.fullName),
        error: err instanceof Error ? err.message : 'Webhook delivery failed.',
      };
    }
  }

  return {
    provider: 'none',
    configured: false,
    attempted: false,
    sent: false,
    alreadySent: false,
    deliveredCount: 0,
    failedRecipients: [],
  };
}

export async function dispatchCriticalStockAlertForVariant(
  store: AsyncInventoryStore,
  env: DataEnvironment,
  variantId: string,
  options?: {
    force?: boolean;
    appBaseUrl?: string | null;
    transports?: AlertTransportOverrides;
  }
): Promise<CriticalAlertDispatchSummary | null> {
  if (env !== 'production') return null;

  const detail = await store.getVariantDetail(variantId, env);
  if (!detail || !detail.variant.isActive) return null;

  const isAlertWorthy =
    detail.stockStatus === 'low_stock' ||
    detail.stockStatus === 'critical' ||
    detail.stockStatus === 'out_of_stock';
  if (!isAlertWorthy) return null;

  const staffList = await store.listStaff();
  const recipients = resolveAlertRecipients(staffList);
  const appBaseUrl = resolveAppBaseUrl(options?.appBaseUrl);
  const content = buildCriticalAlertMessage(detail, appBaseUrl);

  const whatsappShareLinks = recipients
    .filter((r) => Boolean(r.whatsappE164))
    .map((r) => ({
      name: r.fullName,
      phone: String(r.whatsappE164),
      url: buildWhatsAppShareUrl(String(r.whatsappE164), content.text),
    }));

  const isVitest = Boolean(process.env.VITEST);
  const transportStatus = getAlertTransportConfig(staffList);
  const state = await store.getCriticalAlertState(variantId, env);

  let emailOutcome: AlertChannelOutcome;
  if (state.emailSent && !options?.force) {
    emailOutcome = {
      provider: transportStatus.emailProvider,
      configured: transportStatus.emailConfigured,
      attempted: false,
      sent: true,
      alreadySent: true,
      deliveredCount: recipients.length,
      failedRecipients: [],
    };
  } else if (isVitest && !options?.transports?.allowInTest) {
    emailOutcome = {
      provider: transportStatus.emailProvider,
      configured: transportStatus.emailConfigured,
      attempted: false,
      sent: false,
      alreadySent: false,
      deliveredCount: 0,
      failedRecipients: [],
    };
  } else {
    const mailFn = options?.transports?.sendMail ?? sendEmailsViaConfiguredProvider;
    emailOutcome = await mailFn({
      recipients,
      subject: content.subject,
      text: content.text,
      html: content.html,
    });
    if (emailOutcome.sent) {
      await store.markCriticalAlertSent(variantId, env, 'email');
    }
  }

  let whatsappOutcome: AlertChannelOutcome;
  if (state.whatsappSent && !options?.force) {
    whatsappOutcome = {
      provider: transportStatus.whatsappProvider,
      configured: transportStatus.whatsappConfigured,
      attempted: false,
      sent: true,
      alreadySent: true,
      deliveredCount: recipients.length,
      failedRecipients: [],
    };
  } else if (isVitest && !options?.transports?.allowInTest) {
    whatsappOutcome = {
      provider: transportStatus.whatsappProvider,
      configured: transportStatus.whatsappConfigured,
      attempted: false,
      sent: false,
      alreadySent: false,
      deliveredCount: 0,
      failedRecipients: [],
    };
  } else {
    const waFn = options?.transports?.sendWhatsapp ?? sendWhatsAppViaConfiguredProvider;
    whatsappOutcome = await waFn({
      recipients,
      text: content.text,
      detail,
    });
    if (whatsappOutcome.sent) {
      await store.markCriticalAlertSent(variantId, env, 'whatsapp');
    }
  }

  return {
    variantId: detail.variant.id,
    sku: detail.variant.sku,
    productTypeName: detail.productType.name,
    variantName: detail.variant.name,
    categoryName: detail.category.name,
    stockStatus: detail.stockStatus,
    currentQuantity: detail.currentQuantity,
    unitCode: detail.variant.unitCode,
    remainingPercent: detail.remainingPercent,
    criticalTriggered: true,
    recipients,
    email: emailOutcome,
    whatsapp: whatsappOutcome,
    whatsappShareLinks,
  };
}

export async function dispatchAllPendingCriticalAlerts(
  store: AsyncInventoryStore,
  env: DataEnvironment,
  options?: {
    force?: boolean;
    appBaseUrl?: string | null;
    transports?: AlertTransportOverrides;
  }
): Promise<CriticalAlertDispatchSummary[]> {
  if (env !== 'production') return [];
  const items = await store.listCatalogueItems(env, false);
  const criticalItems = items.filter(
    (item) =>
      item.stockStatus === 'low_stock' ||
      item.stockStatus === 'critical' ||
      item.stockStatus === 'out_of_stock'
  );

  const results: CriticalAlertDispatchSummary[] = [];
  for (const item of criticalItems) {
    const summary = await dispatchCriticalStockAlertForVariant(
      store,
      env,
      item.variant.id,
      options
    );
    if (summary) results.push(summary);
  }
  return results;
}

export async function sendTestCriticalAlert(
  store: AsyncInventoryStore,
  env: DataEnvironment,
  appBaseUrl?: string | null,
  transports?: AlertTransportOverrides
): Promise<CriticalAlertDispatchSummary> {
  const [staffList, items] = await Promise.all([
    store.listStaff(),
    store.listCatalogueItems(env, false),
  ]);
  const recipients = resolveAlertRecipients(staffList);
  const resolvedUrl = resolveAppBaseUrl(appBaseUrl);

  const sampleItem =
    items.find(
      (i) =>
        i.stockStatus === 'low_stock' ||
        i.stockStatus === 'critical' ||
        i.stockStatus === 'out_of_stock'
    ) ?? items[0];

  const sampleDetail: VariantDetailView = sampleItem
    ? {
      ...sampleItem,
      ledgerSummary: {
        openingQuantity: sampleItem.currentQuantity,
        stockReceived: sampleItem.totalReceived,
        stockIssued: sampleItem.totalIssued,
        netAdjustments: sampleItem.netAdjustments,
        closingQuantity: sampleItem.currentQuantity,
      },
      estimatedDaysRemaining: null,
      averageDailyIssue: 0,
      batches: [],
      transactions: [],
    }
    : {
      variant: {
        id: 'sample-variant',
        productTypeId: 'sample-pt',
        name: 'Classic Lustre',
        sku: 'CAR-RFID-CLA',
        unitCode: 'pieces',
        minStockThreshold: 10,
        criticalStockThreshold: 5,
        reorderQuantity: 500,
        trackBatches: false,
        trackExpiry: false,
        allocationStrategy: 'NONE',
        customAttributes: {},
        isActive: true,
        isDemo: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      productType: {
        id: 'sample-pt',
        categoryId: 'sample-cat',
        name: 'RFID',
        slug: 'rfid',
        description: null,
        isStandalone: false,
        isActive: true,
        isDemo: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      category: {
        id: 'sample-cat',
        name: 'CARD',
        slug: 'card',
        description: null,
        customFieldSchema: [],
        sortOrder: 1,
        isActive: true,
        isDemo: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      currentQuantity: 25,
      stockReferenceQuantity: 1000,
      effectiveMinQuantity: 100,
      effectiveCriticalQuantity: 50,
      remainingPercent: 2.5,
      totalReceived: 1000,
      totalIssued: 975,
      netAdjustments: 0,
      stockStatus: 'critical',
      lastTransactionAt: new Date().toISOString(),
      activeBatchCount: 0,
      nearestExpiryDate: null,
      ledgerSummary: {
        openingQuantity: 1000,
        stockReceived: 0,
        stockIssued: 975,
        netAdjustments: 0,
        closingQuantity: 25,
      },
      estimatedDaysRemaining: null,
      averageDailyIssue: 0,
      batches: [],
      transactions: [],
    };

  const content = buildCriticalAlertMessage(sampleDetail, resolvedUrl);
  const subject = `[TEST ALERT] ${content.subject}`;
  const text = `[TEST ALERT — Xtreme Cardz]\n\n${content.text}`;

  const mailFn = transports?.sendMail ?? sendEmailsViaConfiguredProvider;
  const waFn = transports?.sendWhatsapp ?? sendWhatsAppViaConfiguredProvider;

  const [email, whatsapp] = await Promise.all([
    mailFn({ recipients, subject, text, html: content.html }),
    waFn({ recipients, text, detail: sampleDetail }),
  ]);

  return {
    variantId: sampleDetail.variant.id,
    sku: sampleDetail.variant.sku,
    productTypeName: sampleDetail.productType.name,
    variantName: sampleDetail.variant.name,
    categoryName: sampleDetail.category.name,
    stockStatus: 'critical',
    currentQuantity: sampleDetail.currentQuantity,
    unitCode: sampleDetail.variant.unitCode,
    remainingPercent: sampleDetail.remainingPercent,
    criticalTriggered: true,
    recipients,
    email,
    whatsapp,
    whatsappShareLinks: recipients
      .filter((r) => Boolean(r.whatsappE164))
      .map((r) => ({
        name: r.fullName,
        phone: String(r.whatsappE164),
        url: buildWhatsAppShareUrl(String(r.whatsappE164), content.text),
      })),
  };
}
