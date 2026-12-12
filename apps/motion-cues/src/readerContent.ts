/**
 * readerContent.ts — 内置阅读文本与分页。
 * 文本放 strings 资源里（中英各一份），这里只做「按宽度折行 + 分页」的纯函数处理。
 */
import type { Canvas, TextStyle } from 'rapp'

export interface Page {
  lines: string[]
}

/** 每页行数（按 180px 高镜上显示区估算，真机上再调） */
export const LINES_PER_PAGE = 5

/** 用 canvas.measureText 按显示宽度把文章折成 lines */
export function wrapArticle(
  canvas: Canvas,
  article: string,
  maxWidth: number,
  style?: TextStyle,
): string[] {
  const lines: string[] = []
  for (const rawPara of article.split('\n')) {
    const para = rawPara.trim()
    if (!para) continue
    const chars = Array.from(para)
    let start = 0
    while (start < chars.length) {
      let end = start + 1
      while (end < chars.length && canvas.measureText(chars.slice(start, end + 1).join(''), style).width <= maxWidth) end++
      if (end < chars.length) {
        // 留出标点的位置，尽量在英文单词之间换行。
        let cut = end
        while (cut > start && (/[，。、！？；：”）》,.!?]/.test(chars[cut]) ||
          /[“（《]/.test(chars[cut-1]) || /[a-zA-Z]/.test(chars[cut-1]) && /[a-zA-Z]/.test(chars[cut]))) cut--
        if (cut > start) end = cut
      }
      const line = chars.slice(start, end).join('').trim()
      if (line) lines.push(line)
      start = end
      while (start < chars.length && chars[start] === ' ') start++
    }
  }
  return lines
}

export function paginate(lines: string[], perPage = LINES_PER_PAGE): Page[] {
  const pages: Page[] = []
  const size = Math.max(1, Math.floor(perPage))
  for (let i = 0; i < lines.length;) {
    const remaining = lines.length - i
    const count = Math.ceil(remaining / Math.ceil(remaining / size))
    pages.push({ lines: lines.slice(i, i + count) })
    i += count
  }
  return pages.length ? pages : [{ lines: ['（本页无内容）'] }]
}
