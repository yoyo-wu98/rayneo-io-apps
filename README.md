# 雷鸟 iO 应用与工具

这里有六个在眼镜上运行的应用和两个配套工具。按项目名跳到本页演示，完整的版本和测试结果见[项目进度表](PROJECTS.md)。

| 眼镜应用 | 配套工具 |
| --- | --- |
| [眼保健操](#眼保健操) · [步骤卡](#步骤卡演示) · [运动提示点](#运动提示点) | [Android 交易候选收件箱](#android-交易候选收件箱) |
| [热量账本](#热量账本) · [在哪儿](#在哪儿) · [点头记账](#点头记账) | [全天智记文本校订](#全天智记文本校订) |

## 眼保健操

在雷鸟 iO 镜片上，跟着一只猫、一只小灵缇或一架纸飞机移动目光。一轮两分钟，依次环绕、画八字、左右扫视和漫游，每段 30 秒。左上圆环显示整轮进度，底部的低亮度控制栏可以暂停、换段或换搭档。

**当前版本 0.6.2+32。** 纸飞机在真机复测中转弯时持续可见、移动流畅。[下载眼保健操 RPK](https://github.com/yoyo-wu98/rayneo-io-apps/releases/download/handoff-20261212/eye-gym.rpk)

### 角色演示

![狸花猫左右跟随并转身](docs/media/cat.gif)

[狸花猫原图](docs/media/cat.png)

![小灵缇沿弧线转身](docs/media/hound.gif)

[小灵缇原图](docs/media/hound.png)

![纸飞机环绕转弯](docs/media/plane.gif)

[纸飞机原图](docs/media/plane.png)

### 在眼镜上试用

把眼保健操 RPK 传到手机，在雷鸟 AI App 的 DevTool 中选择「导入 RPK」，连接眼镜后启动。进入「换搭档」还能选雨燕、芽芽精灵或树叶。

[眼操工程与构建方式](apps/eye-gym/) · [版本对比](docs/眼操版本对比.md) · [已知问题与日志](docs/diagnostics/) · [眼操后续工作](ROADMAP.md)

## 步骤卡演示

做实验或备餐时，镜片一直显示当前步骤和操作要求。轻点头前进，摇头回看。可以一次导入多本手册，在书架说「打开酸奶燕麦杯」切到那一本，接着上次的步骤做。

![步骤卡前进和回看，导入两本操作手册，再按书名切换](apps/step-cards/media/demo.gif)

[步骤卡项目页](apps/step-cards/) · [复制手册示例并导入](apps/step-cards/README.md#一次导入多本手册) · [下载步骤卡 RPK](https://github.com/yoyo-wu98/rayneo-io-apps/releases/download/step-cards-v0.2.1-build5/step-cards.rpk)

## 运动提示点

在内置阅读器翻页时，文字两侧的八个点会随加速度移动。动图演示翻到第二页、调高强度，以及点阵对模拟运动的响应。[运动提示点项目页](apps/motion-cues/)

![阅读器翻到第二页并调高提示点强度](apps/motion-cues/media/demo.gif)

## 热量账本

聚餐时，用菜名和人数估算自己吃了多少。演示用「三个人吃了番茄炒蛋和米饭」估出人均 115 千卡，确认后记入当天，也可以撤销。[热量账本项目页](apps/cal-ledger/)

![三人分餐的人均估值、确认入账和撤销](apps/cal-ledger/media/demo.gif)

## 在哪儿

放下物品时记一句「钥匙放在书架上」，下次查钥匙就能读到上次记录的位置。动图用两句示例文本走完记录和查询。[在哪儿项目页](apps/whereis/)

![记录钥匙放在书架上，再按物品名查询](apps/whereis/media/demo.gif)

## 点头记账

把交易通知或短信整理成候选，点头后才入账。动图里，同一笔 18 元食堂消费先后出现在通知和短信中，确认合并后，月账单只算一次。[点头记账项目页](apps/spend-ledger/)

![确认食堂消费、合并重复短信并查看 18 元月支出](apps/spend-ledger/media/demo.gif)

## Android 交易候选收件箱

在 Android 手机上勾选要收集的通知来源，授权后可从收件箱复制交易候选，交给眼镜上的「点头记账」确认。截图来自 Android 模拟器，展示勾选短信通知来源后首次使用的空收件箱。[Android 收件箱项目页](android-inbox/)

<img src="android-inbox/media/inbox.png" alt="Android 收件箱的通知来源设置和空候选列表" width="320">

## 全天智记文本校订

把导出的智记文本放进离线网页，左侧保留原文，右侧修改后下载。截图里，原文的「周五」和修订稿的「周四」可以直接对照。[全天智记文本校订项目页](lifelog/)

![离线校订页并排显示会议记录原文与修订稿](lifelog/media/editor.png)
