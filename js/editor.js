/**
 * 弹窗与表单：站点编辑、分类管理、账号、导入导出
 */
import { guessNameFromUrl } from './data.js'

const root = () => document.getElementById('modal-root')

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const stack = []

export function openModal({ title, body, footer = '', wide = false, onMount, onClose }) {
  const mask = document.createElement('div')
  mask.className = 'modal-mask'
  mask.innerHTML = `
    <div class="modal ${wide ? 'is-wide' : ''}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h3>${esc(title)}</h3>
        <button class="mini-btn" data-close title="关闭">
          <svg viewBox="0 0 24 24"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>
        </button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`

  let closed = false
  const api = {
    el: mask,
    close() {
      if (closed) return
      closed = true
      const idx = stack.indexOf(api)
      if (idx !== -1) stack.splice(idx, 1)
      mask.remove()
      document.removeEventListener('keydown', onKey)
      if (onClose) onClose()
    },
  }

  function onKey(event) {
    if (event.key === 'Escape' && stack[stack.length - 1] === api) {
      event.stopPropagation()
      api.close()
    }
  }

  mask.addEventListener('click', (event) => {
    if (event.target === mask) api.close()
  })
  mask.querySelector('[data-close]').addEventListener('click', () => api.close())

  stack.push(api)
  document.addEventListener('keydown', onKey)
  root().appendChild(mask)

  const focusTarget = mask.querySelector('input, textarea, select, button')
  if (focusTarget) setTimeout(() => focusTarget.focus(), 40)

  if (onMount) onMount(api)
  return api
}

export function confirmDialog({ title, message, danger = false, okText = '确定' }) {
  return new Promise((resolve) => {
    let settled = false
    const done = (value) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const modal = openModal({
      title,
      body: `<p class="confirm-text">${esc(message)}</p>`,
      footer: `<button class="btn" data-cancel>取消</button>
               <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okText)}</button>`,
      onClose: () => done(false),
      onMount(api) {
        api.el.querySelector('[data-ok]').addEventListener('click', () => { done(true); api.close() })
        api.el.querySelector('[data-cancel]').addEventListener('click', () => api.close())
      },
    })
    void modal
  })
}

export function toast(message, isError = false) {
  const node = document.getElementById('toast')
  node.textContent = message
  node.classList.toggle('is-error', isError)
  node.hidden = false
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => { node.hidden = true }, 2600)
}

/* ---------------- 站点表单 ---------------- */

