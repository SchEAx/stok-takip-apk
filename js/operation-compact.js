/* GarageFlow — compact product grid and location picker.
 * Stock, reservation, permission and archive writes use the existing handlers.
 */
(function () {
  'use strict';
  const byId = id => document.getElementById(id);
  const h = value => escapeHtml(String(value ?? ''));
  const picker = {
    open: false, mode: 'giris', anchorId: '', products: [], selectedId: '',
    quantities: {}, sequence: 0, busy: false, loading: false, child: false,
    returnFocus: null, permissions: {}, error: '', cancelRows: []
  };
  const canEdit = () => ['admin', 'depo'].includes(currentStaff().role);
  const rowsInState = () => [...(state.operationResults || []), ...(state.products || []), ...(state.movementResults || [])];
  const productLabel = product => [product.productBrand, product.category].filter(Boolean).join(' ') || product.name || 'Ürün';
  const available = product => Number(product.stock || 0) - Number(product.reserved || 0);
  const usableRack = product => available(product) > 0 || Number(product.reserved) > 0;
  const isVisible = id => byId(id) && !byId(id).classList.contains('hidden');
  const hasChild = () => picker.child || isVisible('productLocationModal') || isVisible('appConfirmOverlay') || document.body.classList.contains('image-modal-open');
  const actionAllowed = () => picker.mode === 'edit' ? canEdit() : userActionAllowed(picker.mode === 'giris' ? 'stockIn' : 'stockOut');

  function compactPrice(product, members) {
    // Reuse the existing native-currency / mixed-price display, with a shorter label.
    return productPriceWithCostHtml(product, members).replace('Satış Fiyatı: ', '');
  }

  renderOperationCards = function (results) {
    if (!el.operationResultBox) return;
    const permitted = (results || []).filter(product => canAccessCategory(product.category));
    const groups = buildGroupedStockProductGroups(permitted)
      .sort((a, b) => productLabel(a.first).localeCompare(productLabel(b.first), 'tr'));
    if (!groups.length) {
      el.operationResultBox.innerHTML = '<div class="empty-state">Eşleşen ürün bulunamadı</div>';
      return;
    }
    el.operationResultBox.innerHTML = groups.slice(0, 120).map(group => {
      const product = group.first;
      const status = stockAvailabilityStatus(group.totalStock, group.totalReserved, group.minStockTotal);
      const count = group.totalStock - group.totalReserved;
      const vehicle = [product.carBrand, product.carModel].filter(Boolean).join(' ');
      const variant = [product.carType, product.vehicleYear].filter(Boolean).join(' · ');
      const locations = [...group.locations].sort((a,b)=>a.localeCompare(b,'tr')).join(', ') || 'Konum yok';
      const image = product.imageThumbUrl || product.imageUrl || '';
      const photo = image
        ? `<button class="compact-stock-photo" type="button" data-stock-image="${h(product.imageUrl || image)}" aria-label="${h(productLabel(product))} resmini büyüt"><img src="${h(image)}" alt="" loading="lazy"></button>`
        : '<div class="compact-stock-photo is-empty" aria-label="Ürün resmi yok">📷</div>';
      return `<article class="compact-stock-card stock-status-${status.key}" data-stock-card="${h(product.id)}">
        <div class="compact-stock-heading">
          ${photo}
          <strong class="compact-stock-name">${h(productLabel(product))}</strong>
          <button class="compact-stock-settings" type="button" data-stock-open="edit" data-product-id="${h(product.id)}" aria-label="${h(productLabel(product))} ürününü düzenle" title="Ürünü düzenle" ${canEdit() ? '' : 'disabled'}>⚙</button>
        </div>
        ${vehicle ? `<div class="compact-stock-vehicle">${h(vehicle)}</div>` : ''}
        ${variant ? `<div class="compact-stock-variant">${h(variant)}</div>` : ''}
        <p class="compact-stock-locations"><span aria-hidden="true">⌖</span> ${h(locations)}</p>
        <div class="compact-stock-bottom">
          <div class="compact-stock-availability" title="Toplam stok: ${group.totalStock} · Rezerve: ${group.totalReserved}"><span>${status.label}</span><strong>${count}</strong><span class="sr-only"> adet kullanılabilir</span></div>
          ${compactPrice(product, group.members)}
          <div class="compact-stock-actions">
            ${userActionAllowed('stockIn') ? `<button class="btn success" type="button" data-stock-open="giris" data-product-id="${h(product.id)}">Giriş</button>` : ''}
            ${userActionAllowed('stockOut') ? `<button class="btn danger" type="button" data-stock-open="cikis" data-product-id="${h(product.id)}" ${count > 0 || group.totalReserved > 0 ? '' : 'disabled'}>${count <= 0 && group.totalReserved > 0 ? 'Rezerveler' : 'Rezerve'}</button>` : ''}
          </div>
        </div>
      </article>`;
    }).join('');
  };

  function setBusy(value) {
    picker.busy = value;
    const modal = byId('compactStockModal');
    if (!modal) return;
    modal.setAttribute('aria-busy', String(value));
    modal.querySelectorAll('button,input').forEach(node => { node.disabled = value; });
    if (!value) renderPicker();
  }

  function setError(message) {
    picker.error = String(message || '');
    const node = byId('compactStockMessage');
    if (node) node.textContent = picker.error;
  }

  function rememberProducts(products, anchor) {
    applyProductLocationResult(products, anchor);
    const initial = !picker.products.length;
    picker.products = products.map(mapProduct).filter(product => canAccessCategory(product.category));
    const ids = new Set(picker.products.map(product => String(product.id)));
    if (!ids.has(picker.anchorId)) picker.anchorId = String(picker.products[0]?.id || '');
    const selected = picker.products.find(product => String(product.id) === picker.selectedId);
    if (!selected || (picker.mode === 'cikis' && (!usableRack(selected) || (initial && available(selected) <= 0)))) {
      const first = picker.mode === 'cikis' ? picker.products.find(product => available(product) > 0) || picker.products.find(usableRack) : picker.products[0];
      picker.selectedId = String(first?.id || picker.products[0]?.id || '');
    }
  }

  async function refreshPicker(sequence = picker.sequence) {
    if (!picker.open || !picker.anchorId) return;
    picker.cancelRows = [];
    picker.loading = true;
    renderPicker();
    try {
      const payload = await apiFetch(`/api/products/${encodeURIComponent(picker.anchorId)}/locations`);
      if (!picker.open || sequence !== picker.sequence) return;
      if (!Array.isArray(payload.products) || !payload.products.length) throw new Error('Aktif ürün konumu bulunamadı.');
      picker.permissions = payload;
      rememberProducts(payload.products, picker.anchorId);
      picker.error = '';
    } catch (error) {
      if (!picker.open || sequence !== picker.sequence) return;
      if ([401,403,404].includes(error.status)) { closePicker(true); showToast(error.message || 'Bu ürüne erişilemiyor', true); return; }
      picker.error = error.message || 'Konumlar güncellenemedi. Yenile düğmesiyle tekrar dene.';
      // A failed refresh never enables a write using stale stock.
      picker.products = [];
    } finally {
      if (picker.open && sequence === picker.sequence) { picker.loading = false; renderPicker(); }
    }
  }

  function cancellationTools(product, disabled) {
    if (picker.mode !== 'cikis' || !(product.reserved > 0) || !actionAllowed()) return '';
    const button = (label, id) => `<button type="button" class="compact-cancel-btn" data-stock-cancel="${h(product.id)}" ${id ? `data-reservation-id="${h(id)}"` : ''} ${disabled ? 'disabled' : ''}>${label}</button>`;
    if (!picker.cancelRows.length) return button('↶ Rezerveyi iptal et');
    return `<div class="compact-cancel-list" role="group" aria-label="Bu raftaki açık rezerveler">
      <div><strong>Hangi rezerve?</strong>${button('Listeyi kapat')}</div>
      ${picker.cancelRows.map(row => `<div>
        <span><strong>${Number(row.remaining_quantity)} adet · ${h(row.created_by)}</strong><small>${h(manualReservationDate(row.created_at))}</small></span>
        ${button('İptal et', row.id)}
      </div>`).join('')}
    </div>`;
  }

  async function cancelFromPicker(rackId, reservationId) {
    if (!picker.open || picker.mode !== 'cikis' || picker.busy || picker.loading || picker.child || rackId !== picker.selectedId) return;
    const product = picker.products.find(p => String(p.id) === rackId);
    if (!product || !(product.reserved > 0) || !actionAllowed() || !canAccessCategory(product.category)) return;
    if (!reservationId && picker.cancelRows.length) {
      picker.cancelRows = [];
      renderPicker();
      byId('compactStockLocations').querySelector('[data-stock-cancel]')?.focus();
      return;
    }
    const seq = picker.sequence, account = state.currentUser;
    const isCurrent = () => picker.open && picker.sequence === seq && picker.selectedId === rackId && !!account && state.currentUser === account;
    setError('');
    setBusy(true);
    let row;
    try {
      if (reservationId) {
        row = picker.cancelRows.find(r => r.id === reservationId && String(r.product_id) === rackId);
        if (!row) return;
      } else {
        // Only fetch on demand. A stock row is a specific shelf, even if the barcode is shared.
        const {reservations} = await apiFetch('/api/kolay/reservations');
        if (!isCurrent()) return;
        const rows = reservations.filter(r => String(r.product_id) === rackId && Number(r.remaining_quantity) > 0);
        if (!rows.length) {
          await refreshPicker(seq);
          if (isCurrent()) setError('Bu rafta iptal edilebilir açık satış rezervesi yok.');
          return;
        }
        if (rows.length > 1) { picker.cancelRows = rows; return; }
        row = rows[0];
      }
      if (!await cancelOpenReservation(row, isCurrent)) return;
      await Promise.allSettled([refreshPicker(seq), loadDashboardStats(), loadMovements()]);
    } catch (error) {
      if (!isCurrent()) return;
      if (row) await refreshPicker(seq);
      if (isCurrent()) setError(error.message || 'Rezerveler kontrol edilemedi. Yenileyip tekrar dene.');
    } finally {
      if (!state.currentUser || state.currentUser !== account) closePicker(true);
      setBusy(false);
      if (isCurrent()) {
        const list = byId('compactStockLocations');
        const focus = list.querySelector('[data-reservation-id]') || list.querySelector('[data-stock-cancel]') || list.querySelector('input:checked');
        focus?.focus();
      }
    }
  }

  function renderPicker() {
    const modal = byId('compactStockModal');
    if (!modal || !picker.open) return;
    const title = picker.mode === 'giris' ? 'Stok girişi' : picker.mode === 'cikis' ? 'Rezerve et' : 'Ürünü düzenle';
    byId('compactStockTitle').textContent = title;
    const first = picker.products[0];
    byId('compactStockName').textContent = first ? productLabel(first) : 'Konumlar yükleniyor…';
    byId('compactStockVehicle').textContent = first ? [first.carBrand,first.carModel,first.carType,first.vehicleYear].filter(Boolean).join(' · ') : '';
    byId('compactStockHelp').textContent = picker.mode === 'giris'
      ? 'Giriş yapılacak rafı seç, adedi yaz ve işlemi onayla.'
      : picker.mode === 'cikis' ? 'Rafı seç. Ürün ayırabilir veya o raftaki bir rezerveyi iptal edebilirsin.'
      : 'Düzenlemek istediğin konumu seç. Ürün bilgileri mevcut düzenleme ekranında açılır.';
    const disabled = picker.busy || picker.loading || picker.child;
    byId('compactStockLocations').innerHTML = picker.loading
      ? '<p class="muted" role="status">Güncel konumlar alınıyor…</p>'
      : picker.products.map(product => {
        const selected = String(product.id) === picker.selectedId;
        const status = stockAvailabilityStatus(product.stock, product.reserved, product.minStock);
        const archive = canArchiveProductLocation(product,picker.products.length) && picker.permissions.can_archive === true;
        return `<div class="compact-location-row stock-status-${status.key} ${selected ? 'is-selected' : ''}">
          <label class="compact-location-choice">
            <input type="radio" name="compact-stock-location" value="${h(product.id)}" ${selected ? 'checked' : ''} ${disabled || (picker.mode === 'cikis' && !usableRack(product)) ? 'disabled' : ''}>
            <span><strong>${h(product.location || 'Konum yok')}</strong><small>Stok: ${Number(product.stock)} · Rezerve: ${Number(product.reserved)} · Kullanılabilir: ${available(product)}</small>${product.barcode ? `<small>Barkod: ${h(product.barcode)}</small>` : ''}${product.note ? `<small>${h(product.note)}</small>` : ''}</span>
          </label>
          ${selected ? cancellationTools(product, disabled) : ''}
          ${archive ? `<button class="compact-location-remove" type="button" data-stock-archive="${h(product.id)}" ${disabled ? 'disabled' : ''} aria-label="${h(product.location || 'Adsız')} boş konumunu kaldır" title="Boş konumu kaldır">Konumu kaldır</button>` : ''}
        </div>`;
      }).join('') || '<p class="muted">Konumlar alınamadı. Yeniden yükle.</p>';
    const selected = picker.products.find(product => String(product.id) === picker.selectedId);
    const quantity = byId('compactStockQuantity');
    quantity.value = picker.quantities[picker.selectedId] ?? '1';
    quantity.max = picker.mode === 'cikis' && selected ? String(Math.max(0,available(selected))) : '2147483647';
    const choosingCancel = picker.cancelRows.length > 0;
    const noStock = picker.mode === 'cikis' && !!selected && available(selected) < 1;
    byId('compactStockQuantityRow').classList.toggle('hidden',picker.mode === 'edit' || choosingCancel || noStock);
    const submit = byId('compactStockSubmit');
    submit.textContent = picker.busy ? 'İşleniyor…' : noStock ? 'Kullanılabilir stok yok' : picker.mode === 'giris' ? 'Giriş yap' : picker.mode === 'cikis' ? 'Rezerve et' : 'Düzenlemeyi aç';
    submit.className = 'btn '+(picker.mode === 'giris' ? 'success' : picker.mode === 'cikis' ? 'danger' : 'primary');
    submit.classList.toggle('hidden',choosingCancel);
    submit.disabled = disabled || !selected || !actionAllowed() || noStock || choosingCancel;
    quantity.disabled = disabled || noStock || choosingCancel;
    byId('compactStockMinus').disabled = quantity.disabled;
    byId('compactStockPlus').disabled = quantity.disabled;
    byId('compactStockClose').disabled = picker.busy || picker.child;
    byId('compactStockRefresh').disabled = disabled;
    const add = byId('compactStockAddLocation');
    add.classList.toggle('hidden',!(canManageProductLocations() && picker.permissions.can_manage === true));
    add.disabled = disabled || !picker.products.length;
    byId('compactStockBarcode').classList.toggle('hidden',picker.mode !== 'edit');
    byId('compactStockBarcode').disabled = disabled || !canEdit() || !first;
    setError(picker.error);
  }

  async function openPicker(id, mode) {
    if (!['giris','cikis','edit'].includes(mode) || picker.busy || picker.child) return;
    const source = rowsInState().find(product => String(product.id) === String(id));
    if (!source) return showToast('Ürün bulunamadı; aramayı yenile',true);
    if (!canAccessCategory(source.category)) return showToast('Bu kategori için yetkin yok',true);
    if (mode === 'edit' ? !canEdit() : !userActionAllowed(mode === 'giris' ? 'stockIn' : 'stockOut')) return showToast('Bu işlem için yetkin yok',true);
    picker.sequence++;
    Object.assign(picker,{open:true,mode,anchorId:String(id),selectedId:String(id),products:[],quantities:{},permissions:{},error:'',loading:true,returnFocus:document.activeElement});
    byId('compactStockModal').classList.remove('hidden');
    byId('compactStockModal').removeAttribute('aria-hidden');
    byId('compactStockModal').removeAttribute('inert');
    document.body.classList.add('compact-stock-open');
    renderPicker();
    byId('compactStockClose').focus();
    await refreshPicker();
  }

  function closePicker(force = false) {
    if (!force && (picker.busy || picker.child)) return;
    picker.sequence++;
    picker.open = false;
    picker.cancelRows = [];
    picker.loading = false;
    picker.child = false;
    byId('compactStockModal')?.classList.add('hidden');
    byId('compactStockModal')?.removeAttribute('inert');
    byId('compactStockModal')?.removeAttribute('aria-hidden');
    document.body.classList.remove('compact-stock-open');
    const returnButton = [...(el.operationResultBox?.querySelectorAll('[data-stock-open]') || [])].find(node=>
      !node.disabled && node.dataset.stockOpen === picker.mode && picker.products.some(product=>String(product.id)===node.dataset.productId));
    if (picker.returnFocus?.isConnected) picker.returnFocus.focus({preventScroll:true});
    else if (returnButton) returnButton.focus({preventScroll:true});
    else el.operationSearchInput?.focus({preventScroll:true});
  }

  async function submitPicker(event) {
    event.preventDefault();
    if (!picker.open || picker.busy || picker.loading || picker.child || picker.cancelRows.length) return;
    const product = picker.products.find(row => String(row.id) === picker.selectedId);
    if (!product || !canAccessCategory(product.category) || !actionAllowed()) return setError('Bu ürün / işlem için yetkin yok.');
    if (picker.mode === 'edit') {
      closePicker();
      editProduct(product.id);
      return;
    }
    const quantity = Number(byId('compactStockQuantity').value);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 2147483647) return setError('Adet pozitif tam sayı olmalı.');
    if (picker.mode === 'cikis' && quantity > available(product)) return setError(`Bu rafta kullanılabilir stok ${available(product)} adet.`);
    picker.quantities[picker.selectedId] = String(quantity);
    setError('');
    setBusy(true);
    try {
      // The selected rack and quantity are the final reservation confirmation.
      await performManualStockAction(product,picker.mode,quantity,'İşlem ekranı');
      if (!state.currentUser) { closePicker(true); return; }
      await refreshPicker();
    } finally { setBusy(false); }
  }

  async function addLocation() {
    if (!picker.open || picker.busy || picker.loading || picker.child || !canManageProductLocations() || picker.permissions.can_manage !== true) return;
    picker.child = true;
    byId('compactStockModal').setAttribute('inert','');
    byId('compactStockModal').setAttribute('aria-hidden','true');
    renderPicker();
    await openProductLocationModal(picker.selectedId || picker.anchorId);
    if (!isVisible('productLocationModal')) resumePicker();
  }

  async function resumePicker() {
    if (!picker.open || !picker.child || isVisible('productLocationModal')) return;
    picker.child = false;
    byId('compactStockModal').removeAttribute('inert');
    byId('compactStockModal').removeAttribute('aria-hidden');
    const remaining = rowsInState().find(product => picker.products.some(old => String(old.id) === String(product.id)));
    if (remaining) picker.anchorId = String(remaining.id);
    await refreshPicker();
    if (picker.open) byId('compactStockAddLocation').focus();
  }

  async function archiveLocation(id) {
    const product = picker.products.find(row => String(row.id) === String(id));
    if (!picker.open || picker.busy || picker.loading || picker.child || !product || picker.permissions.can_archive !== true || !canArchiveProductLocation(product,picker.products.length)) return;
    setBusy(true);
    try {
      await archiveProductLocation(id);
      const remaining = rowsInState().find(row => String(row.id) !== String(id) && picker.products.some(old => String(old.id) === String(row.id)));
      if (remaining) picker.anchorId = String(remaining.id);
      await refreshPicker();
    } finally { setBusy(false); }
  }

  function init() {
    document.body.classList.add('garage-compact-ui');
    byId('compactStockForm')?.addEventListener('submit',submitPicker);
    byId('compactStockClose')?.addEventListener('click',()=>closePicker());
    byId('compactStockRefresh')?.addEventListener('click',()=>refreshPicker());
    byId('compactStockAddLocation')?.addEventListener('click',addLocation);
    byId('compactStockQuantity')?.addEventListener('input',event=>{ picker.quantities[picker.selectedId] = event.target.value; });
    for (const [id,step] of [['compactStockMinus',-1],['compactStockPlus',1]]) byId(id)?.addEventListener('click',()=>{
      if (picker.busy || picker.loading || picker.child) return;
      const node = byId('compactStockQuantity');
      const product = picker.products.find(row=>String(row.id)===picker.selectedId);
      const max = picker.mode === 'cikis' ? Math.max(1,available(product || {})) : 2147483647;
      const value = Math.min(max,Math.max(1,Math.floor(Number(node.value)||1)+step));
      node.value = String(value);picker.quantities[picker.selectedId] = String(value);
    });
    byId('compactStockBarcode')?.addEventListener('click',()=>{
      if (picker.busy || picker.loading || !canEdit()) return;
      const id = picker.selectedId || picker.anchorId;
      closePicker();
      assignBarcodeToStockGroup(id);
    });
    byId('compactStockLocations')?.addEventListener('click',event=>{
      const button = event.target.closest('[data-stock-cancel]');
      if (button && !button.disabled) return cancelFromPicker(button.dataset.stockCancel, button.dataset.reservationId);
    });
    byId('compactStockLocations')?.addEventListener('change',event=>{
      if (picker.busy || picker.loading || picker.child || event.target.name !== 'compact-stock-location') return;
      picker.cancelRows = [];
      picker.selectedId = String(event.target.value);picker.error = '';renderPicker();
      byId('compactStockLocations').querySelector(`input[value="${CSS.escape(picker.selectedId)}"]`)?.focus();
    });
    document.addEventListener('click',event=>{
      const open = event.target.closest('[data-stock-open]');
      if (open && !open.disabled) { openPicker(open.dataset.productId,open.dataset.stockOpen); return; }
      const photo = event.target.closest('[data-stock-image]');
      if (photo) { openProductImage(photo.dataset.stockImage); return; }
      const remove = event.target.closest('[data-stock-archive]');
      if (remove && !remove.disabled) { archiveLocation(remove.dataset.stockArchive); return; }
      if (event.target === byId('compactStockModal')) closePicker();
    });
    document.addEventListener('keydown',event=>{
      if (!picker.open || hasChild()) return;
      if (event.key === 'Escape') { event.preventDefault();closePicker();return; }
      if (event.key !== 'Tab') return;
      const nodes = [...byId('compactStockModal').querySelectorAll('button:not(:disabled),input:not(:disabled)')].filter(node=>node.getClientRects().length);
      const first = nodes[0], last = nodes[nodes.length-1];
      if (first && event.shiftKey && document.activeElement === first) { event.preventDefault();last.focus(); }
      else if (last && !event.shiftKey && document.activeElement === last) { event.preventDefault();first.focus(); }
    });
    const child = byId('productLocationModal');
    if (child) new MutationObserver(()=>{ if(picker.child && !isVisible('productLocationModal')) resumePicker(); }).observe(child,{attributes:true,attributeFilter:['class']});
  }
  // Public entry point is useful to barcode / future cards; all writes still recheck scope.
  window.openCompactStockDialog = openPicker;
  window.closeCompactStockDialog = () => closePicker();
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true}); else init();
}());
