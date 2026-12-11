# Android 交易候选收件箱

点头记账的 Android 配套应用。选择来源并授予系统通知访问后，服务尝试从可见的交易通知解析候选。手机本地最多保留 80 条，用户复制后可在眼镜的「点头记账 → 贴通知」导入，仍需逐笔确认。

**待 Android 真机实证。** 目前没有 Android 测试手机。下面是模拟器中的空收件箱，解析测试使用通知文本样例。真实通知从手机送达、解析，到复制进眼镜逐笔确认的效果，留待取得真机后验证。

<img src="media/inbox.png" alt="Android 模拟器中的交易候选收件箱" width="320">

[截图原图](media/inbox.png) · [下载 APK](../dist/nod-inbox.apk) · [眼镜端点头记账](../apps/spend-ledger/) · [项目总目录](../PROJECTS.md)

## 开发验证

在空白 Android 36 模拟器安装 APK，勾选「默认短信应用的通知预览」，离开并重开后选项仍保留。截图显示系统通知权限尚未开启、候选为零。七条独立文本样例覆盖消费、收入、退款和应排除的验证码、未付款及余额。实际短信应用、微信、支付宝投递的通知以及传到眼镜的整段链路仍待真机验证。[七条解析样例](../tests/ReceiptCheck.java)

APK 适用于 Android 8.1 及以上，已通过 v2、v3 签名校验。开发使用 JDK 21、Android SDK platform 36 和 build-tools 36.0.0。设置 `ANDROID_HOME` 后运行 `./build.sh`。
