# Android 交易候选收件箱

想晚点再记账时，这个 Android 工具可以先把支付通知里的交易整理到一处，省去事后逐条翻通知。选好通知来源并授权后，手机最多保留最近 80 条。要入账时，复制交易到眼镜上的「点头记账」，逐笔核对。

目前没有 Android 测试手机。截图来自模拟器，列表里还没有交易。收到真实通知、识别金额和转到眼镜确认这几个步骤，还需要在手机上连起来测试。

<img src="media/inbox.png" alt="Android 模拟器中的交易候选收件箱" width="320">

[截图原图](media/inbox.png) · [下载 APK](../dist/nod-inbox.apk) · [眼镜端点头记账](../apps/spend-ledger/) · [项目总目录](../PROJECTS.md)

## 开发验证

开发版 0.1.2 支持全角数字和千分位金额。格式错误、含多个金额或尚未到账的消息会跳过。20 条通知样例已通过，包括消费、收入、退款、验证码和余额通知。此前在 Android 36 模拟器上安装 0.1.1，勾选「默认短信应用的通知预览」，重开后选项仍然保留。[通知样例和测试](../tests/ReceiptCheck.java)

APK 适用于 Android 8.1 及以上，已通过 v2、v3 签名校验。开发使用 JDK 21、Android SDK platform 36 和 build-tools 36.0.0。设置 `ANDROID_HOME` 后运行 `./build.sh`。
