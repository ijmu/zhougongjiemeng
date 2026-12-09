/* dream-nav.js · 长尾页渐进增强：搜索入口、吉凶筛选、目录高亮、回顶部
 * 无 JS 时页面仍完整可读（筛选按钮只是增强，列表默认全量展示）。 */
(function () {
  'use strict';

  /* 搜索：输入梦象词 → 首页在线解梦（?q=梦见X 自动出结果） */
  function goSearch(input) {
    var v = (input.value || '').trim();
    if (!v) { input.focus(); return; }
    var q = v.indexOf('梦见') === 0 || v.length > 12 ? v : '梦见' + v;
    location.href = '/?q=' + encodeURIComponent(q);
  }
  document.querySelectorAll('[data-dream-search]').forEach(function (input) {
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); goSearch(input); }
    });
    var btn = input.parentElement && input.parentElement.querySelector('[data-dream-search-go]');
    if (btn) btn.addEventListener('click', function () { goSearch(input); });
  });

  /* 分类页吉凶筛选：切换分组显隐 */
  var filterBtns = document.querySelectorAll('[data-grade-filter]');
  if (filterBtns.length) {
    filterBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        filterBtns.forEach(function (b) { b.classList.toggle('on', b === btn); });
        var key = btn.getAttribute('data-grade-filter');
        document.querySelectorAll('[data-grade-group]').forEach(function (g) {
          var show = key === 'all' || g.getAttribute('data-grade-group') === key;
          g.hidden = !show;
          var h = document.getElementById('grade-' + g.getAttribute('data-grade-group'));
          if (h) h.hidden = !show;
        });
      });
    });
  }

  /* 目录高亮：滚动到哪一节，目录对应项点亮 */
  var tocLinks = document.querySelectorAll('.toc a[href^="#"]');
  if (tocLinks.length && 'IntersectionObserver' in window) {
    var byId = {};
    tocLinks.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          tocLinks.forEach(function (a) { a.classList.remove('on'); });
          var a = byId[en.target.id];
          if (a) a.classList.add('on');
        }
      });
    }, { rootMargin: '-70px 0px -60% 0px' });
    Object.keys(byId).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) io.observe(el);
    });
  }

  /* 回到顶部：滚过一屏后出现 */
  var toTop = document.querySelector('.to-top');
  if (toTop) {
    var onScroll = function () { toTop.classList.toggle('show', window.scrollY > 600); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
})();
