'use strict';
/* دستیار حقوقی هوشمند کارگر — vanilla JS SPA, ported from Labor-Law-Assistant.dc.html.
 * Talks to the PHP/MySQL backend in /api for chat (AvalAI-phrased), document
 * generation, FAQ, reference data and support — all logic/branching here
 * mirrors the original DCLogic component 1:1; only the AI message-phrasing
 * round-trip is new.
 */

// ---------------------------------------------------------------- helpers
const FA_DIGITS = ['۰','۱','۲','۳','۴','۵','۶','۷','۸','۹'];
function toFaDigits(s){ return String(s).replace(/[0-9]/g, c => FA_DIGITS[+c]); }
function normDigits(s){
  if (s == null) return '';
  const map = {'۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9','٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9'};
  return String(s).replace(/[۰-۹٠-٩]/g, c => map[c]).replace(/[^0-9]/g, '');
}
function toNum(s){
  if (typeof s === 'number') return s;
  const d = normDigits(s);
  return d ? Number(d) : 0;
}
function fa(n){
  n = Math.round(Number(n) || 0);
  const grouped = n.toLocaleString('en-US');
  return toFaDigits(grouped).replace(/,/g, '٬');
}
function formatPhone(d){
  if (!d) return '';
  const parts = d.length === 11 ? [d.slice(0,4), d.slice(4,7), d.slice(7)] : [d];
  return toFaDigits(parts.join(' '));
}
function esc(s){
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function nl2br(s){ return esc(s).replace(/\n/g, '<br>'); }

async function api(path, opts) {
  const res = await fetch('api/' + path, Object.assign({
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
  }, opts));
  let data;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok || !data || data.ok === false) {
    const msg = (data && data.error) || 'خطایی پیش آمد. دوباره تلاش کن.';
    throw new Error(msg);
  }
  return data;
}
const apiGet = (path) => api(path, { method: 'GET' });
const apiPost = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });

