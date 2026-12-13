import { Schema, model } from 'mongoose'

export const priorities = { reset: 4, verification: 3, deletion: 2, digest: 1 } as const
export type EmailKind = keyof typeof priorities

const schema = new Schema({
  _id: { type: String, required: true },
  kind: { type: String, enum: Object.keys(priorities), required: true },
  priority: { type: Number, required: true },
  payload: String,
  state: { type: String, enum: ['pending', 'accepted', 'failed', 'obsolete'], default: 'pending' },
  attempts: { type: Number, default: 0 },
  // A claimed job becomes eligible again if its worker disappears.
  availableAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  purgeAt: { type: Date, required: true },
  lastError: String,
}, { timestamps: true })

schema.index({ state: 1, priority: -1, availableAt: 1, _id: 1 })
schema.index({ state: 1, availableAt: 1 })
schema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 })
export const EmailJob = model('EmailJob', schema)

// Shared by overlapping deployments. A provider cooldown survives a restart.
export const EmailGate = model('EmailGate', new Schema({
  _id: { type: String, required: true },
  nextAt: { type: Date, required: true },
}))
