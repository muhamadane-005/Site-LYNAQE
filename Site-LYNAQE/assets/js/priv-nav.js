/* ═══════════════════════════════════════════════════════════════════════════
   NAVIGATION DES ESPACES PRIVÉS — menu latéral à bouton hamburger (petits écrans)
   Composant commun à : Administration / Professeur / Super Admin (#adm-dash), ASCA privé, Espace élève.
   Il ne fait QUE présenter le menu existant autrement : les entrées, leurs libellés, leurs clics et les contrôles d'autorisation restent
   ceux de chaque espace (rien n'est ajouté, supprimé ni réattribué ici). Au-dessus de 900 px, la navigation d'origine est inchangée.
═══════════════════════════════════════════════════════════════════════════ */
(function () {
  var BP = '(max-width: 900px)';
  var mq = window.matchMedia ? window.matchMedia(BP) : { matches: false };
  var inst = {};   // une instance par espace (clé) ; remonter la même clé remplace l'ancienne (ASCA se redessine à chaque page)
  var seq = 0;

  function mobile() { return !!mq.matches; }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }
  function text(n) { return (n && n.textContent || '').replace(/\s+/g, ' ').trim(); }

  function setLock() {
    var any = Object.keys(inst).some(function (k) { return inst[k].isOpen(); }) && mobile();
    document.body.classList.toggle('pn-lock', any);
  }

  /**
   * o.key     identifiant de l'espace
   * o.root    élément qui reçoit la classe « pn-open »
   * o.bar     élément où insérer le bouton hamburger (en premier)
   * o.panel   le menu lui-même (devient le tiroir sur petit écran)
   * o.item    sélecteur des entrées cliquables du menu
   * o.label   libellé affiché dans l'en-tête du tiroir
   */
  function mount(o) {
    if (inst[o.key]) inst[o.key].destroy();
    var id = o.panel.id || (o.panel.id = 'pn-panel-' + o.key + '-' + (++seq));
    var toggle = el('button', 'pn-toggle', '<span class="pn-bars" aria-hidden="true"><i></i><i></i><i></i></span><span class="pn-txt">Menu</span><span class="pn-cur" aria-hidden="true"></span>');
    toggle.type = 'button'; toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-controls', id); toggle.setAttribute('aria-label', 'Ouvrir le menu de navigation');
    o.bar.insertBefore(toggle, o.bar.firstChild);
    var backdrop = el('div', 'pn-backdrop'); backdrop.setAttribute('aria-hidden', 'true'); o.root.appendChild(backdrop);
    var head = el('div', 'pn-head', '<span class="pn-head-t"><i class="fas fa-bars" aria-hidden="true"></i> ' + (o.label || 'Navigation') + '</span>');
    var close = el('button', 'pn-close', '<i class="fas fa-xmark" aria-hidden="true"></i>'); close.type = 'button'; close.setAttribute('aria-label', 'Fermer le menu');
    head.appendChild(close); o.panel.insertBefore(head, o.panel.firstChild);
    o.root.classList.add('pn-root'); o.panel.classList.add('pn-panel');

    function items() { return Array.prototype.slice.call(o.panel.querySelectorAll(o.item)); }
    function isOpen() { return o.root.classList.contains('pn-open'); }
    function setOpen(open, refocus) {
      open = !!open && mobile();
      o.root.classList.toggle('pn-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? 'Fermer le menu de navigation' : 'Ouvrir le menu de navigation');
      setLock();
      if (open) { var a = o.panel.querySelector(o.item + '.active, ' + o.item + '[aria-current]') || items()[0]; if (a) setTimeout(function () { try { a.focus({ preventScroll: true }); } catch (e) { /* élément retiré */ } }, 40); }
      else if (refocus) toggle.focus();
    }
    function syncCur() {
      var a = o.panel.querySelector(o.item + '.active, ' + o.item + '[aria-current]');
      toggle.querySelector('.pn-cur').textContent = a ? text(a).replace(/\s*bientôt$/i, '') : '';
    }
    /* Entrées sans clavier (div cliquables) : les rendre atteignables et activables au clavier — le clic reste celui d'origine */
    function prepare() {
      items().forEach(function (it) {
        if (it.tagName !== 'A' && it.tagName !== 'BUTTON') { if (!it.hasAttribute('tabindex')) it.tabIndex = 0; if (!it.hasAttribute('role')) it.setAttribute('role', 'button'); }
        if (it.classList.contains('active')) it.setAttribute('aria-current', 'true'); else if (it.getAttribute('aria-current') === 'true') it.removeAttribute('aria-current');
      });
    }

    var onToggle = function () { setOpen(!isOpen()); };
    var onClose = function () { setOpen(false, true); };
    toggle.addEventListener('click', onToggle); close.addEventListener('click', onClose); backdrop.addEventListener('click', onClose);
    var onPanelClick = function (e) {
      var it = e.target.closest(o.item + ', .sb-logout, .en-logout, .asca-logout');
      if (it && isOpen()) setOpen(false);   // fermeture automatique après le choix d'un panneau
    };
    o.panel.addEventListener('click', onPanelClick);
    var onPanelKey = function (e) {
      var list = items(), it = e.target.closest(o.item), i = list.indexOf(it);
      if (it && (e.key === 'Enter' || e.key === ' ') && it.tagName !== 'A' && it.tagName !== 'BUTTON') { e.preventDefault(); it.click(); return; }
      if (it && mobile() && isOpen()) {
        if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length].focus(); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); return; }
        if (e.key === 'Home') { e.preventDefault(); list[0].focus(); return; }
        if (e.key === 'End') { e.preventDefault(); list[list.length - 1].focus(); return; }
      }
      if (e.key === 'Tab' && isOpen() && mobile()) {   // piège de focus dans le tiroir ouvert
        var f = Array.prototype.slice.call(o.panel.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])')).filter(function (n) { return n.offsetParent !== null; });
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    o.panel.addEventListener('keydown', onPanelKey);
    var obs = new MutationObserver(function () { prepare(); syncCur(); });
    obs.observe(o.panel, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    prepare(); syncCur();

    var api = {
      isOpen: isOpen, close: function () { setOpen(false); }, open: function () { setOpen(true); }, toggle: toggle, panel: o.panel,
      destroy: function () {
        obs.disconnect(); toggle.remove(); backdrop.remove(); head.remove();
        o.panel.removeEventListener('click', onPanelClick); o.panel.removeEventListener('keydown', onPanelKey);
        o.root.classList.remove('pn-open', 'pn-root'); o.panel.classList.remove('pn-panel'); delete inst[o.key]; setLock();
      }
    };
    inst[o.key] = api;
    return api;
  }

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    Object.keys(inst).forEach(function (k) { var i = inst[k]; if (i.isOpen()) { i.close(); i.toggle.focus(); } });
  });
  var onBp = function () { Object.keys(inst).forEach(function (k) { inst[k].close(); }); setLock(); };   // changement de largeur : le tiroir se referme, la navigation s'adapte seule
  if (mq.addEventListener) mq.addEventListener('change', onBp); else if (mq.addListener) mq.addListener(onBp);

  window.PrivNav = { mount: mount, unmount: function (k) { if (inst[k]) inst[k].destroy(); }, isMobile: mobile, closeAll: onBp };

  /* ── Montage des espaces dont le menu est dans la page d'origine (Administration/Professeur, Espace élève) ── */
  function init() {
    var dash = document.getElementById('adm-dash');
    if (dash) mount({ key: 'adm', root: dash, bar: dash.querySelector('.adm-header'), panel: dash.querySelector('.adm-sidebar'), item: '.sb-link', label: 'Navigation' });
    var en = document.getElementById('eleve-nav'), enMenu = document.getElementById('en-menu');
    if (en && enMenu) mount({ key: 'eleve', root: en, bar: en, panel: enMenu, item: '.en-item', label: 'Mon espace' });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
