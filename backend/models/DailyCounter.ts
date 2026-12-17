import { Schema, model } from 'mongoose'

/**
 * One count per name and UTC day, shared by every API instance and kept across restarts.
 * MongoDB removes a day's counters two days after it ends.
 */
const schema = new Schema({
  _id: { type: String, required: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
})
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 })

const DailyCounter = model('DailyCounter', schema)

/**
 * Adds one to today's count for `name` if it is still below `limit`, and says whether it was.
 * A refused request may leave the stored count above the limit; that only means "full".
 */
export async function takeFromDailyBudget(name: string, limit: number): Promise<boolean> {
  const now = new Date()
  const day = now.toISOString().slice(0, 10)
  const expiresAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 3))
  const counter = await DailyCounter.findOneAndUpdate(
    { _id: `${name}:${day}` },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
    { upsert: true, returnDocument: 'after' },
  ).lean()
  return (counter?.count ?? 1) <= limit
}

export default DailyCounter
