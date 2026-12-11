# 运动提示点

内置阅读器在文字两侧绘制运动提示点。主页可切换关、弱、强，阅读器提供弱、强两档。

![阅读器翻页及点阵响应](media/demo.gif)

[演示原图](media/preview.png) · [下载 运动提示点 RPK](../../dist/motion-cues.rpk) · [项目总目录](../../PROJECTS.md)

## 已验证的流程

从应用入口进入阅读器，从第 1 页翻至第 2 页，切换强档。测试注入加速度后，八个点的位置发生变化。动图使用应用场景及合成输入。[可复跑的场景验证](../../tests/project-scenes.test.mjs)

当前作用范围是应用自己的阅读器。乘车效果、真实传感器的方向和佩戴舒适度待测。

## 安装与构建

将 RPK 传到手机，在雷鸟 AI App 的 DevTool 中选择「导入 RPK」。开发者可在本目录运行 `npm ci`、`npm run check` 和 `npm run build`，需要项目锁定 SDK 的 npm 访问权限。
