/**
 * 「千问办公积分」读数 + 插件设置卡片。
 *
 * 两部分：
 *
 * 1. **积分读数**：挂在 `conversation.input.right`（`order: -10`），紧贴模型
 *    选择器左侧；只在会话选中千问办公的模型时出现。数据来自宿主插件自己的
 *    回环路由 `/plugins/dsh-qwenwork-bridge-community/balance`，这里没有任何
 *    凭据逻辑 —— 只渲染。
 * 2. **设置卡片**：挂进插件页的 `plugins.bundle.config` 槽位（以包名为 key），
 *    通过 `configForms` 读写宿主插件的配置命名空间（`llm-qwenwork`）。用户可以在
 *    界面上改千问办公的 userData 目录、启动验证与每日签到，不必手改配置文件。
 *
 * 设置卡片的实现与 dsh-workbuddy-bridge 相同：`SettingsFormModel` 管理暂存与
 * 保存，`SettingsForm` / `SettingsValueField` / `Switch` 来自宿主的 primitives。
 *
 * 注意两个名字的区别（与 WorkBuddy 一致，差异是 load-bearing 的）：
 * - `BUNDLE_NAME`（包名）是 `plugins.bundle.config` 槽位的 key；
 * - `ENTRY_ID`（cordis.patch.yml 的 insert[].id）是设置命名空间，`configForms.get()`
 *   的参数。传错会让设置页静默不出现。
 */
