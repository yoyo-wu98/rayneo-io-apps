# Android 交易候选收件箱

这是眼镜应用「点头记账」的 Android 配套工具。勾选通知来源并授予通知访问权限后，应用会尝试提取交易信息。手机最多保留最近 80 条。要记账时，复制记录，在眼镜上打开「点头记账」，选「贴通知」并逐笔点头确认。

目前没有 Android 测试手机。截图来自模拟器，列表里还没有交易。收到真实通知、识别金额和转到眼镜确认这几个步骤，还需要在手机上连起来测试。

<img src="media/inbox.png" alt="Android 模拟器中的交易候选收件箱" width="320">

[截图原图](media/inbox.png) · [下载 APK](../dist/nod-inbox.apk) · [眼镜端点头记账](../apps/spend-ledger/) · [项目总目录](../PROJECTS.md)

## 开发验证

已在 Android 36 模拟器安装 APK，勾选「默认短信应用的通知预览」，重开后选项仍然保留。另用七条样例测试了解析规则，包括消费、收入、退款，以及应跳过的验证码、未付款消息和余额通知。[通知样例和测试](../tests/ReceiptCheck.java)

APK 适用于 Android 8.1 及以上，已通过 v2、v3 签名校验。开发使用 JDK 21、Android SDK platform 36 和 build-tools 36.0.0。设置 `ANDROID_HOME` 后运行 `./build.sh`。
