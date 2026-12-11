# 雷鸟 iO 应用开发包

六个眼镜应用、一个 Android 交易候选收件箱，以及一个可以离线打开的全天智记文本校订页。眼镜工程使用 TypeScript，依赖锁定为 `@rayneo/rapp-pack@1.0.0`。

## 本次交付

当前眼保健操为 **0.6.2+32**。角色移动流畅，纸飞机转弯时也持续可见。左上圆环记录进度，底部保留低亮度控制栏。[安装包与诊断材料](https://github.com/yoyo-wu98/rayneo-io-apps/releases/tag/handoff-20261212) · [故障报告与脱敏日志](docs/diagnostics/README.md) · [版本对比](docs/眼操版本对比.md) · [后续工作](ROADMAP.md)

## 角色演示

猫与小灵缇展示左右跟随，纸飞机展示环绕。每段 GIF 长 12 秒，另附 54 × 54 像素的角色原图。

![猫沿弧线转身后继续行走](docs/media/cat.gif)

[狸花猫原图](docs/media/cat.png)

![小灵缇左右跟随](docs/media/hound.gif)

[小灵缇原图](docs/media/hound.png)

![纸飞机环绕转弯](docs/media/plane.gif)

[纸飞机原图](docs/media/plane.png)

## 试用

将 `dist/` 下需要的 `.rpk` 传到手机，在配套雷鸟 AI App 的开发者模式中打开 DevTool，选择「导入 RPK」，连接眼镜后启动。包使用开发签名。可从雷鸟开放平台取得配套文档和模拟器。[雷鸟开放平台](https://open.rayneo.cn/portal/)

| 应用 | 安装包 | 第一件可以试的事 |
| --- | --- | --- |
| 运动提示点 | [motion-cues.rpk](dist/motion-cues.rpk) | 主页左侧进入内置阅读器，翻一页，再把边缘点阵由弱调强。 |
| 眼保健操 | [eye-gym.rpk](dist/eye-gym.rpk) | 全屏剪影与左上圆环，四段各 30 秒。0.6.2+32 使用常驻低亮度控制栏，可直接暂停、换段或换搭档。 |
| 步骤卡 | [step-cards.rpk](dist/step-cards.rpk) | 打开纸桥试验，一步一屏。点头前进、摇头回看；用手机剪贴板导入自己的流程。 |
| 热量账本 | [cal-ledger.rpk](dist/cal-ledger.rpk) | 报「三个人吃了番茄炒蛋和米饭」，核对人数与人均估值后确认。 |
| 在哪儿 | [whereis.rpk](dist/whereis.rpk) | 说「我买了个洗碗机」，点头，再说「我的洗碗机放在阳台了」，随后问「我的洗碗机在哪」。 |
| 点头记账 | [spend-ledger.rpk](dist/spend-ledger.rpk) | 选「报一笔」说「我在食堂花了十八元」，看卡片后点头；切换「日 / 月」看统计。 |

## 交易来源与确认

- **语音**由前台 rApp 主动发起一次识别。
- **短信和通知**可单条复制交易文本，在 rApp 选择「贴短信」或「贴通知」。手动粘贴和报账采用输入时刻归日。
- **Android 通知收件箱**可选装 [nod-inbox.apk](dist/nod-inbox.apk)，适用于 Android 8.1 及以上。勾选需要的来源并授予系统通知访问，可接收默认短信应用的可见通知预览、微信支付通知或支付宝交易通知。收件箱在本机保留最多 80 条匹配摘要，用户点击「复制候选」后，在 rApp 选择「贴通知」批量导入。每条保留来源与时间，按通知发生日归档。关闭通知正文预览、静音不发通知、非支持模板或系统脱敏都会使候选缺失。历史短信可手动复制。iOS 本版提供手动复制路径。[Android 通知监听接口](https://developer.android.com/reference/android/service/notification/NotificationListenerService)
- **没有点头就不计入统计。** 手势来自眼镜加速度计。点头确认，摇头跳过，每张卡 30 秒后自动跳过。授权不足时可以看候选，无法用手势入账。交易摘要和金额以分保存在本机；Android 收件箱没有联网权限。
- **重复如何处理**。同方向同金额且订单号相同，或同来源同事件被重放，会过滤重复。缺少可靠标识、三分钟内同方向同金额且商户一致或缺失时，显示疑似重复；点头合并并保留原金额。确为第二笔，先选「另算一笔」再点头。不同订单号可分别确认。统计分列支出、收入和退款。当前解析范围为单笔人民币交易；分期、多笔合并、外币及复杂银行模板需另行适配。
- **例子**。语音报食堂 18 元并点头后，再导入同一时间的食堂消费 18 元短信。候选显示疑似重复，点头合并后日支出仍是 18 元。

## 全天智记校订

直接用浏览器打开 [文本校订页](lifelog/editor.html)。粘贴雷鸟 App 中复制的文字，点击「从原文生成修订稿」；也可选择 UTF-8 TXT 或 Markdown 文件。修改人名、金额或待办后点击「下载修订稿」。页面只在本机内存中处理文本，关闭前应下载保存。

官方 iOS 版的版本记录列出了文本复制、分享、数据导出和长按删除事件。公开 SDK 1.0.0 的 API 手册与类型声明里未找到第三方按 ID 读取并更新官方智记事件或转写正文的接口。文档中的 `microphone.24h` 是拾音模式。本工具处理用户交付的文本副本，导出格式或其他手机系统的分享入口以实际版本为准。[官方 App 版本记录](https://apps.apple.com/cn/app/id6757910500) · [雷鸟 API 参考](https://open.rayneo.cn/portal/api/index.html)

## 构建与核验

本次构建使用 Node 24.24。安装 Node 22.18+ 的 22.x 或 Node 24.11+ 后，在项目根目录运行以下命令。构建脚本首次运行会按锁文件安装依赖，逐一执行官方检查、打包、验签并复制到 dist。开发签名按本机 SDK 的默认密钥生成。

```sh
./build.sh
node --experimental-transform-types --test tests/*.test.mjs
```

Android 工程使用 JDK 21、Android SDK platform 36、build-tools 36.0.0。配置 `ANDROID_HOME` 指向 SDK 后运行以下命令。脚本使用标准 Android 调试密钥，缺少时生成本地调试密钥。

```sh
./android-inbox/build.sh
cp android-inbox/build/inbox.apk dist/nod-inbox.apk
```

六个 RPK 已逐包通过 `rapp check/build/verify`，APK 已通过 Android v2/v3 验签。Node 回归覆盖步骤卡的前台停留与进度恢复、眼操暂停续播、点阵、轨迹、分餐、开放词表、手势、人民币解析、重复判断、日/月汇总和模拟 SDK 下的卡片交互。Android 解析器另以七条模拟通知核对。校订页已在 Chromium 中完成导入、保存修订稿和原文对照验证。

眼保健操已完成部分真机验证。其他应用的完整真机验收仍待进行。建议先在静止、走路和乘车三种状态比较点头误触，再核对 ASR、GPS 拒绝授权、实际支付通知模板和手机锁屏后前台会话的表现。群聊对锁屏表现有不同反馈。当前交付以手动打开的前台 rApp 为运行条件。

## 资料与新点子

四个既有项目取自 SDK 包。开发聊天用于核对原始交互，社群聊天及 ZIP 内的 SDK 示例用于核对宿主与构建边界。原始聊天记录不随本交付分发。[可实现的新项目](IDEAS.md)
