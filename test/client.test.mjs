/**
 * Browser-half contract test: loads client.js with stubbed host services and
 * asserts the settings card registers exactly the way the Plugins page reads it.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

// ---- minimal react stub: the factory only builds elements, never renders ----
const reactStub = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  useCallback: (fn) => fn,
  useEffect: () => {},
  useRef: (value) => ({ current: value }),
  useState: (value) => [value, () => {}],
  useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
}

const modules = new Map([
  ['react', reactStub],
  ['react/jsx-runtime', { jsx: reactStub.createElement, jsxs: reactStub.createElement }],
  ['react-dom', {}],
  ['@deepseek-ai/dsh-client-ui-primitives/client', {
    SettingsForm: Object.assign((props) => ({ kind: 'SettingsForm', props }), { __tag: 'SettingsForm' }),
    SettingsFormModel: class {
      constructor(scope, specs) {
        this.scope = scope
        this.specs = specs.map((spec) => spec.field)
        this.disposed = false
      }
      bind(project) {
        const listeners = new Set()
        return {
          subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
          getSnapshot: project,
        }
      }
      shell() { return { available: true, writable: true, dirty: false, invalid: false, saving: false, failed: false } }
      field(name) {
        const section = this.scope.getSnapshot().section ?? {}
        return { text: String(section[name] ?? ''), overridden: false, invalid: false }
      }
      actions() {
        return {
          edit: () => {},
          resetField: () => {},
          save: () => {},
          discard: () => {},
        }
      }
      dispose() { this.disposed = true }
    },
    SettingsValueField: Object.assign((props) => ({ kind: 'SettingsValueField', props }), { __tag: 'SettingsValueField' }),
    Switch: Object.assign((props) => ({ kind: 'Switch', props }), { __tag: 'Switch' }),
    settingsTextField: (field) => ({ field, kind: 'text' }),
  }],
])

const registered = new Map()
globalThis.window = {
  __ModuleLoader__: {
    load(definition) {
      registered.set(definition.id, definition)
    },
  },
}

const clientPath = pathToFileURL(path.resolve('client.js')).href
await import(clientPath)

const entry = registered.get('dsh-qwenwork-bridge-community')
assert.ok(entry, 'client module registered under its bundle id')

test('client declares the services the settings card needs', () => {
  const exports = entry.factory((name) => {
    const mod = modules.get(name)
    assert.ok(mod, `unexpected require: ${name}`)
    return mod
  })
  assert.deepEqual(exports.inject, ['slots', 'locale', 'remote', 'remote.session', 'configForms'])
})

  const exports = entry.factory((name) => modules.get(name))

/** A stub host context capturing every registration the client makes. */
function makeHost() {
  const slotsRegistrations = []
  const slotInjections = []
  const dictionaries = []
  let configScope
  const host = {
    locale: {
      register(ns, dicts) {
        dictionaries.push({ ns, dicts })
        return () => {}
      },
    },
    configForms: {
      get(ns) {
        configScope = { ns }
        return {
          ns,
          subscribe: () => () => {},
          getSnapshot: () => ({ status: 'ready', writable: true, section: {} }),
        }
      },
      whileServed(namespaces, register) {
        assert.deepEqual(namespaces, ['llm-qwenwork'])
        const dispose = register(new Set(namespaces))
        return () => dispose?.()
      },
    },
    slots: {
      inject(seat, register) {
        slotInjections.push(seat)
        return register()
      },
      register(definition, component) {
        slotsRegistrations.push({ definition, component })
        return () => {}
      },
    },
    inject(services, callback) {
      if (services.includes('modelDirectories')) {
        callback({
          slots: host.slots,
          modelDirectories: { directoryFor: () => ({ store: { subscribe: () => () => {}, getSnapshot: () => null } }) },
        })
      }
    },
    effect(fn) {
      const dispose = fn()
      return typeof dispose === 'function' ? dispose : undefined
    },
  }
  return { host, slotsRegistrations, slotInjections, dictionaries, scopeRef: () => configScope }
}

test('settings card registers into plugins.bundle.config keyed by the bundle name', () => {
  const { host, slotsRegistrations, slotInjections, dictionaries, scopeRef } = makeHost()
  exports.apply(host)

  const dict = dictionaries[0]
  assert.equal(dict.ns, 'settings.qwenwork')
  const zhKeys = Object.keys(dict.dicts.zh).sort()
  const enKeys = Object.keys(dict.dicts.en).sort()
  assert.deepEqual(zhKeys, enKeys)
  for (const key of ['intro', 'userDataDir', 'userDataDirHint', 'refreshCatalogOnStart', 'autoCheckin', 'save', 'saving']) {
    assert.ok(zhKeys.includes(key), `dictionary missing ${key}`)
  }

  assert.equal(scopeRef().ns, 'llm-qwenwork')
  assert.deepEqual(slotInjections, ['plugins.bundle.config', 'conversation.input.right'])

  const config = slotsRegistrations.find((r) => r.definition.name === 'plugins.bundle.config')
  assert.ok(config, 'plugins.bundle.config registration found')
  assert.equal(config.definition.key, 'dsh-qwenwork-bridge-community')
  assert.equal(config.definition.locale, 'settings.qwenwork')

  const injected = config.definition.inject()
  assert.ok(injected.hooks.qwenworkConfig, 'config store injected as a hook')
  for (const action of ['edit', 'resetField', 'save', 'discard']) {
    assert.equal(typeof injected[action], 'function', `action ${action} injected`)
  }

  // The host slot system turns `hooks.<name>` into a `use<Name>` selector hook.
  const store = injected.hooks.qwenworkConfig
  const pageProps = {
    ...injected,
    hooks: undefined,
    useQwenworkConfig: (selector) => selector(store.getSnapshot()),
    t: (key) => dict.dicts.en[key] ?? key,
    view: 'page',
  }
  const tree = config.component(pageProps)
  assert.equal(tree.type, 'div')
  const [form, statusCards] = tree.children
  assert.equal(form.type.__tag, 'SettingsForm')
  assert.equal(statusCards.type.name, 'StatusCards')
  const children = Array.isArray(form.children) ? form.children : [form.children]
  const valueField = children.find((child) => child?.type?.__tag === 'SettingsValueField')
  assert.ok(valueField, 'userDataDir rendered as a SettingsValueField')
  assert.equal(valueField.props.id, 'qwenwork-config-user-data-dir')
  const switches = children.flatMap((child) => (child?.type?.__tag === 'Switch' ? [child] : (child?.children ?? []).filter((c) => c?.type?.__tag === 'Switch')))
  assert.equal(switches.length, 2)
  // 状态卡片拿到字典函数且处于加载初态时不抛错。
  const statusTree = statusCards.type({ t: pageProps.t })
  assert.equal(statusTree.type, 'p')

  const summary = config.component({ ...pageProps, view: 'summary' })
  assert.equal(summary, dict.dicts.en.intro)
})

test('balance chip registers into conversation.input.right', () => {
  const { host, slotsRegistrations } = makeHost()
  exports.apply(host)
  const chip = slotsRegistrations.find((r) => r.definition.name === 'conversation.input.right')
  assert.ok(chip, 'balance chip registration found')
  assert.equal(chip.definition.id, 'qwenwork-credit-balance')
  assert.equal(chip.definition.order, -10)
  const injected = chip.definition.inject('session-1')
  assert.ok(injected.directory, 'directory store injected')
})
