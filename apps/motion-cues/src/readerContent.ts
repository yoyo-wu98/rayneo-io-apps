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
    let current = ''
    for (const ch of para) {
      const probe = current + ch
      if (current && canvas.measureText(probe, style).width > maxWidth) {
        lines.push(current)
        current = ch
      } else {
        current = probe
      }
    }
    if (current) lines.push(current)
  }
  return lines
}

export function paginate(lines: string[], perPage = LINES_PER_PAGE): Page[] {
  const pages: Page[] = []
  for (let i = 0; i < lines.length; i += perPage) {
    pages.push({ lines: lines.slice(i, i + perPage) })
  }
  return pages.length ? pages : [{ lines: ['（本页无内容）'] }]
}
