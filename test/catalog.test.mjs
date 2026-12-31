import test from 'node:test'
import assert from 'node:assert/strict'
import { builtinCatalog, normalizeCatalog } from '../lib/catalog.js'

test('builtin catalog has 14 text models', () => {
  const models = builtinCatalog()
  assert.equal(models.length, 14)
  assert.equal(models.every((model) => model.input.length === 1 && model.input[0] === 'text'), true)
  assert.equal(models.some((model) => model.id === 'deepseek-flash'), true)
})

test('normalizes live modes and drops duplicates', () => {
  const models = normalizeCatalog({
    modes: [
      { model: 'flash', name: 'Flash', max_input_tokens: 1000, is_reasoning: true, is_vl: true },
      { model: 'flash', name: 'Duplicate' },
      { model_id: 'pro', display_name: 'Pro', max_output_tokens: 2048 },
      { id: 'glm', name: 'GLM' },
      { name: 'no id' },
      null,
    ],
  })
  assert.deepEqual(models.map((model) => model.id), ['flash', 'pro', 'glm'])
  assert.equal(models[0].reasoning, true)
  assert.equal(models[0].vision, true)
  assert.deepEqual(models[0].input, ['text'])
  assert.equal(models[0].contextWindow, 1000)
  assert.equal(models[1].name, 'Pro')
  assert.equal(models[1].maxTokens, 2048)
})

test('accepts data.modes and models envelopes', () => {
  assert.equal(normalizeCatalog({ data: { modes: [{ id: 'a' }] } })[0].id, 'a')
  assert.equal(normalizeCatalog({ models: [{ id: 'b' }] })[0].id, 'b')
  assert.deepEqual(normalizeCatalog(null), [])
})
