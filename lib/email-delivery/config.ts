export interface EmailDeliveryConfig {
  enabled: boolean;
  recipient: string;
  from: string;
  authCode: string;
  maxAttachmentBytes: number;
  smtp: {
    host: string;
    port: number;
    secure: boolean;
  };
}

type Environment = Record<string, string | undefined>;

function booleanSetting(value: string | undefined, fallback: boolean) {
  if (value === undefined || value.trim() === "") return fallback;
  return !["0", "false", "no", "off"].includes(value.trim().toLowerCase());
}

function numericSetting(value: string | undefined, fallback: number, minimum: number, maximum: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : fallback;
}

export function getEmailDeliveryConfig(environment: Environment = process.env) {
  const recipient = environment.EMAIL_RECIPIENT?.trim() || "853066732@qq.com";
  const from = environment.EMAIL_SMTP_USER?.trim() || recipient;
  const maximumMegabytes = numericSetting(environment.EMAIL_MAX_ATTACHMENT_MB, 18, 1, 100);
  return {
    enabled: booleanSetting(environment.EMAIL_ENABLED, true),
    recipient,
    from,
    authCode: environment.EMAIL_SMTP_AUTH_CODE?.trim() || "",
    maxAttachmentBytes: Math.round(maximumMegabytes * 1024 * 1024),
    smtp: {
      host: environment.EMAIL_SMTP_HOST?.trim() || "smtp.qq.com",
      port: Math.round(numericSetting(environment.EMAIL_SMTP_PORT, 465, 1, 65_535)),
      secure: booleanSetting(environment.EMAIL_SMTP_SECURE, true),
    },
  } satisfies EmailDeliveryConfig;
}

export function emailDeliveryReadiness(config = getEmailDeliveryConfig()) {
  if (!config.enabled) return { ready: false, reason: "邮件自动投递已关闭" } as const;
  if (!config.recipient) return { ready: false, reason: "尚未配置 EMAIL_RECIPIENT" } as const;
  if (!config.from) return { ready: false, reason: "尚未配置 EMAIL_SMTP_USER" } as const;
  if (!config.authCode) {
    return {
      ready: false,
      reason: "尚未配置 EMAIL_SMTP_AUTH_CODE（QQ 邮箱 SMTP 授权码）",
    } as const;
  }
  return { ready: true } as const;
}