window.__ModuleLoader__.load({
  id: 'dsh-qwenwork-bridge-community',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState, useSyncExternalStore } = React
    const {
      SettingsForm,
      SettingsFormModel,
      SettingsValueField,
      Switch,
      settingsTextField,
    } = require('@deepseek-ai/dsh-client-ui-primitives/client')

    /** 千问办公在这台机器上的 provider id（与 lib/index.js 的 providerId 一致）。 */
    const PROVIDER_ID = 'qwenwork'

    /** 角标所在的槽位。 */
    const SEAT = 'conversation.input.right'

    /** 槽位内条目名。 */
    const SEAT_ID = 'qwenwork-credit-balance'

    /**
     * 多久重读一次余额（毫秒）。
     *
     * 两分钟：每次读取都是一次真实的上游计费请求，数字只在花钱时才变，
     * 而窗口重新获得焦点时本来也会补一次。
     */
    const POLL_INTERVAL_MS = 120_000

    /** 设置卡片所属的插件包名；`plugins.bundle.config` 槽位按它索引。 */
    const BUNDLE_NAME = 'dsh-qwenwork-bridge-community'

    /** 宿主插件行的 entry id，也是设置命名空间（cordis.patch.yml 的 insert[].id）。 */
    const ENTRY_ID = 'llm-qwenwork'

   /** 本浏览器插件注册字典用的命名空间。 */
   const NS = 'settings.qwenwork'

   /** 宿主插件本地路由的公共前缀。 */
   const PLUGIN_BASE = '/plugins/dsh-qwenwork-bridge-community'

    /** 余额读数：`—` 在界面上不出现，读不到就不画。 */
    function formatCredit(value) {
      if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
      if (Number.isInteger(value)) return String(value)
      return value.toFixed(2).replace(/\.?0+$/u, '')
    }

    /** 硬币堆图形：与 WorkBuddy 同一套 16×16 线条画，颜色继承文字。 */
    function CoinGlyph() {
      return h(
        'svg',
        {
          width: 16,
          height: 16,
          viewBox: '0 0 16 16',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        h('ellipse', { cx: 8, cy: 4.7, rx: 4.7, ry: 1.25 }),
        h('path', { d: 'M3.3 4.7V10.7A4.7 1.25 0 0 0 12.7 10.7V4.7' }),
        h('path', { d: 'M3.3 7.7A4.7 1.25 0 0 0 12.7 7.7' }),
      )
    }

    /**
     * 读一次余额。
     *
     * 读不到就返回 undefined ——「不知道」比一个 0 或 `—` 诚实，一个错的
     * 余额比不显示更糟。
     */
    async function readBalance(signal) {
      try {
        const res = await fetch('/plugins/dsh-qwenwork-bridge-community/balance', {
          credentials: 'same-origin',
          headers: { accept: 'application/json' },
          cache: 'no-store',
          signal,
        })
        if (!res.ok) return undefined
        const body = await res.json().catch(() => undefined)
        if (body === undefined || body.error !== undefined) return undefined
        const remaining = body.quota?.remaining
        const label = formatCredit(remaining)
        if (label === undefined) return undefined
        return {
          label,
          plan: typeof body.plan?.name === 'string' ? body.plan.name : '',
          exceeded: body.quota?.exceeded === true,
        }
      } catch {
        return undefined
      }
    }

    /** composer 行里的积分读数。 */
    function CreditBalance({ directory }) {
      const selection = useSyncExternalStore(
        useCallback((listener) => directory.subscribe(listener), [directory]),
        useCallback(() => directory.getSnapshot(), [directory]),
        useCallback(() => directory.getSnapshot(), [directory]),
      ).current
      // `current` 还没投影出来时是 `null`，所以只能用「有值」判断。
      const mine = selection != null && selection.provider === PROVIDER_ID

      const [balance, setBalance] = useState(undefined)
      const mounted = useRef(true)

      useEffect(() => {
        mounted.current = true
        if (!mine) {
          // 不是千问办公的模型：不显示，也不再读。
          setBalance(undefined)
          return undefined
        }
        const controller = new AbortController()
        const read = async () => {
          const next = await readBalance(controller.signal)
          if (!mounted.current || controller.signal.aborted) return
          setBalance(next)
        }
        void read()
        const timer = window.setInterval(() => {
          void read()
        }, POLL_INTERVAL_MS)
        // 数字最可能过期的时候，正是用户回来看它的时候。
        const onFocus = () => {
          void read()
        }
        window.addEventListener('focus', onFocus)
        return () => {
          mounted.current = false
          controller.abort()
          window.clearInterval(timer)
          window.removeEventListener('focus', onFocus)
        }
      }, [mine])

      if (!mine || balance === undefined) return null

      const title = `${balance.plan === '' ? '千问办公' : balance.plan}｜可用积分 ${balance.label}`
      return h(
        'span',
        {
          title,
          'aria-label': title,
          style: {
            height: 28,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            whiteSpace: 'nowrap',
            color: balance.exceeded === true ? '#d9534f' : 'var(--dsw-alias-label-tertiary, inherit)',
            cursor: 'default',
            userSelect: 'none',
          },
        },
        h(CoinGlyph, null),
        h(
          'span',
          {
            style: {
              fontSize: 12,
              lineHeight: 1,
              fontVariantNumeric: 'tabular-nums',
            },
          },
          balance.label,
        ),
      )
    }

    // ---- 设置卡片 ----------------------------------------------------------

    /** 中文字典。 */
    const zh = {
      intro: '配置千问办公的数据目录与自动化行为。',
      userDataDir: '千问办公数据目录',
      userDataDirHint: '包含 auth-v2.dat 的 userData 目录。留空使用 %APPDATA%\\QwenWorkCN；安装在别的盘或绿色版才需要填。',
      refreshCatalogOnStart: '启动时验证登录态',
      refreshCatalogOnStartHint: 'DSH 启动时读取一次登录态并预签引擎密钥，让模型分组更快出现。',
      autoCheckin: '每日自动签到',
      autoCheckinHint: '账号有签到活动时自动领取；每个北京日 0 点后重跑。没有活动时静默跳过。',
      overridden: '已覆盖',
      reset: '恢复默认',
      readOnly: '本部署的设置为只读。',
      unavailable: '该插件当前未加载，暂时无法配置。',
      save: '保存',
      saving: '保存中…',
      saveFailed: '本部署没有接受这些值，已保留供你修改。',
      statusTitle: '运行状态',
      statusLoading: '读取中…',
      statusUser: '账号',
      statusSignedOut: '未登录（登录后 30 秒内自动出现）',
      statusCredits: '可用积分',
      statusNoValue: '—',
      statusKey: '引擎密钥',
      statusKeyReady: '有效',
      statusKeyMissing: '未签发',
      statusExpires: '到期',
      statusError: '最近错误',
      statusNone: '无',
      recheck: '重新验证',
      rechecking: '验证中…',
    }

   /** 英文字典。 */
   const en = {
      intro: 'Configure the QwenWork data directory and automation behavior.',
      userDataDir: 'QwenWork data directory',
      userDataDirHint: 'The userData directory holding auth-v2.dat. Leave blank to use %APPDATA%\\QwenWorkCN.',
      refreshCatalogOnStart: 'Verify sign-in at startup',
      refreshCatalogOnStartHint: 'Read the credential once at startup and pre-mint an engine key so the model group appears sooner.',
      autoCheckin: 'Daily automatic check-in',
      autoCheckinHint: 'Claims the daily reward when the account has a campaign; silently skips otherwise.',
      overridden: 'Overridden',
      reset: 'Reset to default',
      readOnly: 'This deployment stores settings read-only.',
      unavailable: 'This plugin is not loaded, so it cannot be configured right now.',
      save: 'Save',
      saving: 'Saving…',
     saveFailed: 'The deployment did not accept these values; they were left for you to correct.',
     statusTitle: '运行状态',
     statusLoading: '读取中…',
     statusUser: '账号',
     statusSignedOut: '未登录（登录后 30 秒内自动出现）',
     statusCredits: '可用积分',
     statusNoValue: '—',
     statusKey: '引擎密钥',
     statusKeyReady: '有效',
     statusKeyMissing: '未签发',
     statusExpires: '到期',
     statusError: '最近错误',
     statusNone: '无',
     recheck: '重新验证',
     rechecking: '验证中…',
   }

   /** 中文/英文字典之外共用的状态行样式。 */
   const statusRowStyle = {
     display: 'flex',
     justifyContent: 'space-between',
     gap: 16,
     padding: '6px 0',
     fontSize: 12,
     lineHeight: 1.5,
   }
   const statusKeyStyle = { color: 'var(--dsw-alias-label-tertiary, inherit)', flex: 'none' }
   const statusValueStyle = { color: 'var(--dsw-alias-label-secondary, inherit)', textAlign: 'end', minWidth: 0, overflowWrap: 'anywhere' }

   /** 读一个本地路由的 JSON；失败一律返回 undefined，由调用方决定怎么显示。 */
   async function fetchLocalJson(pathname, init) {
     try {
       const res = await fetch(pathname, { credentials: 'same-origin', ...init })
       if (!res.ok) return undefined
       return await res.json().catch(() => undefined)
     } catch {
       return undefined
     }
   }

  /**
   * 运行状态卡片：账号、积分、引擎密钥与最近错误，附一个「重新验证」按钮
   * （POST /refresh 强制重签密钥）。这正是改完登录文件位置后最需要的动作。
   */
   function StatusCards({ t }) {
     const [state, setState] = useState({ loading: true, status: undefined, balance: undefined, refreshing: false })
     const load = useCallback(async () => {
       const [status, balance] = await Promise.all([
         fetchLocalJson(`${PLUGIN_BASE}/status`),
         fetchLocalJson(`${PLUGIN_BASE}/balance`),
       ])
       setState((prev) => ({ ...prev, loading: false, status, balance }))
     }, [])
     useEffect(() => {
       void load()
     }, [load])
     const recheck = async () => {
       setState((prev) => ({ ...prev, refreshing: true }))
       await fetchLocalJson(`${PLUGIN_BASE}/refresh`, { method: 'POST' })
       await load()
       setState((prev) => ({ ...prev, refreshing: false }))
     }

     if (state.loading) {
       return h('p', { style: { fontSize: 12, color: 'var(--dsw-alias-label-tertiary, inherit)' } }, '…')
     }
     const status = state.status
     const signedIn = status?.signedIn === true
     const remaining = state.balance?.quota?.remaining
     const credits = formatCredit(remaining)
     const keyState = status?.engineKey ?? {}
     const errorText = status?.error ?? status?.engineKey?.error ?? status?.adapterError
     const rows = [
       ['statusUser', signedIn
         ? [status.userName || '—', status.tier === '' ? null : status.tier].filter(Boolean).join(' · ')
         : t('statusSignedOut')],
       ['statusCredits', credits === undefined ? t('statusNoValue') : credits],
       ['statusKey', keyState.hasKey === true
         ? `${t('statusKeyReady')}${keyState.expiresAtMs > 0 ? ` · ${t('statusExpires')} ${new Date(keyState.expiresAtMs).toLocaleString()}` : ''}`
         : t('statusKeyMissing')],
       ['statusError', errorText ?? t('statusNone')],
     ]
     return h(
       'div',
       { style: { marginTop: 16 } },
       h('p', { style: { fontSize: 13, fontWeight: 500, margin: '0 0 4px' } }, t('statusTitle')),
       h(
         'div',
         null,
         rows.map(([key, value]) =>
           h('div', { key, style: statusRowStyle },
             h('span', { style: statusKeyStyle }, t(key)),
             h('span', { style: statusValueStyle }, value),
           ),
         ),
       ),
       h(
         'div',
         { style: { marginTop: 8, display: 'flex', justifyContent: 'flex-end' } },
         h(
           'button',
           {
             type: 'button',
             disabled: state.refreshing,
             onClick: () => {
               void recheck()
             },
             style: {
               fontSize: 12,
               padding: '4px 10px',
               borderRadius: 999,
               border: '1px solid var(--dsw-alias-border-l2, currentColor)',
               background: 'transparent',
               color: 'var(--dsw-alias-label-secondary, inherit)',
               cursor: state.refreshing ? 'default' : 'pointer',
             },
           },
           state.refreshing ? t('rechecking') : t('recheck'),
         ),
       ),
     )
   }

    /** The form frame's copy, read from this plugin's dictionary. */
    function formLabels(t) {
      return {
        unavailable: t('unavailable'),
        readOnly: t('readOnly'),
        saveFailed: t('saveFailed'),
        save: t('save'),
        saving: t('saving'),
      }
    }

    /**
     * A boolean field. Staged as text like every other field, so one save covers
     * the whole form; the control renders the two states, not the string.
     */
    function settingsBooleanField(field) {
      return {
        field,
        format: (value) => (value === true ? 'true' : 'false'),
        parse: (text) => {
          const trimmed = text.trim()
          return trimmed === 'true' || trimmed === 'false'
            ? { kind: 'set', value: trimmed === 'true' }
            : undefined
        },
      }
    }

    /** Bridges one Host entry's form onto the page. */
    class QwenworkConfigController {
      constructor(scope) {
        this.form = new SettingsFormModel(scope, [
          settingsTextField('userDataDir'),
          settingsBooleanField('refreshCatalogOnStart'),
          settingsBooleanField('autoCheckin'),
        ])
        this.store = this.form.bind(() => this.projection())
      }

      projection() {
        return {
          ...this.form.shell(),
          userDataDir: this.form.field('userDataDir'),
          refreshCatalogOnStart: this.form.field('refreshCatalogOnStart'),
          autoCheckin: this.form.field('autoCheckin'),
        }
      }

      /** Build the face the page's slot registration injects. */
      inject() {
        return {
          hooks: { qwenworkConfig: this.store },
          ...this.form.actions(),
        }
      }

      /** Release the form's subscriptions. */
      dispose() {
        this.form.dispose()
      }
    }

    /** 一行「标签 + 说明 + 开关」。 */
    function toggleRow(t, key, hintKey, checked, disabled, onToggle) {
      return h(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            padding: '10px 0',
          },
        },
        h(
          'span',
          { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 } },
          h('span', { style: { fontSize: 13, fontWeight: 500, lineHeight: 1.5 } }, t(key)),
          h(
            'span',
            {
              style: {
                fontSize: 12,
                lineHeight: 1.5,
                color: 'var(--dsw-alias-label-tertiary, inherit)',
              },
            },
            t(hintKey),
          ),
        ),
        h(Switch, { checked, disabled, label: t(key), onChange: onToggle }),
      )
    }

    /**
     * Render the bundle's page: the one-liner a summary seat asks for, or the form.
     */
    function QwenworkConfigPage(props) {
      const { t } = props
      if (props.view === 'summary') return t('intro')
      const state = props.useQwenworkConfig((snapshot) => snapshot)
      const disabled = !state.writable
      const form = h(
        SettingsForm,
        {
          labels: formLabels(t),
          state,
          onSave: props.save,
          onDiscard: props.discard,
          flushStart: true,
        },
        h(SettingsValueField, {
          id: 'qwenwork-config-user-data-dir',
          label: t('userDataDir'),
          hint: t('userDataDirHint'),
          overriddenLabel: t('overridden'),
          resetLabel: t('reset'),
          invalidLabel: t('saveFailed'),
          disabled,
          ...state.userDataDir,
          onEdit: (text) => {
            props.edit('userDataDir', text)
          },
          onReset: () => {
            props.resetField('userDataDir')
          },
        }),
        toggleRow(
          t,
          'refreshCatalogOnStart',
          'refreshCatalogOnStartHint',
          state.refreshCatalogOnStart.text === 'true',
          disabled,
          (next) => {
            props.edit('refreshCatalogOnStart', next ? 'true' : 'false')
          },
        ),
        toggleRow(
          t,
          'autoCheckin',
          'autoCheckinHint',
          state.autoCheckin.text === 'true',
          disabled,
          (next) => {
            props.edit('autoCheckin', next ? 'true' : 'false')
          },
        ),
      )
      return h('div', null, form, h(StatusCards, { t }))
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.session', 'configForms'],
      apply(ctx) {
        // 设置卡片：注册字典，把宿主插件的配置命名空间桥接成一张表单。
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-qwenwork-bridge-community: dictionaries')
        const config = new QwenworkConfigController(ctx.configForms.get(ENTRY_ID))
        ctx.effect(
          () => () => {
            config.dispose()
          },
          'dsh-qwenwork-bridge-community: form subscription',
        )
        ctx.effect(
          () => ctx.configForms.whileServed([ENTRY_ID], () =>
            ctx.slots.inject('plugins.bundle.config', () =>
              ctx.slots.register(
                {
                  name: 'plugins.bundle.config',
                  key: BUNDLE_NAME,
                  locale: NS,
                  inject: () => config.inject(),
                },
                QwenworkConfigPage,
              ),
            ),
          ),
          'dsh-qwenwork-bridge-community: configuration page',
        )

        // 积分读数：`modelDirectories` 可能晚于本 fiber 启动，所以在 scoped 回调里
        // 等它，而不是把它写进 inject 顶住整个条目。
        ctx.inject(['modelDirectories'], (scope) => {
          scope.slots.inject(SEAT, () =>
            scope.slots.register(
              {
                name: SEAT,
                id: SEAT_ID,
                // 同槽位里排最左，紧贴模型选择器。
                order: -10,
                inject: (sessionId) => ({
                  directory: scope.modelDirectories.directoryFor(sessionId).store,
                }),
              },
              CreditBalance,
            ),
          )
        })
      },
    }
  },
})
