import { statSync } from "node:fs";
import path from "node:path";

import nodemailer from "nodemailer";

import {
  emailDeliveryReadiness,
  type EmailDeliveryConfig,
} from "../email-delivery/config";
import type {
  CandidateEmailAttachment,
  CandidateEmailMessage,
} from "../email-delivery/mailer";
import type { AnimalEditProject, AnimalRightsBasis, AnimalSourcePlatform } from "./types";

export type AnimalEmailOrientation = "landscape" | "portrait";

interface AnimalEmailBuildOptions {
  root?: string;
  fileSize?: (pathname: string) => number;
}

interface AnimalMailTransport {
  sendMail(message: CandidateEmailMessage): Promise<{ messageId?: string }>;
}

const PLATFORM_LABELS: Record<AnimalSourcePlatform, string> = {
  youtube: "YouTube",
  tiktok: "TikTok",
  douyin: "抖音",
  xiaohongshu: "小红书",
};

const RIGHTS_LABELS: Record<AnimalRightsBasis, string> = {
  owned: "自有素材",
  authorized: "已获作者授权",
  licensed: "许可素材",
  unknown: "尚未确认",
};

function resolvePublicPath(root: string, publicPath: string | undefined, label: string) {
  if (!publicPath) throw new Error(`${label}不存在，请先重新渲染动物视频项目`);
  return path.join(root, publicPath.replace(/^[/\\]+/, ""));
}

function validateAttachmentSize(
  label: string,
  attachments: CandidateEmailAttachment[],
  config: EmailDeliveryConfig,
  fileSize: (pathname: string) => number,
) {
  const total = attachments.reduce((sum, attachment) => sum + fileSize(attachment.path), 0);
  if (total > config.maxAttachmentBytes) {
    const megabytes = Math.round(config.maxAttachmentBytes / 1024 / 1024);
    throw new Error(`${label}邮件附件超过 ${megabytes}MB，请缩短片段后重新渲染`);
  }
}

function messageText(project: AnimalEditProject, orientation: AnimalEmailOrientation) {
  const sources = project.items.map((item, index) => {
    if (!item.candidate) return `${index + 1}. 来源记录缺失`;
    const candidate = item.candidate;
    const handle = candidate.creatorHandle ? ` ${candidate.creatorHandle}` : "";
    const note = candidate.rightsNote ? `（${candidate.rightsNote}）` : "";
    return [
      `${index + 1}. ${PLATFORM_LABELS[candidate.sourcePlatform]} · ${candidate.creatorName}${handle}`,
      `素材：${candidate.title}`,
      `片段：${item.inSeconds}s - ${item.outSeconds}s`,
      `权利依据：${RIGHTS_LABELS[candidate.rightsBasis]}${note}`,
      `来源：${candidate.sourceUrl}`,
    ].join("\n");
  });
  return [
    `可爱动物成片：${project.title}`,
    `方向：${orientation === "landscape" ? "横版 1920×1080" : "竖版 1080×1920"}`,
    "剪辑模板：animal_compilation_v1",
    "",
    "素材来源与授权记录：",
    ...sources,
  ].join("\n");
}

export function buildAnimalEmailMessages(
  project: AnimalEditProject,
  config: EmailDeliveryConfig,
  options: AnimalEmailBuildOptions = {},
) {
  const root = options.root ?? path.join(process.cwd(), "public");
  const fileSize = options.fileSize ?? ((pathname: string) => statSync(pathname).size);
  const manifest = {
    filename: "素材来源.json",
    path: resolvePublicPath(root, project.sourceManifestPath, "来源清单"),
  };
  const landscapeAttachments: CandidateEmailAttachment[] = [
    {
      filename: "可爱动物合集-横版.mp4",
      path: resolvePublicPath(root, project.landscapeVideoPath, "横版成片"),
    },
    {
      filename: "可爱动物合集-横版首帧.jpg",
      path: resolvePublicPath(root, project.landscapeCoverPath, "横版首帧"),
    },
    manifest,
  ];
  const portraitAttachments: CandidateEmailAttachment[] = [
    {
      filename: "可爱动物合集-竖版.mp4",
      path: resolvePublicPath(root, project.portraitVideoPath, "竖版成片"),
    },
    {
      filename: "可爱动物合集-竖版首帧.jpg",
      path: resolvePublicPath(root, project.portraitCoverPath, "竖版首帧"),
    },
    manifest,
  ];
  validateAttachmentSize("横版", landscapeAttachments, config, fileSize);
  validateAttachmentSize("竖版", portraitAttachments, config, fileSize);
  return [
    {
      from: config.from,
      to: config.recipient,
      subject: `【可爱动物成片·横版】${project.title}`,
      text: messageText(project, "landscape"),
      attachments: landscapeAttachments,
    },
    {
      from: config.from,
      to: config.recipient,
      subject: `【可爱动物成片·竖版】${project.title}`,
      text: messageText(project, "portrait"),
      attachments: portraitAttachments,
    },
  ] satisfies CandidateEmailMessage[];
}

export async function sendAnimalProjectEmail(
  project: AnimalEditProject,
  config: EmailDeliveryConfig,
  orientation: AnimalEmailOrientation,
  transport?: AnimalMailTransport,
) {
  const readiness = emailDeliveryReadiness(config);
  if (!readiness.ready) throw new Error(readiness.reason);
  const activeTransport = transport ?? nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: { user: config.from, pass: config.authCode },
  });
  const messages = buildAnimalEmailMessages(project, config);
  const result = await activeTransport.sendMail(
    messages[orientation === "landscape" ? 0 : 1]!,
  );
  return result.messageId ?? "";
}
