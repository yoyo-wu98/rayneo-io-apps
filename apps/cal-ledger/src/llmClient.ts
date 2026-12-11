/**
 * llmClient.ts — OpenAI 兼容接口的热量估算客户端（fetch 实现）。
 *
 * 配置存放在 storage 'llm:config'（v0.2 提供设置页，目前手改 storage 或代码默认值）。
 * 无配置 / 调用失败时返回 null，调用方回退到 nutrition.ts 本地估算——
 * 保证真机开箱即玩（demo 模式），接上自己的 API key 后走大模型精算。
 */

import type { Estimate } from './nutrition'

export interface LLMConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export const DEFAULT_CONFIG: LLMConfig = {
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
}

const SYSTEM_PROMPT = `你是食堂热量估算器。用户用中文报餐（可能含人数，如"三个人"）。
按常见食堂份量估算每道菜克重与热量，只输出 JSON：
{"people":整数,"dishes":[{"name":string,"grams":number,"kcal":number}]}
规则：kcal 取整数；dishes 为整桌总份量，不要预先除以人数；无法判断的菜按 200g/300kcal 估；不要输出任何其他文字。`

interface LLMDish {
  name?: string
  grams?: number
  kcal?: number
}

export async function estimateWithLLM(text: string, cfg: LLMConfig): Promise<Estimate | null> {
  if (!cfg.apiKey) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const res = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: text },
        ],
      }),
      signal: controller.signal,
    })
    if (!res.ok) return null
    const data = JSON.parse(await res.text()) as {
      choices?: { message?: { content?: string } }[]
    }
    const content = data.choices?.[0]?.message?.content
    if (!content) return null
    const parsed = JSON.parse(content) as { people?: number; dishes?: LLMDish[] }
    const people = Math.max(1, Math.min(12, Math.round(parsed.people ?? 1)))
    const dishes = (parsed.dishes ?? [])
      .filter((d) => d.name && Number.isFinite(d.kcal))
      .map((d) => ({
        name: String(d.name).slice(0, 12),
        grams: Math.max(1, Math.round(d.grams ?? 200)),
        kcal: Math.max(1, Math.round(d.kcal ?? 300)),
        source: 'llm' as const,
      }))
    if (!dishes.length) return null
    const totalKcal = dishes.reduce((s, d) => s + d.kcal, 0)
    return {
      rawText: text,
      people,
      dishes,
      totalKcal,
      perPersonKcal: Math.round(totalKcal / people),
      confidence: 'high',
    }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
