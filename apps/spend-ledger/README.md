# 点头记账

把语音识别文本、复制的短信或通知整理为人民币交易候选。点头入账，摇头或超时跳过，再按日或月汇总。

![候选确认、重复合并和月统计](media/demo.gif)

[演示原图](media/preview.png) · [下载 点头记账 RPK](../../dist/spend-ledger.rpk) · [项目总目录](../../PROJECTS.md)

## 已验证的流程

先导入食堂 18 元的通知，点头前没有写账。合成点头后今日支出 18 元。再导入食堂短信，确认合并后，本月仍只有一笔 18 元。动图使用应用场景及合成输入。[可复跑的场景验证](../../tests/project-scenes.test.mjs)

iPhone 的短信和通知需要用户复制。Android 可选装交易候选收件箱并主动复制。真实手势、跨应用剪贴板和各支付模板仍待联测。

[Android 交易候选收件箱](../../android-inbox/)

## 安装与构建

将 RPK 传到手机，在雷鸟 AI App 的 DevTool 中选择「导入 RPK」。开发者可在本目录运行 `npm ci`、`npm run check` 和 `npm run build`，需要项目锁定 SDK 的 npm 访问权限。
