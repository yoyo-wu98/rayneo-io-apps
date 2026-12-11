/**
 * ledger.ts — 每日热量账本：存储读写 + 收支汇总（加减法核心）。
 *
 * 键：'ledger:<YYYY-MM-DD>'。storage 只收 JSON 值，Record 结构保持纯数据。
 * 撤销： meals / exercises 数组尾弹出（谁最后加的先撤谁）。
 */

import { storage, type StorageValue } from 'rapp'
import type { Dish } from './nutrition'

export interface MealRecord {
  ts: number
  text: string
  people: number
  dishes: Dish[]
  kcalPerPerson: number
}

export interface ExerciseRecord {
  ts: number
  label: string
  kcal: number
}

export interface DayLedger {
  date: string
  meals: MealRecord[]
  exercises: ExerciseRecord[]
}

/** 每日消耗预算（基础代谢+日常活动估值），v0.2 设置页可调 */
export const DEFAULT_BUDGET = 2000

export function todayKey(): string {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

const key = (date: string) => `ledger:${date}`

export async function loadDay(date: string): Promise<DayLedger> {
  const raw = (await storage.get(key(date))) as unknown as DayLedger | null
  if (raw && Array.isArray(raw.meals) && Array.isArray(raw.exercises)) return raw
  return { date, meals: [], exercises: [] }
}

export async function saveDay(day: DayLedger): Promise<void> {
  await storage.set(key(day.date), day as unknown as StorageValue)
}

export interface Summary {
  intake: number
  exercise: number
  burn: number
  /** 正=还有富余可吃，负=已超支 */
  gap: number
}

export function summarize(day: DayLedger, budget = DEFAULT_BUDGET): Summary {
  const intake = day.meals.reduce((s, m) => s + m.kcalPerPerson, 0)
  const exercise = day.exercises.reduce((s, e) => s + e.kcal, 0)
  const burn = budget + exercise
  return { intake, exercise, burn, gap: burn - intake }
}

export async function appendMeal(date: string, meal: MealRecord): Promise<DayLedger> {
  const day = await loadDay(date)
  day.meals.push(meal)
  await saveDay(day)
  return day
}

export async function appendExercise(date: string, ex: ExerciseRecord): Promise<DayLedger> {
  const day = await loadDay(date)
  day.exercises.push(ex)
  await saveDay(day)
  return day
}

/** 撤销最后一笔（餐或运动，按时间戳靠后者优先） */
export async function undoLast(date: string): Promise<'meal' | 'exercise' | null> {
  const day = await loadDay(date)
  const lastMeal = day.meals[day.meals.length - 1]
  const lastEx = day.exercises[day.exercises.length - 1]
  if (!lastMeal && !lastEx) return null
  if (lastMeal && (!lastEx || lastMeal.ts >= lastEx.ts)) {
    day.meals.pop()
    await saveDay(day)
    return 'meal'
  }
  day.exercises.pop()
  await saveDay(day)
  return 'exercise'
}

export const EXERCISE_QUICK = { label: '运动', kcal: 150 } as const