export function siteForm({ site, categories, defaultCategoryId, onSubmit }) {
  const isEdit = Boolean(site && site.id)
  const catOptions = categories.map((cat) =>
    `<option value="${esc(cat.id)}" ${cat.id === defaultCategoryId ? 'selected' : ''}>${esc(cat.name)}</option>`,
  ).join('')

  const body = `
    <div class="icon-preview">
      <span class="site-icon" id="preview-icon" style="--ic:#e8f0fe"><span class="fallback">?</span></span>
      <span class="field-hint">图标留空时自动抓取站点 favicon，失败则显示首字母色块</span>
    </div>
    <div class="field">
      <label for="f-name">名称</label>
      <input id="f-name" type="text" placeholder="例如 GitHub" value="${esc(site?.name || '')}">
    </div>
    <div class="field">
      <label for="f-url">网址</label>
      <input id="f-url" type="url" placeholder="https://github.com" value="${esc(site?.url || '')}">
    </div>
    <div class="field">
      <label for="f-cat">分类</label>
      <select id="f-cat">${catOptions}</select>
    </div>
    <div class="field">
      <label for="f-desc">一句话说明 <span style="color:var(--text-3)">可选</span></label>
      <input id="f-desc" type="text" placeholder="代码托管与协作" value="${esc(site?.desc || '')}">
    </div>
    <div class="field">
      <label for="f-py">搜索关键词 <span style="color:var(--text-3)">可选</span></label>
      <input id="f-py" type="text" placeholder="拼音首字母或别名，如 gh github" value="${esc(site?.py || '')}">
      <p class="field-hint">用空格分隔多个关键词，搜索时命中任意一个即可</p>
    </div>
    <div class="field" style="margin-bottom:0">
      <label for="f-icon">图标地址 <span style="color:var(--text-3)">可选</span></label>
      <input id="f-icon" type="text" placeholder="留空自动获取" value="${esc(site?.icon || '')}">
    </div>`

  const footer = `
    <button class="btn" data-cancel>取消</button>
    <button class="btn btn-primary" data-save>${isEdit ? '保存' : '添加'}</button>`

  return openModal({
    title: isEdit ? '编辑站点' : '添加站点',
    body,
    footer,
    onMount(api) {
      const nameEl = api.el.querySelector('#f-name')
      const urlEl = api.el.querySelector('#f-url')
      const iconEl = api.el.querySelector('#f-icon')
      const catEl = api.el.querySelector('#f-cat')
      const preview = api.el.querySelector('#preview-icon')

      function refreshPreview() {
        let src = iconEl.value.trim()
        if (!src && urlEl.value.trim()) {
          try {
            const host = new URL(/^https?:\/\//i.test(urlEl.value) ? urlEl.value : 'https://' + urlEl.value).hostname
            src = `https://${host}/favicon.ico`
          } catch { src = '' }
        }
        const letter = (nameEl.value.trim().charAt(0) || urlEl.value.trim().charAt(0) || '?').toUpperCase()
        preview.innerHTML = `${src ? `<img src="${esc(src)}" alt="">` : ''}<span class="fallback">${esc(letter)}</span>`
        const img = preview.querySelector('img')
        if (img) img.addEventListener('error', () => img.classList.add('is-broken'), { once: true })
      }

      nameEl.addEventListener('input', refreshPreview)
      urlEl.addEventListener('input', refreshPreview)
      iconEl.addEventListener('input', refreshPreview)
      refreshPreview()

      // 填完网址后自动补名称，名称已有内容则不覆盖
      const autofillName = () => {
        if (nameEl.value.trim()) return
        const guess = guessNameFromUrl(urlEl.value)
        if (!guess) return
        nameEl.value = guess
        refreshPreview()
      }
      urlEl.addEventListener('blur', autofillName)
      urlEl.addEventListener('paste', () => setTimeout(autofillName, 0))

      const submit = () => {
        const name = nameEl.value.trim()
        const url = urlEl.value.trim()
        if (!name) { toast('请填写名称', true); nameEl.focus(); return }
        if (!url) { toast('请填写网址', true); urlEl.focus(); return }
        const result = onSubmit({
          name,
          url,
          categoryId: catEl.value,
          desc: api.el.querySelector('#f-desc').value.trim(),
          py: api.el.querySelector('#f-py').value.trim(),
          icon: iconEl.value.trim(),
        })
        if (result && result.error) { toast(result.error, true); return }
        api.close()
      }

      api.el.querySelector('[data-save]').addEventListener('click', submit)
      api.el.querySelector('[data-cancel]').addEventListener('click', () => api.close())
      api.el.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && event.target.tagName === 'INPUT') { event.preventDefault(); submit() }
      })
    },
  })
}

/* ---------------- 文本输入 ---------------- */

export function promptDialog({ title, label, value = '', placeholder = '', onSubmit }) {
  return openModal({
    title,
    body: `<div class="field" style="margin-bottom:0">
             <label for="f-prompt">${esc(label)}</label>
             <input id="f-prompt" type="text" placeholder="${esc(placeholder)}" value="${esc(value)}">
           </div>`,
    footer: `<button class="btn" data-cancel>取消</button>
             <button class="btn btn-primary" data-ok>确定</button>`,
    onMount(api) {
      const input = api.el.querySelector('#f-prompt')
      const submit = () => {
        const result = onSubmit(input.value.trim())
        if (result && result.error) { toast(result.error, true); return }
        api.close()
      }
      api.el.querySelector('[data-ok]').addEventListener('click', submit)
      api.el.querySelector('[data-cancel]').addEventListener('click', () => api.close())
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') { event.preventDefault(); submit() }
      })
    },
  })
}

/* ---------------- 账号 ---------------- */

