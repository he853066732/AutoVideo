import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, mkdtemp, writeFile, readFile, rm, access } from "node:fs/promises";
import path from "node:path";
import { classifyCodexEvidenceFrames, codexChildEnvironment, runCodexInvocation, type CodexInvocation } from "../lib/animal-video/codex-vision";
import { classifyAnimalFeedByConfiguredVision } from "../lib/animal-video/local-vision";

const cat = { usable: true, majorCategory: "动物萌宠", minorCategory: "猫", tags: ["玩耍"], sceneTags: ["室内"], formatTags: ["真人实拍"], riskTags: [], confidence: 0.9, reason: "猫在室内玩耍" };

test("原生子进程会收到 stdin EOF，不会一直等待输入", { timeout: 5000 }, async () => {
  const result = await runCodexInvocation({ command: process.execPath,
    args: ["-e", "process.stdin.resume(); process.stdin.on('end', () => process.stdout.write('EOF'));"],
    cwd: process.cwd(), env: codexChildEnvironment(),
  });
  assert.equal(result.stdout, "EOF");
});

async function withFrames(action: (frames: { path: string; seconds: number }[]) => Promise<void>) {
  const root = path.join(process.cwd(), "public/generated/animal/feed-evidence");
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(path.join(root, "codex-test-"));
  try {
    await writeFile(path.join(directory, "frame.jpg"), "test-image");
    const frames = [0, 1, 2].map((seconds) => ({ path: `/generated/animal/feed-evidence/${path.basename(directory)}/frame.jpg`, seconds }));
    await action(frames);
  } finally { await rm(directory, { recursive: true, force: true }); }
}

test("Codex 使用 ChatGPT 登录、隔离目录和三帧图片输出统一分类", async () => {
  await withFrames(async (frames) => {
    const calls: CodexInvocation[] = [];
    const result = await classifyCodexEvidenceFrames({ title: 'cat $(do-not-execute)', frames }, {
      model: "gpt-5.6-luna", command: "codex.exe",
      run: async (input) => {
        calls.push(input);
        if (input.args[0] === "login") return { stdout: "", stderr: "Logged in using ChatGPT" };
        assert.equal(input.args[input.args.indexOf("--sandbox") + 1], "read-only");
        assert.ok(input.args.includes('forced_login_method="chatgpt"'));
        assert.ok(input.args.includes("features.shell_tool=false"));
        assert.ok(input.args.includes("--ignore-user-config"));
        const images = input.args.flatMap((arg, index) => arg === "--image" ? [input.args[index + 1]] : []);
        assert.equal(images.length, 3);
        for (const image of images) assert.equal(await readFile(image, "utf8"), "test-image");
        const schema = JSON.parse(await readFile(input.args[input.args.indexOf("--output-schema") + 1], "utf8"));
        assert.equal(schema.additionalProperties, false);
        assert.ok(schema.properties.majorCategory.enum.includes("动物萌宠"));
        assert.ok(schema.required.includes("sceneTags"));
        assert.ok(schema.required.includes("formatTags"));
        assert.ok(schema.properties.riskTags.items.enum.includes("未知风险"));
        assert.match(input.args.at(-1)!, /必须使用简体中文/);
        assert.doesNotMatch(input.args.at(-1)!, /lowercase English/);
        await writeFile(input.args[input.args.indexOf("--output-last-message") + 1], JSON.stringify(cat));
        return { stdout: "", stderr: "" };
      },
    });
    assert.deepEqual(result.labels, ["大类:动物萌宠", "小类:猫", "玩耍", "场景:室内", "形式:真人实拍"]);
    assert.equal(calls.length, 2);
    await assert.rejects(access(calls[0].cwd));
  });
});

test("Codex 子进程不继承 API 密钥和应用秘密", () => {
  assert.deepEqual(codexChildEnvironment({ PATH: "bin", USERPROFILE: "user", CODEX_HOME: "auth-home", HTTPS_PROXY: "proxy", OPENAI_API_KEY: "secret", CODEX_API_KEY: "secret", DASHSCOPE_API_KEY: "secret", GEMINI_API_KEY: "secret", OTHER_SECRET: "secret" }), {
    NODE_ENV: "production", PATH: "bin", USERPROFILE: "user", CODEX_HOME: "auth-home", HTTPS_PROXY: "proxy",
  });
});

test("Codex API 登录被拒绝且清理临时文件", async () => {
  await withFrames(async (frames) => {
    let calls = 0;
    let directory = "";
    await assert.rejects(classifyCodexEvidenceFrames({ title: "cat", frames }, { run: async (input) => {
      calls++; directory = input.cwd;
      return { stdout: "Logged in using an API key", stderr: "" };
    } }), /仅允许 ChatGPT 登录/);
    assert.equal(calls, 1);
    await assert.rejects(access(directory));
  });
});

test("Codex 无效输出不当作安全素材，明确不可用结果保守过滤", async () => {
  await withFrames(async (frames) => {
    for (const content of ["not JSON", JSON.stringify({ ...cat, usable: false })]) {
      const promise = classifyCodexEvidenceFrames({ title: "cat", frames }, { run: async (input) => {
        if (input.args[0] === "login") return { stdout: "Logged in using ChatGPT", stderr: "" };
        await writeFile(input.args[input.args.indexOf("--output-last-message") + 1], content);
        return { stdout: "", stderr: "" };
      } });
      if (content === "not JSON") await assert.rejects(promise, /未返回有效分类 JSON/);
      else assert.deepEqual((await promise).riskTags, ["unknown"]);
    }
  });
});

test("Codex 拒绝无效模型、帧数和越界路径", async () => {
  await assert.rejects(classifyCodexEvidenceFrames({ title: "", frames: [] }), /一到三帧/);
  const frames = [{ path: "/generated/animal/feed-evidence/../../secret.jpg", seconds: 0 }];
  await assert.rejects(classifyCodexEvidenceFrames({ title: "", frames }, { model: "unsupported" }), /不支持/);
  await assert.rejects(classifyCodexEvidenceFrames({ title: "", frames }), /路径无效/);
  await assert.rejects(classifyCodexEvidenceFrames({ title: "", frames }, { command: "codex.cmd" }), /原生可执行文件/);
});

test("codex 配置路由到 Codex，不自动回退到云 API", async () => {
  const result = { items: [] };
  assert.equal(await classifyAnimalFeedByConfiguredVision(result, {
    provider: "codex", codexFilter: async (input) => input,
    dashscopeFilter: async () => { throw new Error("不应调用百炼"); },
  }), result);
});
