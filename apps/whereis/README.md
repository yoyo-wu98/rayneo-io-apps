# 在哪儿

在前台记录提到的物品和放置地点，再按物品名查回最近一条。

![记录放置并查询钥匙在哪里](media/demo.gif)

[演示原图](media/preview.png) · [下载 在哪儿 RPK](../../dist/whereis.rpk) · [项目总目录](../../PROJECTS.md)

## 已验证的流程

从应用入口连续输入两轮识别文本，先说钥匙放在书架上，再查询钥匙。模拟定位不可用时，卡片仍读回「在书架上」并注明坐标未知。动图使用应用场景及合成输入。[可复跑的场景验证](../../tests/project-scenes.test.mjs)

查询依据已记录的描述。实际麦克风、地理坐标及长时间前台监听仍待真机验证。

## 安装与构建

将 RPK 传到手机，在雷鸟 AI App 的 DevTool 中选择「导入 RPK」。开发者可在本目录运行 `npm ci`、`npm run check` 和 `npm run build`，需要项目锁定 SDK 的 npm 访问权限。