export function accountDialog({ user, syncState, authError, cloudReady, onLogin, onRegister, onLogout }) {
  if (user) {
    const name = user.name || '已登录用户'
    const initial = name.trim().charAt(0).toUpperCase()
    return openModal({
      title: '账号',
      body: `
        <div class="user-card">
          <span class="avatar">${user.avatarUrl
            ? `<img src="${esc(user.avatarUrl)}" alt="" referrerpolicy="no-referrer">`
            : esc(initial)}</span>
          <div>
            <div class="user-card-name">${esc(name)}</div>
            <div class="user-card-sub">${syncState === 'synced' ? '数据已同步，其他设备登录同一账号即可看到' : '正在同步…'}</div>
          </div>
        </div>
        <div class="auth-tip">退出登录不会删除云端数据，本机仍保留一份快照。</div>`,
      footer: `<button class="btn" data-cancel>关闭</button>
               <button class="btn btn-danger" data-logout>退出登录</button>`,
      onMount(api) {
        api.el.querySelector('[data-cancel]').addEventListener('click', () => api.close())
        api.el.querySelector('[data-logout]').addEventListener('click', () => { api.close(); onLogout() })
      },
    })
  }

  if (!cloudReady) {
    return openModal({
      title: '云端还没配置',
      body: `
        <div class="auth-tip">
          还没有填写 Supabase 地址与密钥。打开 <b>js/config.js</b>，
          填入 <b>SUPABASE_URL</b> 与 <b>SUPABASE_ANON_KEY</b>，刷新页面后就能登录同步。
        </div>
        <div class="auth-tip">在此之前导航站可以正常使用，数据保存在这台设备的浏览器里。</div>`,
      footer: `<button class="btn btn-primary" data-cancel>知道了</button>`,
      onMount(api) {
        api.el.querySelector('[data-cancel]').addEventListener('click', () => api.close())
      },
    })
  }

  return openModal({
    title: '登录以同步',
    body: `
      <div class="auth-tip">
        不登录也能正常使用，数据只保存在这台设备。登录后数据同步到云端，
        换设备用同一邮箱登录即可看到同一份收藏。
      </div>
      <div class="field">
        <label for="a-email">邮箱</label>
        <input id="a-email" type="email" autocomplete="email" placeholder="you@example.com">
      </div>
      <div class="field" style="margin-bottom:0">
        <label for="a-pass">密码</label>
        <input id="a-pass" type="password" autocomplete="current-password" placeholder="至少 6 位">
        <p class="field-hint">第一次使用直接点「注册」</p>
      </div>
      <p class="auth-err" id="a-err" ${authError ? '' : 'hidden'}>${esc(authError || '')}</p>`,
    footer: `<button class="btn btn-ghost" data-cancel>稍后</button>
             <button class="btn" data-register>注册</button>
             <button class="btn btn-primary" data-login>登录</button>`,
    onMount(api) {
      const emailEl = api.el.querySelector('#a-email')
      const passEl = api.el.querySelector('#a-pass')
      const errEl = api.el.querySelector('#a-err')
      const loginBtn = api.el.querySelector('[data-login]')
      const regBtn = api.el.querySelector('[data-register]')

      const showErr = (msg) => {
        errEl.textContent = msg
        errEl.hidden = false
      }

      const run = async (action) => {
        const email = emailEl.value.trim()
        const password = passEl.value
        if (!email) { showErr('请填写邮箱'); emailEl.focus(); return }
        if (!password) { showErr('请填写密码'); passEl.focus(); return }

        errEl.hidden = true
        loginBtn.disabled = true
        regBtn.disabled = true

        const result = action === 'login'
          ? await onLogin(email, password)
          : await onRegister(email, password)

        loginBtn.disabled = false
        regBtn.disabled = false

        if (result && result.error) { showErr(result.error); return }
        if (result && result.needsConfirm) {
          showErr('注册成功。请到邮箱点确认链接后再回来登录，或在 Supabase 后台关闭邮箱确认。')
          return
        }
        api.close()
      }

      loginBtn.addEventListener('click', () => { void run('login') })
      regBtn.addEventListener('click', () => { void run('register') })
      api.el.querySelector('[data-cancel]').addEventListener('click', () => api.close())
      passEl.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') { event.preventDefault(); void run('login') }
      })
    },
  })
}

/* ---------------- 导入 / 导出 ---------------- */

