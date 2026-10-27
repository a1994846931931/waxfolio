import { Router } from 'express'
import { getSettingsResponse, patchSettings, type SettingsPatch } from '../storage/settingsStore.js'

export const settingsRouter = Router()

settingsRouter.get('/', (_req, res) => {
  res.json(getSettingsResponse())
})

settingsRouter.patch('/', (req, res) => {
  const body = (req.body || {}) as SettingsPatch
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    res.status(400).json({ error: 'invalid_body' })
    return
  }

  const patch: SettingsPatch = {}
  if (body.brand !== undefined) {
    if (!body.brand || typeof body.brand !== 'object' || Array.isArray(body.brand)) {
      res.status(400).json({ error: 'invalid_brand' })
      return
    }
    patch.brand = body.brand
  }
  if (body.reader !== undefined) {
    if (!body.reader || typeof body.reader !== 'object' || Array.isArray(body.reader)) {
      res.status(400).json({ error: 'invalid_reader' })
      return
    }
    patch.reader = body.reader
  }

  if (!patch.brand && !patch.reader) {
    res.status(400).json({ error: 'empty_patch' })
    return
  }

  try {
    res.json(patchSettings(patch))
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'patch_failed'
    if (msg === 'logo_too_large' || msg === 'invalid_logo' || msg === 'invalid_title' || msg === 'invalid_watermark') {
      res.status(400).json({ error: msg })
      return
    }
    throw e
  }
})
