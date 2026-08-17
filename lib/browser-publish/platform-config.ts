import type { PublicationPlatform } from "../types";

export interface PlatformPublishConfig {
  publishUrl: string;
  loginSignals: string[];
  preUploadDismissButtons: string[];
  uploadTriggers: string[];
  uploadInputs: string[];
  coverInputs: string[];
  coverTriggers: string[];
  coverConfirmButtons: string[];
  titleInputs: string[];
  descriptionInputs: string[];
  tagInputs: string[];
  declarationLabels: string[];
  draftButtons: string[];
  draftSuccessSignals: string[];
  draftSuccessUrlPatterns: string[];
  submitButtons: string[];
  successSignals: string[];
  successUrlPatterns: string[];
  riskControlSignals: string[];
  riskControlDismissButtons: string[];
}

export const platformPublishConfig: Record<PublicationPlatform, PlatformPublishConfig> = {
  bilibili: {
    publishUrl: "https://member.bilibili.com/platform/upload/video/frame",
    loginSignals: ["text=扫码登录", ".header-login-entry", ".login-btn"],
    preUploadDismissButtons: [
      "[role='dialog'] button:has-text('知道了')",
      ".bcc-dialog button:has-text('知道了')",
      "button:has-text('知道了')",
    ],
    uploadTriggers: [
      "button:has-text('上传视频')",
      "[role='button']:has-text('上传视频')",
      ".bcc-upload-wrapper",
      "[class*='upload'] [role='button']",
    ],
    uploadInputs: [
      "input[type='file'][accept*='video']",
      ".bcc-upload input[type='file']",
      "input[type='file']",
    ],
    coverInputs: [
      "input[type='file'][accept*='image']",
      ".cover-upload input[type='file']",
      ".cover-uploader input[type='file']",
      "[class*='cover'] input[type='file']",
    ],
    coverTriggers: [
      "button:has-text('添加封面')",
      "[role='button']:has-text('添加封面')",
      "text=添加封面",
      "button:has-text('上传封面')",
      "button:has-text('修改封面')",
      "[class*='cover'] button",
      "[class*='cover'] [role='button']",
    ],
    coverConfirmButtons: [
      "[role='dialog'] button:has-text('保存')",
      "button:has-text('保存')",
      "[role='dialog'] button:has-text('完成')",
      "[role='dialog'] button:has-text('确定')",
      "[class*='cover'] button:has-text('完成')",
    ],
    titleInputs: [
      "input[placeholder*='标题']",
      ".video-title input",
      "input[maxlength='80']",
    ],
    descriptionInputs: [
      ".ql-editor[contenteditable='true']",
      "[contenteditable='true'][data-placeholder*='简介']",
      "textarea[placeholder*='简介']",
    ],
    tagInputs: ["input[placeholder*='标签']", ".tag-input input"],
    declarationLabels: ["自制"],
    draftButtons: [
      ".submit-draft",
      "text=存草稿",
      "button:has-text('存草稿')",
      "button:has-text('保存草稿')",
    ],
    draftSuccessSignals: ["text=草稿保存成功", "text=保存草稿成功", "text=已保存至草稿"],
    draftSuccessUrlPatterns: ["/platform/upload-manager"],
    submitButtons: [
      "button:has-text('立即投稿')",
      "button:has-text('提交稿件')",
      ".submit-btn",
    ],
    successSignals: ["text=投稿成功", "text=稿件投递成功", "text=发布成功"],
    successUrlPatterns: ["/platform/upload-manager", "/platform/manage"],
    riskControlSignals: [
      "text=请完成验证",
      "text=安全验证",
      "text=验证码",
      "text=请移动棋子",
      "[class*='geetest_captcha']",
      ".geetest_captcha",
    ],
    riskControlDismissButtons: [
      "text=关闭验证",
      "[aria-label='关闭验证']",
      "[class*='geetest_close']",
    ],
  },
  douyin: {
    publishUrl: "https://creator.douyin.com/creator-micro/content/upload",
    loginSignals: ["text=扫码登录", "text=手机号登录", "[class*='login-container']"],
    preUploadDismissButtons: [],
    uploadTriggers: [
      "button:has-text('上传视频')",
      "[role='button']:has-text('上传视频')",
      "text=上传视频",
      "[class*='upload'] [role='button']",
    ],
    uploadInputs: [
      "input[type='file'][accept*='video']",
      ".upload input[type='file']",
      "input[type='file']",
    ],
    coverInputs: [
      "input[type='file'][accept*='image']",
      "[class*='cover-upload'] input[type='file']",
      "[class*='cover'] input[type='file']",
    ],
    coverTriggers: [
      "button:has-text('上传封面')",
      "button:has-text('选择封面')",
      "text=选择封面",
      "button:has-text('修改封面')",
      "[class*='cover'] [role='button']",
    ],
    coverConfirmButtons: [
      "[role='dialog'] button:has-text('保存')",
      "button:has-text('保存')",
      "[role='dialog'] button:has-text('完成')",
      "[role='dialog'] button:has-text('确定')",
      "[class*='cover'] button:has-text('完成')",
    ],
    titleInputs: ["input[placeholder*='作品标题']", "input[placeholder*='填写标题']"],
    descriptionInputs: [
      "[contenteditable='true'][data-placeholder*='作品简介']",
      "textarea[placeholder*='作品简介']",
      "[contenteditable='true'][data-placeholder*='作品描述']",
      ".public-DraftEditor-content[contenteditable='true']",
      "textarea[placeholder*='作品描述']",
      "textarea[placeholder*='描述']",
    ],
    tagInputs: [],
    declarationLabels: [],
    draftButtons: [
      "button:has-text('暂存离开')",
      "button:has-text('保存草稿')",
      "button:has-text('存草稿')",
    ],
    draftSuccessSignals: [
      "text=你还有上次未发布的视频",
      "text=已保存至草稿",
      "text=草稿保存成功",
      "text=保存成功",
    ],
    draftSuccessUrlPatterns: [],
    submitButtons: ["button:text-is('发布')", "button:text-is('立即发布')"],
    successSignals: ["text=发布成功", "text=作品发布成功", "text=发布完成"],
    successUrlPatterns: ["/creator-micro/content/manage", "/content/manage"],
    riskControlSignals: [
      "text=请完成验证",
      "text=安全验证",
      "text=接收短信验证码",
      "text=请输入验证码",
      "text=获取验证码",
      "text=使用原设备扫码",
      "text=验证码",
      "text=账号存在风险",
    ],
    riskControlDismissButtons: ["button:text-is('取消')"],
  },
  wechat_channels: {
    publishUrl: "https://channels.weixin.qq.com/platform/post/create",
    loginSignals: ["text=微信扫码登录", "text=扫码登录", ".login__type__container"],
    preUploadDismissButtons: [],
    uploadTriggers: [
      "button:has-text('上传视频')",
      "[role='button']:has-text('上传视频')",
      "text=上传视频",
      "[class*='upload'] [role='button']",
    ],
    uploadInputs: [
      "input[type='file'][accept*='video']",
      ".upload input[type='file']",
      "input[type='file']",
    ],
    coverInputs: [
      "input[type='file'][accept*='image']",
      "[class*='cover-upload'] input[type='file']",
      "[class*='cover'] input[type='file']",
    ],
    coverTriggers: [
      "button:has-text('上传封面')",
      "button:has-text('设置封面')",
      "button:has-text('修改封面')",
      "[class*='cover'] [role='button']",
    ],
    coverConfirmButtons: [
      "[role='dialog'] button:has-text('完成')",
      "[role='dialog'] button:has-text('确定')",
      "[class*='cover'] button:has-text('完成')",
    ],
    titleInputs: [
      "input[placeholder*='概括视频主要内容']",
      "input[placeholder*='短标题']",
      "input[maxlength='16']",
    ],
    descriptionInputs: [
      "[contenteditable='true'][data-placeholder*='描述']",
      "[contenteditable][data-placeholder*='描述']",
      "textarea[placeholder*='描述']",
      ".input-editor[contenteditable='true']",
      ".input-editor[contenteditable]",
    ],
    tagInputs: [],
    declarationLabels: [],
    draftButtons: ["button:has-text('保存草稿')", "button:has-text('存为草稿')"],
    draftSuccessSignals: ["text=已保存至草稿", "text=草稿保存成功", "text=保存成功"],
    draftSuccessUrlPatterns: ["/platform/post/list", "/platform/post/manage"],
    submitButtons: ["button:has-text('发表')", "button:has-text('发布')"],
    successSignals: ["text=发表成功", "text=发布成功", "text=已发表"],
    successUrlPatterns: ["/platform/post/list", "/platform/post/manage"],
    riskControlSignals: [
      "text=请完成验证",
      "text=安全验证",
      "text=验证码",
      "text=扫码确认",
      "text=实名信息核验",
      "text=扫一扫直接扫码验证",
    ],
    riskControlDismissButtons: [],
  },
};
