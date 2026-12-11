# 运动提示点

这是一个带运动提示点的眼镜阅读器。文字两侧各有四个点，会随加速度移动。阅读时可以调强弱，回到应用首页还可以关闭提示点。

![阅读器翻页及点阵响应](media/demo.gif)

[演示原图](media/preview.png) · [下载运动提示点 RPK](../../dist/motion-cues.rpk) · [项目总目录](../../PROJECTS.md)

## 已验证的流程

电脑测试打开阅读器，翻到第二页，再调到强档。输入一组模拟加速度后，八个点的位置都发生了变化。[场景测试](../../tests/project-scenes.test.mjs)

提示点只显示在这个应用里。还需要戴上眼镜实际乘车，检查点的移动方向和阅读舒适度。

## 安装与构建

把 RPK 传到手机，在雷鸟 AI App 的 DevTool 中选择「导入 RPK」。要从源码构建，需有权限从 npm 下载项目指定版本的 SDK。在本目录依次运行 `npm ci`、`npm run check` 和 `npm run build`。
