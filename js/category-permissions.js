/* GarageFlow v16.32 — complete category catalog and explicit future-all access. */
(function () {
  'use strict';
  const policy = GarageCategoryAccess;
  const actionLabels = { stockIn: 'Stok Giriş', stockOut: 'Stok Çıkış / Rezerve', addToOrderPool: 'Sipariş Havuzuna At', themeSettings: 'Tema Ayarları' };
  const selectedKeys = user => policy.keys(user);
  const isAll = user => user.permissions?.allCategories === true;
  const identity = user => migrationPermissionCacheKey(user);
  const h = value => escapeHtml(String(value == null ? '' : value));

  allKnownCategories = function () {
    const assigned = readStaffList().flatMap(user => user.allowedCategories || []);
    const values = state.userPermissionCatalogReady
      ? [...(state.userPermissionCatalogRows || []).map(row=>row.label), ...assigned]
      : [...(state.operationCategories || []), ...assigned];
    return policy.cleanList(values).sort((a,b)=>a.localeCompare(b,'tr'));
  };
  canAccessCategory = function (category) { return policy.can(currentStaff(), category); };

  function showCatalogStatus() {
    const box = document.getElementById('userCategoryCatalogStatus');
    const save = document.getElementById('saveCategoryPermissionsBtn');
    if (save) save.disabled = !state.userPermissionCatalogReady;
    if (!box) return;
    if (!state.userPermissionCatalogReady) {
      box.textContent = state.userPermissionCatalogError || 'Tam kategori listesi kontrol ediliyor…';
      return;
    }
    const data = state.userPermissionCatalog;
    const variants = data.categories.filter(row=>row.variants?.length>1);
    box.innerHTML = `<p><strong>${Number(data.category_count)} kategori · ${Number(data.product_count)} ürün kaydı</strong></p>
      <p class="muted">${Number(data.variant_group_count)} kategoride büyük/küçük harf veya boşluk farkı aynı izinle eşleşir. Türkçe harfleri farklı kategoriler ayrı listelenir.</p>
      ${variants.length ? `<details><summary>Yazım farklarını gör (${variants.length})</summary>${variants.map(row=>`<div class="muted"><strong>${h(row.label)}</strong>: ${row.variants.map(h).join(' · ')}</div>`).join('')}</details>` : ''}
      ${data.uncategorized_product_count ? `<p class="muted">Kategori adı boş ${Number(data.uncategorized_product_count)} ürün kaydı var; bunları tüm kategori erişimi olan hesap görebilir.</p>` : ''}
      ${data.unmatched_assignments?.length ? `<p class="muted">İzinlerde kayıtlı, aktif ürünü bulunmayan ${data.unmatched_assignments.length} kategori kaydı korunuyor.</p>` : ''}`;
  }

  window.loadUserPermissionCategorySources = async function () {
    state.userPermissionCatalogReady = false;
    state.userPermissionCatalogError = '';
    showCatalogStatus();
    try {
      const result = await apiFetch('/api/category-permissions/catalog');
      if (result.schema_version !== 1 || result.complete !== true || !Array.isArray(result.categories)) {
        throw new Error('Kategori listesi tam doğrulanamadı. Yönetici güncellemeyi tamamlamalı.');
      }
      state.userPermissionCatalog = result;
      state.userPermissionCatalogRows = result.categories;
      state.userPermissionCatalogReady = true;
      showCatalogStatus();
      return allKnownCategories();
    } catch (error) {
      state.userPermissionCatalogError = error.status === 404
        ? 'Kategori izin güncellemesi önce VDS’ye kurulmalı.'
        : error.message || 'Tam kategori listesi alınamadı. İzinler kaydedilemez.';
      showCatalogStatus();
      throw error;
    }
  };

  function cardSummary(card) {
    const node = card.querySelector('[data-category-summary]');
    if (node) node.textContent = card.dataset.allCategories === 'true'
      ? 'Tüm kategoriler — sonradan eklenenler dahil'
      : `${card.querySelectorAll('[data-user-category]:checked').length} kategori seçili`;
  }

  function changeMode(card, all, selection) {
    const boxes = [...card.querySelectorAll('[data-user-category]')];
    if (all && card.dataset.allCategories !== 'true') {
      card.dataset.selectedCategories = JSON.stringify(boxes.filter(node=>node.checked).map(node=>policy.key(node.value)));
    }
    let previous = [];
    try { previous = JSON.parse(card.dataset.selectedCategories || '[]'); } catch (_) {}
    const ready = state.userPermissionCatalogReady === true;
    boxes.forEach(node=>{
      node.checked = all || selection === 'snapshot' || (selection !== 'clear' && previous.includes(policy.key(node.value)));
      node.disabled = all || !ready;
    });
    card.dataset.allCategories = String(all);
    const toggle = card.querySelector('[data-user-all-categories]');
    if (toggle) toggle.checked = all;
    cardSummary(card);
  }

  renderUserCategoryPermissions = function () {
    const box = document.getElementById('userCategoryPermissionEditor');
    if (!box) return;
    if (currentStaff().role !== 'admin') { box.textContent = 'Kategori yetkilerini sadece Admin düzenleyebilir.'; return; }
    const categories = allKnownCategories(), ready = state.userPermissionCatalogReady === true;
    box.innerHTML = readStaffList().filter(user=>user.role!=='admin').map(user=>{
      const keys = selectedKeys(user), all = isAll(user);
      return `<div class="permission-role-card user-category-card" data-user-permission-card="${h(identity(user))}" data-all-categories="${all}" data-selected-categories="${h(JSON.stringify(keys))}">
        <div class="permission-role-head"><strong>${h(user.name)}</strong><small>${h(roleLabel(user.role))} · ${h(user.username)}</small></div>
        <div class="permission-check-grid action-permission-grid">${Object.entries(actionLabels).map(([key,label])=>`<label class="permission-check"><input type="checkbox" data-user-action="${key}" ${user.permissions?.[key] ? 'checked' : ''} ${ready ? '' : 'disabled'}><span>${label}</span></label>`).join('')}</div>
        <div class="category-permission-head"><b>Kategori erişimi</b><button class="btn secondary mini" type="button" data-category-selection="snapshot" ${ready ? '' : 'disabled'}>Listedekileri seç</button><button class="btn ghost mini" type="button" data-category-selection="clear" ${ready ? '' : 'disabled'}>Temizle</button></div>
        <label class="permission-check"><input type="checkbox" data-user-all-categories ${all ? 'checked' : ''} ${ready ? '' : 'disabled'}><span><strong>Tüm kategoriler — yeniler dahil</strong></span></label>
        <p class="muted" data-category-summary>${all ? 'Tüm kategoriler — sonradan eklenenler dahil' : `${keys.length} kategori seçili`}</p>
        <div class="permission-check-grid category-permission-grid">${categories.map(category=>`<label class="permission-check"><input type="checkbox" data-user-category value="${h(category)}" ${all || keys.includes(policy.key(category)) ? 'checked' : ''} ${all || !ready ? 'disabled' : ''}><span>${h(category)}</span></label>`).join('') || '<div class="muted">Aktif ürün kategorisi bulunamadı. Yeni kategoriler için tüm kategori erişimi seçilebilir.</div>'}</div>
      </div>`;
    }).join('');
    box.querySelectorAll('[data-user-permission-card]').forEach(card=>{
      card.querySelector('[data-user-all-categories]')?.addEventListener('change',event=>changeMode(card,event.target.checked));
      card.querySelectorAll('[data-category-selection]').forEach(button=>button.addEventListener('click',()=>changeMode(card,false,button.dataset.categorySelection)));
      card.querySelectorAll('[data-user-category]').forEach(node=>node.addEventListener('change',()=>{
        card.dataset.selectedCategories = JSON.stringify([...card.querySelectorAll('[data-user-category]:checked')].map(input=>policy.key(input.value)));
        cardSummary(card);
      }));
    });
    showCatalogStatus();
  };

  window.refreshCategoryPermissionCatalog = async function () {
    try {
      await Promise.all([loadStaffListFromServer(), loadUserPermissionCategorySources()]);
      renderUserCategoryPermissions();
      showToast('Kategori ve izin listesi sunucudan yenilendi ✅');
    } catch (error) { renderUserCategoryPermissions(); showToast(error.message || 'Kategori kontrolü tamamlanamadı',true); }
  };

  window.toggleAllUserCategories = function (key, checked) {
    const card = [...document.querySelectorAll('[data-user-permission-card]')].find(node=>node.dataset.userPermissionCard===key);
    if (card) changeMode(card,false,checked ? 'snapshot' : 'clear');
  };

  window.saveUserCategoryPermissions = async function () {
    if (!requireRoleAction(['admin'],'Kategori yetkilerini sadece Admin düzenleyebilir')) return;
    if (!state.userPermissionCatalogReady) return showToast('Tam kategori listesi doğrulanmadan izinler kaydedilemez.',true);
    let savedCount = 0;
    try {
      setLoading(true);
      const list = readStaffList();
      for (const card of document.querySelectorAll('[data-user-permission-card]')) {
        const user = list.find(item=>identity(item)===card.dataset.userPermissionCard);
        if (!user) throw new Error('Personel kimliği değişmiş. İzin kontrolünü yenileyin.');
        const id = migrationUserIdFor(user);
        if (!id) throw new Error(`${user.name} için kullanıcı kimliği bulunamadı.`);
        const allCategories = card.querySelector('[data-user-all-categories]')?.checked === true;
        let previousKeys = [];
        try { previousKeys = JSON.parse(card.dataset.selectedCategories || '[]'); } catch (_) {}
        // All mode keeps the previous selected-list settings for a later return.
        const allowed_categories = allCategories
          ? policy.cleanList([...allKnownCategories(), ...(user.allowedCategories || [])]).filter(value=>previousKeys.includes(policy.key(value)))
          : policy.cleanList([...card.querySelectorAll('[data-user-category]:checked')].map(node=>node.value));
        const permissions = { ...(user.permissions || {}), allCategories };
        card.querySelectorAll('[data-user-action]').forEach(node=>permissions[node.dataset.userAction]=node.checked);
        const response = await apiFetch(`/api/users/${encodeURIComponent(id)}`,{method:'PATCH',body:{allowed_categories,permissions}});
        const actual = response?.user;
        if (!actual || !Array.isArray(actual.allowed_categories)
          || actual.permissions?.allCategories !== allCategories
          || JSON.stringify(policy.cleanList(actual.allowed_categories).map(policy.key).sort()) !== JSON.stringify(allowed_categories.map(policy.key).sort())
          || Object.keys(actionLabels).some(key=>(actual.permissions?.[key]===true)!==(permissions[key]===true))) {
          throw new Error(`${user.name} izinleri sunucuda beklenen şekilde doğrulanamadı.`);
        }
        savedCount++;
        user.allowedCategories = actual.allowed_categories;
        user.permissions = actual.permissions;
        cacheMigrationUserPermissions(user,user.allowedCategories,user.permissions);
        localStorage.setItem(STAFF_STORE_KEY,JSON.stringify(cleanStaffList(list)));
      }
      await loadStaffListFromServer();
      await loadUserPermissionCategorySources();
      renderUserCategoryPermissions(); applyRoleVisibility();
      await logActivity('user_category_permissions',`${savedCount} personelin kategori ve işlem yetkileri doğrulanarak kaydedildi`,'app_users','permissions');
      showToast('Kategori ve işlem yetkileri kaydedildi. Personel uygulamayı yenileyebilir ✅');
    } catch (error) {
      showToast((savedCount ? `${savedCount} hesap kaydedildi. ` : '')+(error.message || 'Yetkiler kaydedilemedi'),true);
    } finally { setLoading(false); }
  };
}());
