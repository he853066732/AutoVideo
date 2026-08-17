export class LoginRequiredError extends Error {
  constructor(message = "发布账号未登录，请先运行登录命令") {
    super(message);
    this.name = "LoginRequiredError";
  }
}

export class ActionRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActionRequiredError";
  }
}

export class PublishUncertainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PublishUncertainError";
  }
}
