import { statSync } from "node:fs";
import path from "node:path";

import nodemailer from "nodemailer";

import { buildPublishPayload } from "../browser-publish/payload";
import { cleanSourceTitle } from "../content-packaging";
import type { Candidate } from "../types";
import type { EmailDeliveryConfig } from "./config";
import { emailDeliveryReadiness } from "./config";

export interface CandidateEmailAttachment {
  filename: string;
  path: string;
}

export interface CandidateEmailMessage {
  from: string;
  to: string;
  subject: string;
  text: string;
  attachments: CandidateEmailAttachment[];
}

interface MessageBuildOptions {
  root?: string;
  fileSize?: (pathname: string) => number;
}

interface MailTransport {
  sendMail(message: CandidateEmailMessage): Promise<{ messageId?: string }>;
}

export type EmailOrientation = "landscape" | "portrait";

function resolvePublicPath(root: string, publicPath: string | undefined, label: string) {
  if (!publicPath) throw new Error(`${label}不存在，请先重新生成横竖双版视频`);
  return path.join(root, publicPath.replace(/^[/\\]+/, ""));
}

function megabytes(bytes: number) {
  return Math.round(bytes / 1024 / 1024);
}

function validateMessageSize(
  label: string,
  attachments: CandidateEmailAttachment[],
  maximumBytes: number,
  fileSize: (pathname: string) => number,
) {
  const total = attachments.reduce((sum, attachment) => sum + fileSize(attachment.path), 0);
  if (total > maximumBytes) {
    throw new Error(`${label}邮件附件超过 ${megabytes(maximumBytes)}MB，请调低成片时长后重试`);
  }
}

function metadataText(candidate: Candidate) {
  return [
    `PTT 热门成片：${cleanSourceTitle(candidate.title) || candidate.title}`,
    `看板：${candidate.board ?? "PTT"}`,
    `论坛预筛热度：${candidate.metrics.forumHeat ?? candidate.metrics.pushes ?? 0}`,
    `评论热度：${candidate.metrics.hotScore ?? candidate.score}`,
    `评论总数：${candidate.metrics.replies ?? candidate.replies.length}`,
    `评论人数：${candidate.metrics.uniqueCommenters ?? 0}`,
    `评论速度：${candidate.metrics.commentsPerHour ?? 0} 条/小时`,
    `评论均长：${candidate.metrics.averageCommentLength ?? 0} 字`,
    `评论重复率：${Math.round((candidate.metrics.commentRepetitionRate ?? 0) * 100)}%`,
    `大陆相关性（同分排序）：${candidate.metrics.mainlandRelevance ?? 0}`,
    `来源：${candidate.sourceUrl}`,
  ].join("\n");
}

function landscapeMessageText(candidate: Candidate, bundleDir: string) {
  const bilibili = buildPublishPayload(candidate, bundleDir, "bilibili");
  return [
    `B站标题：${bilibili.title}`,
    "B站简介：",
    bilibili.description,
    "",
    metadataText(candidate),
  ].join("\n");
}

function portraitMessageText(candidate: Candidate, bundleDir: string) {
  const douyin = buildPublishPayload(candidate, bundleDir, "douyin");
  const wechatChannels = buildPublishPayload(candidate, bundleDir, "wechat_channels");
  return [
    `抖音标题：${douyin.title}`,
    "抖音简介：",
    douyin.description,
    "",
    `视频号标题：${wechatChannels.title}`,
    "视频号简介：",
    wechatChannels.description,
    "",
    metadataText(candidate),
  ].join("\n");
}

export function buildCandidateEmailMessages(
  candidate: Candidate,
  config: EmailDeliveryConfig,
  options: MessageBuildOptions = {},
) {
  const root = options.root ?? path.join(process.cwd(), "public");
  const fileSize = options.fileSize ?? ((pathname: string) => statSync(pathname).size);
  const title = cleanSourceTitle(candidate.title) || candidate.title;
  const landscapeAttachments = [
    {
      filename: "B站横版.mp4",
      path: resolvePublicPath(root, candidate.videoPath, "横版视频"),
    },
    {
      filename: "B站横版首屏.png",
      path: resolvePublicPath(root, candidate.screenshotPath, "横版首屏"),
    },
  ];
  const portraitAttachments = [
    {
      filename: "抖音视频号竖版.mp4",
      path: resolvePublicPath(root, candidate.verticalVideoPath, "竖版视频"),
    },
    {
      filename: "抖音视频号竖版首屏.png",
      path: resolvePublicPath(root, candidate.verticalScreenshotPath, "竖版首屏"),
    },
  ];
  validateMessageSize("横版", landscapeAttachments, config.maxAttachmentBytes, fileSize);
  validateMessageSize("竖版", portraitAttachments, config.maxAttachmentBytes, fileSize);
  const bundleDir = path.dirname(landscapeAttachments[0]!.path);
  return [
    {
      from: config.from,
      to: config.recipient,
      subject: `【PTT成片·横版】${title}`,
      text: landscapeMessageText(candidate, bundleDir),
      attachments: landscapeAttachments,
    },
    {
      from: config.from,
      to: config.recipient,
      subject: `【PTT成片·竖版】${title}`,
      text: portraitMessageText(candidate, bundleDir),
      attachments: portraitAttachments,
    },
  ] satisfies CandidateEmailMessage[];
}

export async function sendCandidateEmail(
  candidate: Candidate,
  config: EmailDeliveryConfig,
  orientation: EmailOrientation,
  transport?: MailTransport,
) {
  const readiness = emailDeliveryReadiness(config);
  if (!readiness.ready) throw new Error(readiness.reason);
  const activeTransport = transport ?? nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: { user: config.from, pass: config.authCode },
  });
  const messages = buildCandidateEmailMessages(candidate, config);
  const message = messages[orientation === "landscape" ? 0 : 1]!;
  const result = await activeTransport.sendMail(message);
  return result.messageId ?? "";
}

export async function sendCandidateEmails(
  candidate: Candidate,
  config: EmailDeliveryConfig,
  transport?: MailTransport,
) {
  const readiness = emailDeliveryReadiness(config);
  if (!readiness.ready) throw new Error(readiness.reason);
  const activeTransport = transport ?? nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: { user: config.from, pass: config.authCode },
  });
  return [
    await sendCandidateEmail(candidate, config, "landscape", activeTransport),
    await sendCandidateEmail(candidate, config, "portrait", activeTransport),
  ];
}