export function importDialog({ onImport }) {
  return openModal({
    title: '导入浏览器书签',
    wide: true,
    body: `
      <div class="auth-tip">
        在浏览器里打开「书签管理器 → 导出书签」，会得到一个 HTML 文件。
        把文件拖到下方区域，或直接选择文件；也可以把文件内容粘贴到文本框里。
      </div>
      <div class="field">
        <input id="f-file" type="file" accept=".html,.htm,text/html">
      </div>
      <div class="field" style="margin-bottom:0">
        <label for="f-html">书签文件内容</label>
        <textarea id="f-html" class="import-area" placeholder="把导出的书签 HTML 粘贴到这里"></textarea>
      </div>
      <p class="import-stat" id="import-stat"></p>`,
    footer: `<button class="btn" data-cancel>取消</button>
             <button class="btn btn-primary" data-import>开始导入</button>`,
    onMount(api) {
      const fileInput = api.el.querySelector('#f-file')
      const area = api.el.querySelector('#f-html')
      const stat = api.el.querySelector('#import-stat')

      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0]
        if (!file) return
        const text = await file.text()
        area.value = text
        stat.textContent = `已读取 ${(file.size / 1024).toFixed(1)} KB，点击「开始导入」继续`
      })

      ;['dragover', 'drop'].forEach((type) => {
        area.addEventListener(type, async (event) => {
          event.preventDefault()
          if (type !== 'drop') return
          const file = event.dataTransfer.files && event.dataTransfer.files[0]
          if (!file) return
          area.value = await file.text()
          stat.textContent = `已读取 ${(file.size / 1024).toFixed(1)} KB，点击「开始导入」继续`
        })
      })

      api.el.querySelector('[data-import]').addEventListener('click', () => {
        const html = area.value.trim()
        if (!html) { toast('请先选择文件或粘贴内容', true); return }
        const result = onImport(html)
        if (result && result.error) { toast(result.error, true); return }
        api.close()
      })
      api.el.querySelector('[data-cancel]').addEventListener('click', () => api.close())
    },
  })
}

export function exportDialog({ json, onCopy }) {
  return openModal({
    title: '导出数据',
    wide: true,
    body: `
      <div class="auth-tip">这是一份纯 JSON 备份，包含全部分类和站点。保存好它，将来换工具或迁移都能用。</div>
      <div class="field" style="margin-bottom:0">
        <textarea class="import-area" style="min-height:240px" readonly>${esc(json)}</textarea>
      </div>`,
    footer: `<button class="btn" data-cancel>关闭</button>
             <button class="btn btn-primary" data-copy>复制全部</button>`,
    onMount(api) {
      api.el.querySelector('[data-cancel]').addEventListener('click', () => api.close())
      api.el.querySelector('[data-copy]').addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(json)
          onCopy()
        } catch {
          const ta = api.el.querySelector('textarea')
          ta.select()
          document.execCommand('copy')
          onCopy()
        }
      })
    },
  })
}

/* ---------------- 快速添加书签 ---------------- */

/**
 * 生成 bookmarklet：在任意网页点击它，会打开导航站并预填当前页地址与标题。
 * 用这种方式替代浏览器扩展，零安装成本。
 */
export function bookmarkletDialog({ origin }) {
  const href = "javascript:(function(){window.open('" + origin
    + "/?add='+encodeURIComponent(location.href)"
    + "+'&title='+encodeURIComponent(document.title),'_blank')})()"

  return openModal({
    title: '一键添加到导航站',
    body: `
      <div class="auth-tip">
        把下面这个按钮<b>拖到浏览器的书签栏</b>。以后在任意网页点一下它，
        导航站会自己打开，并把当前网址和标题填好，你只需选个分类。
      </div>
      <div class="bookmarklet-stage">
        <a class="bookmarklet-chip" href="${href}" draggable="true">添加到导航</a>
      </div>
      <p class="field-hint" style="text-align:center;margin-bottom:14px">
        拖不动？也可以新建一个书签，把下面的代码粘到「网址」里。
      </p>
      <div class="field" style="margin-bottom:0">
        <textarea class="import-area" style="min-height:76px" readonly>${esc(href)}</textarea>
      </div>`,
    footer: `<button class="btn" data-cancel>关闭</button>
             <button class="btn btn-primary" data-copy>复制代码</button>`,
    onMount(api) {
      api.el.querySelector('[data-cancel]').addEventListener('click', () => api.close())
      api.el.querySelector('[data-copy]').addEventListener('click', async () => {
        const area = api.el.querySelector('textarea')
        try {
          await navigator.clipboard.writeText(href)
        } catch {
          area.select()
          document.execCommand('copy')
        }
        toast('已复制，粘到书签的网址里即可')
      })
    },
  })
}
