# 全天智记文本校订

在浏览器中粘贴明文，或导入 UTF-8 TXT、Markdown 文件。左边保留原文，右边校对，下载时生成一份独立的修订稿。雷鸟 App 内的原始记录不会随之修改。

眼镜里的智记原始记录要先解码、解密，才能变成可读文字。目前只用明文样例测过编辑器。后续要用真实记录核对文字和分段是否正确，再检查能否生成完整的修订稿。

![在浏览器中对照原文与修订稿](media/editor.png)

[截图原图](media/editor.png) · [下载网页文件](https://raw.githubusercontent.com/yoyo-wu98/rayneo-io-apps/main/lifelog/editor.html) · [项目总目录](../PROJECTS.md)

## 开发验证

截图里的「会议记录.md」是一份明文样例。在 Chrome 里把「周五」改成「周四」后，下载的修订稿里是「周四」，左侧原文仍是「周五」。

将 [editor.html](editor.html) 保存到本地，双击即可使用。页面离线运行，无需账号。关闭页面前请下载需要的修订稿。