// ---------------------------------------------------------------- state
const App = {
  state: {
    screen: 'auth', // auth | dashboard | faq | docs | laws | edu | account | support | result
    auth: { step: 'phone', phone: '', code: '', error: null, countdown: 0, verifying: false },
    profilePhone: null,

    activeTab: 'chat', // chat | form
    chat: null,        // populated from /api/chat.php
    chatLoading: false,
    chatPendingMulti: [],

    form: { docType: 'دادخواست مطالبهٔ حقوق', name: '', employer: '', amount: '', notes: '' },
    formTouched: { name: false, employer: false, amount: false },

    document: null,
    documentLoading: false,

    faq: { categories: [], items: [], loaded: false },
    faqQuery: '', faqCategory: 'all', faqOpen: {},

    reference: { laws: [], docTypes: [], eduTopics: [], loaded: false },

    toast: '',
  },

  els: {},

  init() {
    this.els.root = document.getElementById('screen-root');
    this.els.toastRoot = document.getElementById('toast-root');
    this.bindGlobalEvents();
    this.render();
    setTimeout(() => { const el = document.getElementById('auth-phone'); if (el) el.focus(); }, 150);
  },

  // -------------------------------------------------------------- toast
  showToast(text) {
    this.state.toast = text;
    this.renderToast();
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { this.state.toast = ''; this.renderToast(); }, 2400);
  },
  renderToast() {
    this.els.toastRoot.innerHTML = this.state.toast
      ? `<div class="toast fade-in">${esc(this.state.toast)}</div>` : '';
  },

  // -------------------------------------------------------------- render dispatch
  render() {
    const s = this.state;
    let html = '';
    if (s.screen === 'auth') html = this.renderAuth();
    else if (s.screen === 'result') html = this.renderResult();
    else html = this.renderAppShell();
    this.els.root.innerHTML = html;
    this.renderToast();
    this.afterRender();
  },

  afterRender() {
    const s = this.state;
    if (s.screen === 'dashboard' && s.activeTab === 'chat') {
      const sc = document.getElementById('chat-scroll');
      if (sc) sc.scrollTop = sc.scrollHeight;
    }
  },

  focusSoon(id) {
    setTimeout(() => { const el = document.getElementById(id); if (el) el.focus(); }, 80);
  },

  // ============================================================ AUTH SCREEN
  renderAuth() {
    const a = this.state.auth;
    if (a.step !== 'otp') {
      return `
      <div class="auth-wrap">
        <div class="auth-card fade-in">
          <div class="auth-card__icon">${ICON_SCALE_GOLD}</div>
          <div style="text-align:center;margin-bottom:26px">
            <h1>به دستیار حقوقی هوشمند کارگر خوش آمدید</h1>
            <p class="auth-card__lead">برای ورود یا ثبت‌نام، شمارهٔ موبایل خود را وارد کن</p>
          </div>
          <label class="field-label">شمارهٔ موبایل</label>
          <input id="auth-phone" class="input" type="tel" dir="ltr" value="${esc(a.phone)}" placeholder="0912 345 6789" data-bind="auth.phone" data-keydown="submit-phone" style="letter-spacing:.5px">
          ${a.error ? `<div class="auth-error">${esc(a.error)}</div>` : ''}
          <button class="btn-primary" style="margin-top:18px" data-action="submit-phone">دریافت کد تأیید</button>
          <div class="auth-link-row"><span class="auth-quicklogin" data-action="quick-login">ورود سریع برای نمایش (دمو)</span></div>
          <p class="auth-terms">با ادامه، قوانین و حریم خصوصی دستیار حقوقی کارگر را می‌پذیری.</p>
        </div>
      </div>`;
    }
    return `
    <div class="auth-wrap">
      <div class="auth-card fade-in">
        <div class="auth-card__icon">${ICON_SCALE_GOLD}</div>
        <div style="text-align:center;margin-bottom:26px">
          <h1>به دستیار حقوقی هوشمند کارگر خوش آمدید</h1>
          <p class="auth-card__lead">کد ۴ رقمی پیامک‌شده به <strong style="color:#13265c">${esc(formatPhone(a.phone))}</strong> را وارد کن</p>
        </div>
        <div style="text-align:center;margin-bottom:14px"><span class="auth-editphone" data-action="edit-phone">ویرایش شماره</span></div>
        <input id="auth-code" class="input input--code" type="tel" dir="ltr" value="${esc(a.code)}" placeholder="----" data-bind="auth.code" data-keydown="submit-code" maxlength="4">
        ${a.error ? `<div class="auth-error" style="text-align:center">${esc(a.error)}</div>` : ''}
        <div class="auth-demo-hint">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#b9842b" stroke-width="2" style="flex:none"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
          <span>برای نسخهٔ دمو، کد «۱۲۳۴» را وارد کن</span>
        </div>
        ${a.verifying
          ? `<button class="btn-primary" style="margin-top:18px" disabled>در حال بررسی…</button>`
          : `<button class="btn-primary" style="margin-top:18px" data-action="submit-code">تأیید و ورود</button>`}
        <div class="auth-resend" id="resend-wrap">${this.renderResendWrap()}</div>
      </div>
    </div>`;
  },
  renderResendWrap() {
    const a = this.state.auth;
    return a.countdown <= 0
      ? `<span class="auth-resend-link" data-action="resend-code">ارسال مجدد کد</span>`
      : `<span class="auth-resend-wait">ارسال مجدد کد تا ${esc(toFaDigits(String(a.countdown)))} ثانیهٔ دیگر</span>`;
  },

  submitPhone() {
    const a = this.state.auth;
    const digits = normDigits(a.phone);
    if (digits.length !== 11 || digits[0] !== '0' || digits[1] !== '9') {
      a.error = 'شمارهٔ موبایل را به‌صورت صحیح وارد کن (مثلاً ۰۹۱۲۳۴۵۶۷۸۹)';
      this.render();
      return;
    }
    a.step = 'otp'; a.phone = digits; a.error = null; a.code = '';
    this.render();
    this.startCountdown();
    this.focusSoon('auth-code');
  },
  submitCode() {
    const a = this.state.auth;
    const digits = normDigits(a.code);
    if (digits.length < 4) { a.error = 'کد ۴ رقمی را کامل وارد کن'; this.render(); return; }
    if (digits !== '1234') { a.error = 'کد وارد شده صحیح نیست'; a.code = ''; this.render(); return; }
    a.verifying = true; a.error = null;
    this.render();
    setTimeout(() => { this.completeLogin(); }, 700);
  },
  quickLogin() {
    const a = this.state.auth;
    a.phone = '09123456789'; a.verifying = true; a.error = null;
    this.render();
    setTimeout(() => { this.completeLogin(); }, 600);
  },
  completeLogin() {
    const a = this.state.auth;
    a.verifying = false;
    this.state.profilePhone = a.phone;
    this.state.screen = 'dashboard';
    this.render();
    this.bootDashboardData();
  },
  editPhone() {
    clearInterval(this._cdTimer);
    const a = this.state.auth;
    a.step = 'phone'; a.code = ''; a.error = null; a.countdown = 0;
    this.render();
    this.focusSoon('auth-phone');
  },
  resendCode() {
    const a = this.state.auth;
    if (a.countdown > 0) return;
    a.code = ''; a.error = null;
    this.startCountdown();
    this.showToast('کد جدید ارسال شد (نمونهٔ دمو: ۱۲۳۴)');
  },
  startCountdown() {
    clearInterval(this._cdTimer);
    this.state.auth.countdown = 60;
    const wrap = () => { const el = document.getElementById('resend-wrap'); if (el) el.innerHTML = this.renderResendWrap(); };
    wrap();
    this._cdTimer = setInterval(() => {
      const a = this.state.auth;
      a.countdown -= 1;
      if (a.countdown <= 0) { a.countdown = 0; clearInterval(this._cdTimer); }
      wrap();
    }, 1000);
  },
  logout() {
    clearInterval(this._cdTimer);
    this.state.screen = 'auth';
    this.state.auth = { step: 'phone', phone: '', code: '', error: null, countdown: 0, verifying: false };
    this.state.profilePhone = null;
    this.state.chat = null;
    this.state.document = null;
    this.render();
    this.focusSoon('auth-phone');
  },

  // ============================================================ APP SHELL (sidebar + main)
  renderAppShell() {
    const s = this.state;
    const isDashboard = s.screen === 'dashboard';
    return `
    ${isDashboard ? this.renderStepTracker() : ''}
    <div class="app-shell">
      ${this.renderSidebar()}
      <main class="main">${this.renderMain()}</main>
    </div>`;
  },

  renderStepTracker() {
    const c = this.state.chat;
    const stepDefs = [{t:'شرح مشکل'},{t:'بارگذاری مدارک'},{t:'تحلیل هوشمند'},{t:'پاسخ و راهکار'}];
    let cur = 0;
    if (c) {
      const visibleTotal = c.visibleTotal || 8;
      const answered = c.answeredCount || 0;
      const likelyFinal = this.state.chatLoading && (answered + 1 >= visibleTotal);
      if (c.ready) cur = 3;
      else if (likelyFinal) cur = 2;
      else cur = answered >= Math.ceil(visibleTotal / 2) ? 1 : 0;
    }
    const items = stepDefs.map((d, i) => {
      const done = i < cur, active = i === cur;
      const circleClass = active ? 'step-circle--active' : (done ? 'step-circle--done' : 'step-circle--pending');
      const label = done ? '✓' : toFaDigits(String(i + 1));
      const titleClass = (active || done) ? 'step-title step-title--on' : 'step-title';
      const connector = i < stepDefs.length - 1
        ? `<div class="step-connector ${i < cur ? 'step-connector--done' : ''}"></div>` : '';
      return `<div class="step-item"><div class="step-circle ${circleClass}">${label}</div><div class="${titleClass}">${esc(d.t)}</div></div>${connector}`;
    }).join('');
    return `
    <div class="step-tracker">
      <div class="step-tracker__inner">
        <div class="step-tracker__label">مسیر پیگیری شما</div>
        <div class="step-tracker__steps">${items}</div>
      </div>
    </div>`;
  },

  renderSidebar() {
    const s = this.state;
    const isDashboard = s.screen === 'dashboard';
    const navClass = (key) => 'nav-item' + (s.screen === key ? ' nav-item--active' : '');
    const profileName = s.profilePhone ? formatPhone(s.profilePhone) : 'کاربر مهمان';
    return `
    <aside class="sidebar ${isDashboard ? 'sidebar--dashboard' : 'sidebar--sub'}">
      <div class="sidebar__profile">
        <div class="sidebar__avatar">ک</div>
        <div style="min-width:0">
          <div class="sidebar__name">${esc(profileName)}</div>
          <div class="sidebar__sub">حساب کارگری</div>
        </div>
      </div>
      <div class="sidebar__nav">
        <div class="${navClass('dashboard')}" data-action="nav" data-screen="dashboard">${ICON_GRID}<span>داشبورد</span></div>
        <div class="nav-item" data-action="nav-chat">${ICON_CHAT}<span>مشاوره حقوقی با AI</span></div>
        <div class="${navClass('faq')}" data-action="nav-faq-all">${ICON_HELP}<span>سوالات متداول</span></div>
        <div class="${navClass('docs')}" data-action="nav" data-screen="docs">${ICON_DOC}<span>نمونه اسناد</span></div>
        <div class="${navClass('laws')}" data-action="nav" data-screen="laws">${ICON_BOOK}<span>قوانین و مقررات کار</span></div>
        <div class="${navClass('edu')}" data-action="nav" data-screen="edu">${ICON_GRAD}<span>آموزش حقوق کار</span></div>
        <div class="${navClass('account')}" data-action="nav" data-screen="account">${ICON_USER}<span>حساب کاربری</span></div>
        <div class="${navClass('support')}" data-action="nav" data-screen="support">${ICON_SUPPORT}<span>پشتیبانی</span></div>
      </div>
      <div class="sidebar__pro">
        <div class="sidebar__pro-title">نسخهٔ حرفه‌ای</div>
        <div class="sidebar__pro-desc">مشاورهٔ نامحدود، دانلود اسناد رسمی و مزایای ویژه</div>
        <button class="btn-navy-sm" data-action="pro-click">ارتقا به نسخهٔ حرفه‌ای</button>
      </div>
    </aside>`;
  },

  renderMain() {
    const s = this.state;
    switch (s.screen) {
      case 'dashboard': return this.renderDashboard();
      case 'faq': return this.renderFaqPage();
      case 'docs': return this.renderDocsPage();
      case 'laws': return this.renderLawsPage();
      case 'edu': return this.renderEduPage();
      case 'account': return this.renderAccountPage();
      case 'support': return this.renderSupportPage();
      default: return '';
    }
  },

  // ============================================================ DASHBOARD
  renderDashboard() {
    return `
    <div class="dash-top fade-in">
      ${this.renderUploadCard()}
      ${this.renderEngageCard()}
    </div>
    <div class="dash-bottom fade-in">
      ${this.renderTopicsCard()}
      ${this.renderRecentsCard()}
    </div>`;
  },

  renderUploadCard() {
    const docs = [
      { name: 'قرارداد کاری.pdf', ago: '۲ روز پیش', ext: 'PDF', color: '#c0392b' },
      { name: 'فیش حقوقی فروردین.pdf', ago: '۵ روز پیش', ext: 'PDF', color: '#c0392b' },
      { name: 'حکم اخراج.jpg', ago: '۱۰ روز پیش', ext: 'JPG', color: '#2980b9' },
    ];
    const rows = docs.map(d => `
      <div class="doc-row">
        <div class="doc-row__badge" style="background:${d.color}">${d.ext}</div>
        <div style="flex:1;min-width:0">
          <div class="doc-row__name">${esc(d.name)}</div>
          <div class="doc-row__ago">${esc(d.ago)}</div>
        </div>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#b5bdcc" stroke-width="2"><circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/></svg>
      </div>`).join('');
    return `
    <section class="card card--pad upload-card">
      <div class="upload-card__head">
        <div class="upload-card__head-left">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1d3b8b" stroke-width="1.9"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5M12 3v12"/></svg>
          <h3>بارگذاری مدارک و مستندات</h3>
        </div>
        <span class="badge-disabled">غیرفعال در دمو</span>
      </div>
      <div class="upload-zone" data-action="upload-click">
        <div class="upload-zone__circle"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#9aa3b6" stroke-width="1.9"><rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div>
        <div class="upload-zone__title">بارگذاری فایل در نسخهٔ دمو غیرفعال است</div>
        <div class="upload-zone__hint">این قابلیت در نسخهٔ کامل فعال خواهد بود</div>
      </div>
      <div class="docs-row-head">
        <span class="docs-row-head__title">آخرین مدارک شما</span>
        <span class="link-sm" data-action="nav-soon">مشاهدهٔ همه</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:9px">${rows}</div>
    </section>`;
  },

  renderEngageCard() {
    const s = this.state;
    const ready = s.chat && s.chat.ready;
    const isTabChat = s.activeTab !== 'form';
    return `
    <section class="card engage-card">
      ${ready ? `
      <div class="ready-banner">
        <div class="ready-banner__text">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3a2a06" stroke-width="2.2"><path d="M20 6 9 17l-5-5"/></svg>
          سند حقوقی شما آماده شد
        </div>
        <button class="ready-banner__btn" data-action="to-result">مشاهده و دانلود ←</button>
      </div>` : ''}
      <div class="tab-row">
        <button class="tab-btn ${isTabChat ? 'tab-btn--active' : ''}" data-action="tab" data-tab="chat">${ICON_CHAT}گفتگو با دستیار هوشمند</button>
        <button class="tab-btn ${!isTabChat ? 'tab-btn--active' : ''}" data-action="tab" data-tab="form">${ICON_FORM}تکمیل مستقیم فرم</button>
      </div>
      ${isTabChat ? this.renderChatTab() : this.renderFormTab()}
    </section>`;
  },

  renderChatTab() {
    const s = this.state;
    const c = s.chat;
    if (!c) {
      return `<div class="chat-scroll" style="align-items:center;justify-content:center;color:#9aa3b6">در حال آماده‌سازی گفتگو…</div>`;
    }
    const msgs = c.messages.map(m => {
      const isA = m.role === 'a';
      return `
      <div class="msg-row fade-in ${isA ? 'msg-row--a' : 'msg-row--u'}">
        ${isA ? `<div class="msg-avatar">${ICON_SCALE_SMALL}</div>` : ''}
        <div class="msg-bubble ${isA ? 'msg-bubble--a' : 'msg-bubble--u'}">${nl2br(m.text)}</div>
      </div>`;
    }).join('');
    const typingHtml = s.chatLoading ? `
      <div class="typing-row">
        <div class="msg-avatar">${ICON_SCALE_SMALL}</div>
        <div class="typing-bubble">
          <span class="typing-dot"></span><span class="typing-dot" style="animation-delay:.15s"></span><span class="typing-dot" style="animation-delay:.3s"></span>
        </div>
      </div>` : '';

    const active = !!c.currentQuestion && !s.chatLoading && !c.ready;
    const q = c.currentQuestion;

    let inputArea = '';
    if (c.ready) {
      inputArea = `<button class="btn-gold" data-action="to-result">مشاهده و دانلود دادخواست ←</button>`;
    } else if (active && (q.type === 'text' || q.type === 'number')) {
      inputArea = `
      <div class="chat-text-row">
        <input id="chat-text-input" class="input" type="text" placeholder="${esc(q.ph || 'پیام خود را بنویسید…')}" data-keydown="submit-chat-text">
        <button class="send-btn" data-action="submit-chat-text">${ICON_SEND}</button>
      </div>`;
    } else if (active && q.type === 'chips') {
      const chips = q.opts.map(o => `<button class="chip-btn" data-action="chip" data-field="${esc(q.field)}" data-value="${esc(o.v)}">${esc(o.l)}</button>`).join('');
      inputArea = `<div class="chip-row">${chips}</div>`;
    } else if (active && q.type === 'multi') {
      const chips = q.opts.map(o => {
        const sel = s.chatPendingMulti.includes(String(o.v));
        return `<button class="multi-btn ${sel ? 'multi-btn--sel' : ''}" data-action="toggle-multi" data-value="${esc(o.v)}">${esc(o.l)}</button>`;
      }).join('');
      inputArea = `
      <div style="display:flex;flex-direction:column;gap:11px">
        <div class="chip-row">${chips}</div>
        <button class="multi-continue" data-action="submit-multi">ادامه ←</button>
      </div>`;
    } else if (s.chatLoading) {
      inputArea = '';
    }

    const showQuickFill = !c.ready;
    const quickFillHtml = showQuickFill ? `<button class="quickfill-btn" data-action="quick-fill">پر کردن سریع با دادهٔ نمونه (برای نمایش)</button>` : '';

    return `
    <div class="chat-online">
      <div class="chat-avatar">${ICON_SCALE_SMALL}</div>
      <div class="chat-online__text"><span class="dot-green"></span>دستیار آنلاین و آمادهٔ کمک است</div>
    </div>
    <div class="chat-scroll" id="chat-scroll">${msgs}${typingHtml}</div>
    <div class="chat-input-area">
      ${inputArea}
      ${quickFillHtml}
    </div>`;
  },

  renderFormTab() {
    const s = this.state;
    const f = s.form;
    const d = (s.chat && s.chat.data) || {};
    const hasPreview = toNum(d.salary) > 0 && (d.claims || []).length > 0;
    const previewTotal = hasPreview ? buildClaims(d).total : 0;

    const employerVal = s.formTouched.employer ? f.employer : (d.employer || '');
    const nameVal = s.formTouched.name ? f.name : (d.name || '');
    const amountVal = s.formTouched.amount ? f.amount : (hasPreview ? fa(previewTotal) : '');

    return `
    <div class="form-tab">
      <div class="form-hint">اگر اطلاعاتت رو از قبل می‌دونی، می‌تونی بدون گفتگو، مستقیم فرم زیر رو پر کنی و سندت رو بسازی.</div>
      <div class="form-grid">
        <div class="form-field">
          <label>نوع سند</label>
          <select id="form-doctype" data-bind="form.docType">
            ${(s.reference.docTypes.length ? s.reference.docTypes.map(d => d.t) : ['دادخواست مطالبهٔ حقوق','اعتراض به اخراج','شکایت‌نامهٔ تأمین اجتماعی','اظهارنامهٔ مطالباتی'])
              .map(t => `<option ${t === f.docType ? 'selected' : ''}>${esc(t)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>نام و نام خانوادگی</label>
          <input id="form-name" class="input" type="text" value="${esc(nameVal)}" placeholder="نام شما" data-bind="form.name" data-touch="name">
        </div>
      </div>
      <div class="form-grid" style="margin-top:14px">
        <div class="form-field">
          <label>نام کارفرما / شرکت</label>
          <input id="form-employer" class="input" type="text" value="${esc(employerVal)}" placeholder="نام کارفرما یا شرکت را وارد کنید" data-bind="form.employer" data-touch="employer">
        </div>
        <div class="form-field">
          <label>مبلغ مطالبه (تومان)</label>
          <input id="form-amount" class="input" type="text" value="${esc(amountVal)}" placeholder="مبلغ را وارد کنید" data-bind="form.amount" data-touch="amount">
        </div>
      </div>
      ${hasPreview
        ? `<div class="form-preview-hint">برآورد محاسبه‌شده بر پایهٔ قانون کار (از گفتگو)</div>`
        : `<div class="form-preview-hint form-preview-hint--empty">یا با تکمیل گفتگو، این مبلغ خودکار محاسبه می‌شود.</div>`}
      <div class="form-field" style="margin-top:14px">
        <label>توضیحات تکمیلی</label>
        <textarea id="form-notes" rows="3" placeholder="توضیحات خود را وارد کنید" data-bind="form.notes">${esc(f.notes)}</textarea>
      </div>
      <button class="btn-generate" data-action="generate-doc">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="m12 3 1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3z"/></svg>
        تولید سند حقوقی
      </button>
    </div>`;
  },

  renderTopicsCard() {
    const topicDefs = [
      { label: 'عدم پرداخت حقوق و مزایا', cat: 'pay', icon: ICON_TOPIC_PAY },
      { label: 'اخراج و فسخ قرارداد', cat: 'fire', icon: ICON_TOPIC_FIRE },
      { label: 'ساعت کار و اضافه‌کاری', cat: 'hours', icon: ICON_TOPIC_HOURS },
      { label: 'بیمه و تأمین اجتماعی', cat: 'insurance', icon: ICON_TOPIC_INSURANCE },
      { label: 'مرخصی و تعطیلات', cat: 'leave', icon: ICON_TOPIC_LEAVE },
    ];
    const cards = topicDefs.map(t => `
      <div class="topic-card" data-action="topic-click" data-cat="${esc(t.cat)}">
        <div class="topic-card__icon">${t.icon}</div>
        <div class="topic-card__label">${esc(t.label)}</div>
      </div>`).join('');
    return `
    <section class="card card--pad20">
      <div class="section-head"><div class="section-head__title">موضوعات پرکاربرد</div><span class="link-sm" data-action="nav-faq-all">مشاهده همه</span></div>
      <div class="topics-grid">${cards}</div>
    </section>`;
  },

  renderRecentsCard() {
    const recents = [
      { q: 'آیا کارفرما می‌تواند بدون دلیل من را اخراج کند؟', ago: '۲ ساعت پیش', cat: 'fire' },
      { q: 'در صورت عدم پرداخت حقوق چه اقدامی باید انجام دهم؟', ago: '۵ ساعت پیش', cat: 'pay' },
      { q: 'نحوهٔ محاسبهٔ اضافه‌کاری در قانون کار چگونه است؟', ago: '۱ روز پیش', cat: 'hours' },
    ];
    const rows = recents.map(r => `
      <div class="recent-item" data-action="recent-click" data-cat="${esc(r.cat)}" data-q="${esc(r.q)}">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#1d3b8b" stroke-width="1.8" style="flex:none;margin-top:2px"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>
        <div style="flex:1"><div class="recent-item__q">${esc(r.q)}</div><div class="recent-item__ago">${esc(r.ago)}</div></div>
      </div>`).join('');
    return `
    <section class="card card--pad20">
      <div class="section-head__title" style="margin-bottom:15px">آخرین سؤالات کاربران</div>
      <div style="display:flex;flex-direction:column;gap:13px">${rows}</div>
      <div class="view-all" data-action="nav-faq-all">مشاهده همه سوالات</div>
    </section>`;
  },

  // ============================================================ FAQ
  renderFaqPage() {
    const s = this.state;
    return `
    <div style="display:flex;flex-direction:column;gap:18px" class="fade-in">
      <div class="page-head"><h1>سوالات متداول</h1><p>پاسخ سریع به پرتکرارترین پرسش‌های حقوقی کارگران؛ اگر جواب سؤالت اینجا نبود، مستقیم از دستیار بپرس.</p></div>
      <div class="card faq-search-card">
        <div class="faq-search-box">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9aa3b6" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>
          <input id="faq-query" class="input" type="text" value="${esc(s.faqQuery)}" placeholder="جست‌وجو در سوالات متداول…">
        </div>
        <div class="faq-cats">${this.renderFaqCats()}</div>
      </div>
      <div id="faq-results">${this.renderFaqResultsInner()}</div>
      <div class="faq-cta">
        <div><div class="faq-cta__title">سؤالت پاسخ داده نشد؟</div><div class="faq-cta__desc">با دستیار هوشمند گفتگو کن یا مستقیم سندت رو بساز.</div></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn-gold-sm" data-action="nav-chat">گفتگو با دستیار</button>
          <button class="btn-ghost-light" data-action="nav-soon">تماس با کارشناس</button>
        </div>
      </div>
    </div>`;
  },
  renderFaqCats() {
    const s = this.state;
    return s.faq.categories.map(c => `
      <button class="faq-cat-btn ${s.faqCategory === c.key ? 'faq-cat-btn--active' : ''}" data-action="faq-cat" data-cat="${esc(c.key)}">${esc(c.label)}</button>
    `).join('');
  },
  filteredFaq() {
    const s = this.state;
    const q = (s.faqQuery || '').trim();
    return s.faq.items.filter(it => (s.faqCategory === 'all' || it.cat === s.faqCategory) && (!q || it.q.includes(q) || it.a.includes(q)));
  },
  renderFaqResultsInner() {
    const s = this.state;
    const items = this.filteredFaq();
    if (!items.length) {
      return `
      <div class="faq-empty">
        <div class="faq-empty__title">نتیجه‌ای پیدا نشد</div>
        <div class="faq-empty__desc">می‌تونی مستقیم سؤالت رو از دستیار هوشمند بپرسی.</div>
        <button class="btn-blue" data-action="nav-chat">گفتگو با دستیار هوشمند</button>
      </div>`;
    }
    return `<div class="faq-list">${items.map(it => {
      const open = !!s.faqOpen[it.id];
      return `
      <div class="faq-item">
        <div class="faq-item__head" data-action="toggle-faq" data-id="${esc(it.id)}">
          <div style="display:flex;flex-direction:column;gap:6px;min-width:0">
            <span class="faq-item__cat">${esc(it.catLabel)}</span>
            <div class="faq-item__q">${esc(it.q)}</div>
          </div>
          <svg class="faq-item__chevron ${open ? 'faq-item__chevron--open' : ''}" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#41506b" stroke-width="2.2"><path d="m6 9 6 6 6-6"/></svg>
        </div>
        <div class="faq-item__answer-wrap ${open ? 'faq-item__answer-wrap--open' : ''}"><div class="faq-item__answer">${esc(it.a)}</div></div>
      </div>`;
    }).join('')}</div>`;
  },
  refreshFaqResults() {
    const el = document.getElementById('faq-results');
    if (el) el.innerHTML = this.renderFaqResultsInner();
    const catsWrap = document.querySelector('.faq-cats');
    if (catsWrap) catsWrap.innerHTML = this.renderFaqCats();
  },

  // ============================================================ DOCS / LAWS / EDU
  renderDocsPage() {
    const s = this.state;
    const types = s.reference.docTypes;
    return `
    <div class="fade-in">
      <div class="page-head"><h1>نمونه اسناد</h1><p>یکی از انواع سند را انتخاب کن تا مستقیم تولیدش کنیم.</p></div>
      <div class="doctype-grid" style="margin-top:18px">
        ${types.map(dt => `
        <div class="doctype-card" data-action="use-doctype" data-title="${esc(dt.t)}">
          <div class="doctype-card__icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1d3b8b" stroke-width="1.9"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg></div>
          <div class="doctype-card__title">${esc(dt.t)}</div>
          <div class="doctype-card__desc">${esc(dt.d)}</div>
          <div class="doctype-card__cta">تولید این سند ←</div>
        </div>`).join('')}
      </div>
    </div>`;
  },
  renderLawsPage() {
    const s = this.state;
    return `
    <div class="fade-in">
      <div class="page-head"><h1>قوانین و مقررات کار</h1><p>مهم‌ترین مواد قانون کار که این دستیار از آن‌ها استفاده می‌کند.</p></div>
      <div style="display:flex;flex-direction:column;gap:11px;margin-top:18px">
        ${s.reference.laws.map(lw => `
        <div class="law-row">
          <span class="law-row__badge">${esc(lw.n)}</span>
          <div><div class="law-row__title">${esc(lw.t)}</div><div class="law-row__desc">${esc(lw.d)}</div></div>
        </div>`).join('')}
      </div>
    </div>`;
  },
  renderEduPage() {
    const s = this.state;
    return `
    <div class="fade-in">
      <div class="page-head"><h1>آموزش حقوق کار</h1><p>دوره‌های آموزشی کوتاه، به‌زودی در دسترس.</p></div>
      <div style="display:flex;flex-direction:column;gap:11px;margin-top:18px">
        ${s.reference.eduTopics.map(t => `
        <div class="edu-row">
          <div class="edu-row__icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#9aa3b6" stroke-width="2"><path d="M5 3l14 9-14 9V3z"/></svg></div>
          <div class="edu-row__title">${esc(t)}</div>
          <span class="badge-soon">به‌زودی</span>
        </div>`).join('')}
      </div>
    </div>`;
  },

  // ============================================================ ACCOUNT / SUPPORT
  renderAccountPage() {
    const s = this.state;
    const profileName = s.profilePhone ? formatPhone(s.profilePhone) : 'کاربر مهمان';
    return `
    <div class="fade-in">
      <div class="page-head" style="margin-bottom:18px"><h1>حساب کاربری</h1></div>
      <div class="account-card">
        <div class="account-card__head">
          <div class="account-card__avatar">ک</div>
          <div><div class="account-card__name">${esc(profileName)}</div><div class="account-card__sub">حساب کارگری</div></div>
        </div>
        <div class="account-row"><span>تاریخ عضویت</span><span>۱۴۰۵/۰۴/۱۰</span></div>
        <div class="account-row"><span>نوع حساب</span><span>رایگان (دمو)</span></div>
        <button class="btn-danger-outline" data-action="logout">خروج از حساب</button>
      </div>
    </div>`;
  },
  renderSupportPage() {
    return `
    <div class="fade-in">
      <div class="page-head" style="margin-bottom:18px"><h1>پشتیبانی</h1></div>
      <div class="support-card">
        <div class="support-card__lead">تیم پشتیبانی خانهٔ کارگر هر روز از ساعت ۸ تا ۲۰ پاسخگوی شماست.</div>
        <textarea id="support-text" rows="4" placeholder="پیام خود را بنویسید…"></textarea>
        <button class="btn-primary-md" data-action="send-support">ارسال پیام</button>
      </div>
    </div>`;
  },

  // ============================================================ RESULT (document)
  renderResult() {
    const doc = this.state.document;
    if (!doc) {
      return `<div style="max-width:1180px;margin:0 auto;padding:60px 26px;text-align:center;color:#6c7689">در حال آماده‌سازی سند…</div>`;
    }
    const itemsHtml = doc.docItems.map(it => `
      <div class="doc-table__row">
        <div><div class="doc-table__t">${esc(it.t)}</div><div class="doc-table__sub">${esc(it.sub)}</div></div>
        <div class="doc-table__amt">${esc(it.amtfa)}</div>
      </div>`).join('');
    const articlesHtml = doc.articles.map(a => `<div class="doc-article"><span class="doc-article__dot">•</span><span>${esc(a)}</span></div>`).join('');
    const narrative = doc.hasDetailedNarrative
      ? `ریاست محترم ادارهٔ تعاون، کار و رفاه اجتماعی؛ احتراماً اینجانب <strong>${esc(doc.docName)}</strong> به مدت حدود <strong>${esc(doc.docYears)} سال</strong> در واحد «${esc(doc.docEmployer)}» با قرارداد ${esc(doc.docContract)} مشغول به کار بوده‌ام و آخرین مزد ماهانهٔ اینجانب مبلغ <strong>${esc(doc.docSalaryFa)}</strong> بوده است. متأسفانه کارفرما تا کنون از پرداخت حقوق و مزایای قانونی ذیل خودداری نموده است. لذا مستند به مواد قانون کار، رسیدگی و صدور رأی مبنی بر محکومیت خوانده به پرداخت مطالبات زیر مورد استدعاست.`
      : `ریاست محترم ادارهٔ تعاون، کار و رفاه اجتماعی؛ احتراماً اینجانب <strong>${esc(doc.docName)}</strong> از کارفرمای خود «${esc(doc.docEmployer)}» به دلیل عدم پرداخت مطالبات قانونی متحمل خسارت شده‌ام. لذا مستند به قانون کار، رسیدگی و صدور رأی مبنی بر محکومیت خوانده به پرداخت مطالبات زیر مورد استدعاست.`;

    return `
    <div class="result-wrap fade-in">
      <div class="result-head">
        <div class="result-head__left">
          <button class="back-btn" data-action="back"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg></button>
          <div><h1>سند شما آماده است</h1><p>بازبینی کن، در صورت نیاز ویرایش کن و فایل رسمی رو بگیر.</p></div>
        </div>
        <div class="result-actions">
          <button class="btn-outline" data-action="to-edit">ویرایش پاسخ‌ها</button>
          <button class="btn-outline" data-action="send-expert">ارسال به کارشناس</button>
          <button class="btn-outline" data-action="print-doc">چاپ</button>
          <button class="btn-download" data-action="download-doc">دانلود PDF</button>
        </div>
      </div>
      <div class="result-grid">
        <div class="doc-paper">
          <div class="doc-paper__bismillah">بسمه تعالی</div>
          <div class="doc-paper__title">${esc(doc.docTitle)}<br>ادارهٔ تعاون، کار و رفاه اجتماعی</div>
          <div class="doc-paper__rule"></div>
          <div class="doc-paper__meta"><span>تاریخ تنظیم: ۱۴۰۵/۰۳/۳۱</span><span>شمارهٔ پرونده: (پس از ثبت تخصیص می‌یابد)</span></div>
          <div class="doc-paper__parties">
            <div><strong>خواهان (شاکی):</strong> ${esc(doc.docName)} — کارگر</div>
            <div><strong>خوانده (طرف شکایت):</strong> ${esc(doc.docEmployer)} — کارفرما</div>
            <div><strong>موضوع:</strong> مطالبهٔ ${esc(doc.claimsList)}</div>
          </div>
          <div class="doc-paper__h2">شرح دادخواست</div>
          <p>${narrative}</p>
          <div class="doc-paper__h2 doc-paper__h2--spaced">جدول مطالبات</div>
          <div class="doc-table">
            ${itemsHtml}
            <div class="doc-table__total"><div class="doc-table__total-label">جمع کل مطالبات</div><div class="doc-table__total-amt">${esc(doc.docTotalFa)}</div></div>
          </div>
          <div class="doc-paper__h2 doc-paper__h2--spaced">مستندات قانونی</div>
          <div class="doc-articles">${articlesHtml}</div>
          <div class="doc-paper__h2" style="margin:22px 0 8px">خواستهٔ نهایی</div>
          <p>با عنایت به مراتب فوق، صدور حکم به محکومیت خوانده به پرداخت مجموع مبلغ <strong>${esc(doc.docTotalFa)}</strong> به انضمام خسارات و حقوق قانونی متعلقه، از آن مرجع محترم مورد استدعاست.</p>
          <div class="doc-paper__sign"><div>امضای خواهان: <strong>${esc(doc.docName)}</strong></div><div class="doc-paper__sign-date">تاریخ و امضا: ......................</div></div>
        </div>
        <div class="result-side">
          <div class="note-card"><div class="note-card__title">نکتهٔ مهم دربارهٔ مهلت</div><div class="note-card__text">هرچه زودتر دادخواست رو ثبت کنی، حقت بهتر حفظ می‌شه. پروندهٔ مطالبات در هیأت تشخیص ادارهٔ کار رسیدگی می‌شود.</div></div>
          <div class="attach-card">
            <div class="attach-card__title">مدارک پیشنهادی برای پیوست</div>
            <div style="display:flex;flex-direction:column;gap:8px">
              <div class="attach-item"><span class="attach-item__check">✓</span>قرارداد کار یا مدرک رابطهٔ کاری</div>
              <div class="attach-item"><span class="attach-item__check">✓</span>فیش حقوقی یا سابقهٔ بیمه</div>
              <div class="attach-item"><span class="attach-item__check">✓</span>هرگونه مکاتبه، پیامک یا شاهد</div>
            </div>
          </div>
          <div class="disclaimer-card">این پیش‌نویس به‌صورت خودکار توسط دستیار تهیه شده و جایگزین مشاورهٔ حقوقی نیست. پیش از ثبت، با کارشناس خانهٔ کارگر بررسی کن.</div>
        </div>
      </div>
    </div>`;
  },

  // ============================================================ event wiring
  bindGlobalEvents() {
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      e.preventDefault();
      this.handleAction(el.dataset.action, el.dataset);
    });

    document.addEventListener('keydown', (e) => {
      const el = e.target.closest('[data-keydown]');
      if (!el || e.key !== 'Enter') return;
      e.preventDefault();
      this.handleAction(el.dataset.keydown, el.dataset);
    });

    document.addEventListener('input', (e) => {
      const el = e.target;
      if (el.id === 'faq-query') {
        this.state.faqQuery = el.value;
        this.refreshFaqResults();
        return;
      }
      if (el.dataset && el.dataset.bind) {
        this.setBind(el.dataset.bind, el.value);
        if (el.dataset.touch) this.state.formTouched[el.dataset.touch] = true;
      }
    });

    document.addEventListener('change', (e) => {
      const el = e.target;
      if (el.tagName === 'SELECT' && el.dataset && el.dataset.bind) {
        this.setBind(el.dataset.bind, el.value);
      }
    });
  },

  setBind(path, value) {
    const parts = path.split('.');
    let obj = this.state;
    for (let i = 0; i < parts.length - 1; i++) obj = obj[parts[i]];
    obj[parts[parts.length - 1]] = value;
  },

  handleAction(action, ds) {
    switch (action) {
      case 'nav-soon': this.showToast('این بخش در نسخهٔ دمو فعال نیست'); break;
      case 'submit-phone': this.submitPhone(); break;
      case 'submit-code': this.submitCode(); break;
      case 'quick-login': this.quickLogin(); break;
      case 'edit-phone': this.editPhone(); break;
      case 'resend-code': this.resendCode(); break;
      case 'nav': this.navTo(ds.screen); break;
      case 'nav-chat': this.navChat(); break;
      case 'nav-faq-all': this.navFaq(); break;
      case 'tab': this.setTab(ds.tab); break;
      case 'upload-click': this.showToast('بارگذاری فایل در نسخهٔ دمو غیرفعال است'); break;
      case 'pro-click': this.showToast('ارتقا به نسخهٔ حرفه‌ای (نمونهٔ دمو)'); break;
      case 'logout': this.logout(); break;
      case 'send-support': this.sendSupport(); break;
      case 'chip': this.answerChip(ds.field, ds.value); break;
      case 'toggle-multi': this.toggleMulti(ds.value); break;
      case 'submit-multi': this.submitMulti(); break;
      case 'submit-chat-text': this.submitChatText(); break;
      case 'quick-fill': this.quickFillChat(); break;
      case 'to-result': this.goToResult(); break;
      case 'generate-doc': this.goToResult(); break;
      case 'back': this.state.screen = 'dashboard'; this.render(); window.scrollTo(0, 0); break;
      case 'to-edit': this.toEdit(); break;
      case 'send-expert': this.sendExpert(); break;
      case 'print-doc': window.print(); break;
      case 'download-doc': window.print(); break;
      case 'toggle-faq': this.toggleFaq(ds.id); break;
      case 'faq-cat': this.setFaqCategory(ds.cat); break;
      case 'topic-click': this.navFaq(ds.cat); break;
      case 'recent-click': this.navFaq(ds.cat, ds.q); break;
      case 'use-doctype': this.useDocType(ds.title); break;
    }
  },

  // -------------------------------------------------------------- navigation
  navTo(screen) {
    this.state.screen = screen;
    this.render();
    window.scrollTo(0, 0);
    if (['docs', 'laws', 'edu'].includes(screen) && !this.state.reference.loaded) {
      this.loadReference();
    }
  },
  navChat() {
    this.state.screen = 'dashboard';
    this.state.activeTab = 'chat';
    this.render();
    window.scrollTo(0, 0);
    this.focusSoon('chat-text-input');
  },
  navForm() {
    this.state.screen = 'dashboard';
    this.state.activeTab = 'form';
    this.render();
    window.scrollTo(0, 0);
    this.focusSoon('form-name');
  },
  navFaq(cat, query) {
    this.state.screen = 'faq';
    this.state.faqCategory = cat || 'all';
    this.state.faqQuery = query || '';
    this.state.faqOpen = {};
    if (query) {
      const m = this.state.faq.items.find(x => x.q === query);
      if (m) this.state.faqOpen[m.id] = true;
    }
    this.render();
    window.scrollTo(0, 0);
    if (!this.state.faq.loaded) this.loadFaq(query);
  },
  setTab(tab) {
    this.state.activeTab = tab;
    this.render();
    if (tab === 'chat') this.focusSoon('chat-text-input'); else this.focusSoon('form-name');
  },
  useDocType(title) {
    this.state.form.docType = title;
    this.navForm();
  },

  // -------------------------------------------------------------- data loading
  async loadFaq(autoOpenQuery) {
    try {
      const res = await apiGet('faq.php');
      this.state.faq.categories = res.categories;
      this.state.faq.items = res.items;
      this.state.faq.loaded = true;
      if (autoOpenQuery) {
        const m = this.state.faq.items.find(x => x.q === autoOpenQuery);
        if (m) this.state.faqOpen[m.id] = true;
      }
      if (this.state.screen === 'faq') this.render();
    } catch (e) { /* non-critical */ }
  },
  async loadReference() {
    try {
      const res = await apiGet('reference.php');
      this.state.reference.laws = res.laws;
      this.state.reference.docTypes = res.docTypes;
      this.state.reference.eduTopics = res.eduTopics;
      this.state.reference.loaded = true;
      if (['docs', 'laws', 'edu', 'dashboard'].includes(this.state.screen)) this.render();
    } catch (e) { /* non-critical */ }
  },
  async bootDashboardData() {
    this.loadFaq();
    this.loadReference();
    await this.initChat();
  },

  // -------------------------------------------------------------- chat (AvalAI-backed)
  async initChat() {
    this.state.chatLoading = true;
    this.render();
    try {
      const res = await apiPost('chat.php', { action: 'init' });
      this.applyChatResult(res);
    } catch (e) {
      this.showToast(e.message || 'خطا در اتصال به دستیار هوشمند');
    } finally {
      this.state.chatLoading = false;
      this.render();
    }
  },
  applyChatResult(res) {
    this.state.chat = {
      caseId: res.caseId, messages: res.messages, step: res.step, ready: res.ready,
      data: res.data, currentQuestion: res.currentQuestion,
      visibleTotal: res.visibleTotal, answeredCount: res.answeredCount,
    };
    if (res.form) {
      const f = this.state.form, t = this.state.formTouched;
      if (!t.name && res.form.name) f.name = res.form.name;
      if (!t.employer && res.form.employer) f.employer = res.form.employer;
      if (!t.amount && res.form.amount) f.amount = res.form.amount;
      if (res.form.docType) f.docType = res.form.docType;
      if (res.form.notes) f.notes = res.form.notes;
    }
  },
  async sendAnswer(field, value) {
    this.state.chatLoading = true;
    this.render();
    try {
      const res = await apiPost('chat.php', { action: 'answer', field, value });
      this.applyChatResult(res);
    } catch (e) {
      this.showToast(e.message || 'خطا در ارسال پاسخ. دوباره تلاش کن');
    } finally {
      this.state.chatLoading = false;
      this.render();
    }
  },
  submitChatText() {
    const el = document.getElementById('chat-text-input');
    if (!el || !this.state.chat || !this.state.chat.currentQuestion) return;
    const q = this.state.chat.currentQuestion;
    const raw = el.value.trim();
    if (!raw) return;
    if (q.type === 'number' && !toNum(raw)) return;
    el.value = '';
    this.sendAnswer(q.field, raw);
  },
  answerChip(field, value) {
    if (this.state.chatLoading) return;
    this.sendAnswer(field, value);
  },
  toggleMulti(value) {
    const arr = this.state.chatPendingMulti;
    const i = arr.indexOf(value);
    if (i >= 0) arr.splice(i, 1); else arr.push(value);
    this.render();
  },
  submitMulti() {
    if (!this.state.chatPendingMulti.length || !this.state.chat || !this.state.chat.currentQuestion) return;
    const field = this.state.chat.currentQuestion.field;
    const values = this.state.chatPendingMulti.slice();
    this.state.chatPendingMulti = [];
    this.sendAnswer(field, values);
  },
  quickFillChat() {
    if (this.state.chatLoading) return;
    this.sendAnswerQuickFill();
  },
  async sendAnswerQuickFill() {
    this.state.chatLoading = true;
    this.render();
    try {
      const res = await apiPost('chat.php', { action: 'quick_fill' });
      this.applyChatResult(res);
    } catch (e) {
      this.showToast(e.message || 'خطا در پر کردن دادهٔ نمونه');
    } finally {
      this.state.chatLoading = false;
      this.render();
    }
  },

  // -------------------------------------------------------------- document / result
  async goToResult() {
    if (this.state.documentLoading) return;
    this.state.documentLoading = true;
    try {
      const t = this.state.formTouched, f = this.state.form;
      const body = {
        docType: f.docType,
        name: t.name ? f.name : '',
        employer: t.employer ? f.employer : '',
        amount: t.amount ? f.amount : '',
        notes: f.notes,
      };
      const res = await apiPost('document.php', body);
      this.state.document = res.document;
      this.state.screen = 'result';
      this.render();
      window.scrollTo(0, 0);
    } catch (e) {
      this.showToast(e.message || 'برای ساخت سند، «نام» و «مبلغ مطالبه» را وارد کن یا با دستیار گفتگو کن');
      const hasChatName = this.state.chat && this.state.chat.data && this.state.chat.data.name;
      if (!hasChatName) {
        this.state.activeTab = 'form';
        this.render();
        this.focusSoon('form-name');
      }
    } finally {
      this.state.documentLoading = false;
    }
  },
  toEdit() {
    this.state.screen = 'dashboard';
    this.state.activeTab = 'chat';
    this.render();
    window.scrollTo(0, 0);
    this.focusSoon('chat-text-input');
  },
  async sendExpert() {
    const doc = this.state.document;
    const msg = doc
      ? `درخواست ارسال سند به کارشناس برای بررسی — نوع سند: ${doc.docTitle}، مبلغ کل: ${doc.docTotalFa}`
      : 'درخواست ارسال سند به کارشناس برای بررسی';
    try {
      await apiPost('support.php', { message: msg });
      this.showToast('سند برای بررسی به کارشناس خانهٔ کارگر ارسال شد ✓');
    } catch (e) {
      this.showToast('ارسال درخواست ناموفق بود، دوباره تلاش کن');
    }
  },

  // -------------------------------------------------------------- support / faq interactions
  async sendSupport() {
    const el = document.getElementById('support-text');
    const msg = el ? el.value.trim() : '';
    if (!msg) { this.showToast('لطفاً پیام خود را بنویس'); return; }
    try {
      await apiPost('support.php', { message: msg });
      if (el) el.value = '';
      this.showToast('پیام شما برای تیم پشتیبانی ارسال شد ✓');
    } catch (e) {
      this.showToast('ارسال پیام ناموفق بود، دوباره تلاش کن');
    }
  },
  toggleFaq(id) {
    this.state.faqOpen[id] = !this.state.faqOpen[id];
    this.refreshFaqResults();
  },
  setFaqCategory(key) {
    this.state.faqCategory = key;
    this.refreshFaqResults();
  },
};

// ---------------------------------------------------------------- deterministic claim calc (client-side preview mirror of ClaimsCalculator.php)
function buildClaims(d) {
  const salary = toNum(d.salary), years = Number(d.years) || 0, um = Number(d.unpaidMonths) || 0;
  const daily = Math.round(salary / 30), hourly = Math.round(salary / 192);
  const c = d.claims || []; const items = [];
  if (c.includes('sanavat')) items.push({ amt: Math.round(salary * years) });
  if (c.includes('eidi')) items.push({ amt: Math.round(salary * 2) });
  if (c.includes('morakhasi')) items.push({ amt: Math.round(daily * 9) });
  if (c.includes('ezafe')) items.push({ amt: Math.round(hourly * 1.4 * 80) });
  if (c.includes('maoq')) items.push({ amt: Math.round(salary * um) });
  return { items, total: items.reduce((a, b) => a + b.amt, 0) };
}

// ---------------------------------------------------------------- icons
const ICON_SCALE_GOLD = `<svg viewBox="0 0 64 64" width="36" height="36" fill="none"><path d="M32 7 L53 14 V31 C53 44 44 53 32 57 C20 53 11 44 11 31 V14 Z" stroke="#e6b450" stroke-width="2.6"/><line x1="32" y1="20" x2="32" y2="44" stroke="#e6b450" stroke-width="2.2"/><line x1="20" y1="26" x2="44" y2="26" stroke="#e6b450" stroke-width="2.2"/><path d="M20 26 L15.5 35 H24.5 Z" stroke="#e6b450" stroke-width="1.6"/><path d="M44 26 L39.5 35 H48.5 Z" stroke="#e6b450" stroke-width="1.6"/><line x1="25" y1="45.5" x2="39" y2="45.5" stroke="#e6b450" stroke-width="2"/></svg>`;
const ICON_SCALE_SMALL = `<svg viewBox="0 0 64 64" width="19" height="19" fill="none"><path d="M32 7 L53 14 V31 C53 44 44 53 32 57 C20 53 11 44 11 31 V14 Z" stroke="#e6b450" stroke-width="3"/><line x1="32" y1="20" x2="32" y2="44" stroke="#e6b450" stroke-width="2.5"/><line x1="20" y1="26" x2="44" y2="26" stroke="#e6b450" stroke-width="2.5"/></svg>`;
const ICON_GRID = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>`;
const ICON_CHAT = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.6-.8L3 21l1.9-5.7A8.38 8.38 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3 8.38 8.38 0 0 1 21 11.5z"/></svg>`;
const ICON_HELP = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>`;
const ICON_DOC = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/></svg>`;
const ICON_BOOK = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`;
const ICON_GRAD = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c0 1 2.7 2.5 6 2.5s6-1.5 6-2.5v-5"/></svg>`;
const ICON_USER = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/></svg>`;
const ICON_SUPPORT = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>`;
const ICON_FORM = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 13h6M9 17h6"/></svg>`;
const ICON_SEND = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" style="transform:scaleX(-1)"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>`;
const ICON_TOPIC_PAY = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1d3b8b" stroke-width="1.8"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`;
const ICON_TOPIC_FIRE = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1d3b8b" stroke-width="1.8"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>`;
const ICON_TOPIC_HOURS = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1d3b8b" stroke-width="1.8"><path d="M12 6v6l4 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z"/></svg>`;
const ICON_TOPIC_INSURANCE = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1d3b8b" stroke-width="1.8"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`;
const ICON_TOPIC_LEAVE = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1d3b8b" stroke-width="1.8"><path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/></svg>`;

document.addEventListener('DOMContentLoaded', () => App.init());
