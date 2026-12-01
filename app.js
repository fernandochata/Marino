import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

/**
 * Configuración y Estado de la Aplicación
 */
const SUPABASE_URL = 'https://svrrfmfyowrtbhkvzgbf.supabase.co/rest/v1/';
const SUPABASE_ANON_KEY = 'sb_publishable__kOGWnktNG8H8KrjmrP7ig_hK0nfr1r';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const STORAGE_KEY = 'locales_pedidos_v2';

function getDefaultState() {
    return {
        activeTab: 'local-1', // 'local-1' .. 'local-6' | 'consolidado'
        stores: [
            {
                id: 'local-1',
                name: 'Local 1',
                items: [
                    { id: '101', name: 'Carne', qty: 8, unit: 'bolsas' },
                    { id: '102', name: 'Mayonesa', qty: 4, unit: 'bolsas' },
                    { id: '103', name: 'Huevos', qty: 60, unit: 'unidades' }
                ]
            },
            {
                id: 'local-2',
                name: 'Local 2',
                items: [
                    { id: '201', name: 'Carne', qty: 5, unit: 'bolsas' },
                    { id: '202', name: 'Huevos', qty: 90, unit: 'unidades' },
                    { id: '203', name: 'Mayonesa', qty: 2, unit: 'bolsas' }
                ]
            },
            { id: 'local-3', name: 'Local 3', items: [] },
            { id: 'local-4', name: 'Local 4', items: [] },
            { id: 'local-5', name: 'Local 5', items: [] },
            { id: 'local-6', name: 'Local 6', items: [] }
        ]
    };
}

let appState = getDefaultState();
let confirmCallback = null;
let editingInline = null; // { id: string, field: 'qty' | 'name' }
const AVAILABLE_UNITS = ['bolsas', 'unidades', 'cajas', 'kg', 'baldes', 'paquetes', 'litros'];

// Referencias al DOM
const tabsContainer = document.getElementById('tabs-container');
const storeView = document.getElementById('store-view');
const summaryView = document.getElementById('summary-view');
const activeStoreTitle = document.getElementById('active-store-title');
const storeCountBadge = document.getElementById('store-count-badge');
const itemsContainer = document.getElementById('items-container');
const emptyState = document.getElementById('empty-state');
const summaryList = document.getElementById('summary-list');
const summaryEmpty = document.getElementById('summary-empty');

const addItemForm = document.getElementById('add-item-form');
const itemNameInput = document.getElementById('item-name');
const itemQtyInput = document.getElementById('item-qty');
const itemUnitSelect = document.getElementById('item-unit');

const btnClearStore = document.getElementById('btn-clear-store');
const btnCopyWhatsapp = document.getElementById('btn-copy-whatsapp');
const btnRenameStore = document.getElementById('btn-rename-store');
const btnResetDemo = document.getElementById('btn-reset-demo');

const confirmModal = document.getElementById('confirm-modal');
const modalMessage = document.getElementById('modal-message');
const modalCancel = document.getElementById('modal-cancel');
const modalConfirm = document.getElementById('modal-confirm');

const renameModal = document.getElementById('rename-modal');
const renameForm = document.getElementById('rename-form');
const renameInput = document.getElementById('rename-input');

/**
 * Caché local + Sincronización con Supabase
 */
function loadLocalCache() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.stores) && parsed.stores.length === 6) {
                appState.activeTab = parsed.activeTab || 'local-1';
                appState.stores = parsed.stores;
            }
        }
    } catch (e) {
        console.warn('localStorage no disponible:', e);
    }
}

function saveLocalCache() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    } catch (e) {
        console.warn('No se pudo guardar caché local:', e);
    }
}

async function syncFromSupabase() {
    const [{ data: storesData, error: storesError }, { data: itemsData, error: itemsError }] = await Promise.all([
        supabase.from('locales').select('*').order('sort_order', { ascending: true }),
        supabase.from('pedido_items').select('*').order('created_at', { ascending: true })
    ]);

    if (storesError || itemsError) {
        console.error('Error sincronizando con Supabase:', storesError || itemsError);
        showToast('Sin conexión con Supabase, mostrando caché local', 'error');
        return;
    }

    const baseStores = getDefaultState().stores;
    const mappedStores = (storesData && storesData.length > 0 ? storesData : baseStores).map(s => ({
        id: s.id,
        name: s.name,
        items: []
    }));

    // Asegurar siempre 6 locales ordenados
    for (const defStore of baseStores) {
        if (!mappedStores.some(s => s.id === defStore.id)) {
            mappedStores.push({ id: defStore.id, name: defStore.name, items: [] });
        }
    }
    mappedStores.sort((a, b) => a.id.localeCompare(b.id));

    for (const item of (itemsData || [])) {
        const targetStore = mappedStores.find(s => s.id === item.store_id);
        if (targetStore) {
            targetStore.items.push({
                id: item.id,
                name: item.name,
                qty: Number(item.qty),
                unit: item.unit
            });
        }
    }

    appState.stores = mappedStores;
    saveLocalCache();
    render();
}

function getActiveStore() {
    return appState.stores.find(s => s.id === appState.activeTab) || appState.stores[0];
}

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
}

function formatQty(val) {
    const num = Number(val);
    if (isNaN(num)) return '0';
    return Number.isInteger(num) ? num.toString() : num.toFixed(2).replace(/\.?0+$/, '');
}

function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    const div = document.createElement('div');
    div.textContent = String(text);
    return div.innerHTML;
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    const bgColor = type === 'error' ? 'bg-rose-600' : 'bg-slate-900';
    toast.className = `${bgColor} text-white text-xs sm:text-sm font-medium px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2 transition-all duration-300 transform translate-y-2 opacity-0`;
    toast.textContent = message;
    container.appendChild(toast);

    requestAnimationFrame(() => {
        toast.classList.remove('translate-y-2', 'opacity-0');
    });

    setTimeout(() => {
        toast.classList.add('opacity-0', 'translate-y-2');
        setTimeout(() => toast.remove(), 300);
    }, 2400);
}

window.quickFill = function(article, unit) {
    itemNameInput.value = article;
    itemUnitSelect.value = unit;
    itemQtyInput.focus();
};

function setupEvents() {
    // Agregar artículo al local actual
    addItemForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (appState.activeTab === 'consolidado') return;

        const name = itemNameInput.value.trim();
        const rawQty = String(itemQtyInput.value).replace(',', '.');
        const qty = parseFloat(rawQty);
        const unit = itemUnitSelect.value;

        if (!name || isNaN(qty) || qty <= 0) {
            showToast('Ingresa un artículo y una cantidad mayor a 0', 'error');
            return;
        }

        const store = getActiveStore();
        const newItem = { id: generateId(), name, qty, unit };

        store.items.push(newItem);
        editingInline = null;
        saveLocalCache();
        render();

        itemNameInput.value = '';
        itemQtyInput.value = '';
        itemNameInput.focus();

        const { error } = await supabase.from('pedido_items').insert([{
            id: newItem.id,
            store_id: store.id,
            name: newItem.name,
            qty: newItem.qty,
            unit: newItem.unit
        }]);

        if (error) {
            console.error('Error al insertar en Supabase:', error);
            showToast('Error al guardar en Supabase', 'error');
            return;
        }

        showToast(`Agregado a ${store.name}`);
    });

    // Vaciar lista completa del local actual
    btnClearStore.addEventListener('click', () => {
        const store = getActiveStore();
        if (store.items.length === 0) return;

        openConfirm(`¿Vaciar todos los productos de ${store.name}?`, async () => {
            store.items = [];
            editingInline = null;
            saveLocalCache();
            render();

            const { error } = await supabase
                .from('pedido_items')
                .delete()
                .eq('store_id', store.id);

            if (error) {
                console.error('Error al vaciar en Supabase:', error);
                showToast('Error al vaciar en Supabase', 'error');
                return;
            }

            showToast(`Lista de ${store.name} vaciada`);
        });
    });

    btnCopyWhatsapp.addEventListener('click', copyToClipboard);

    const openRenameModal = () => {
        const store = getActiveStore();
        renameInput.value = store.name;
        renameModal.classList.remove('hidden');
        renameModal.classList.add('flex');
        renameInput.focus();
        renameInput.select();
    };
    btnRenameStore.addEventListener('click', openRenameModal);
    activeStoreTitle.addEventListener('click', openRenameModal);

    renameForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const newName = renameInput.value.trim();
        if (!newName) return;
        const store = getActiveStore();
        store.name = newName;
        saveLocalCache();
        closeRenameModal();
        render();

        const { error } = await supabase
            .from('locales')
            .update({ name: newName })
            .eq('id', store.id);

        if (error) {
            console.error('Error renombrando local:', error);
            showToast('Error al actualizar en Supabase', 'error');
            return;
        }

        showToast('Nombre actualizado');
    });

    document.getElementById('rename-close').addEventListener('click', closeRenameModal);
    document.getElementById('rename-cancel').addEventListener('click', closeRenameModal);

    modalCancel.addEventListener('click', closeConfirm);
    modalConfirm.addEventListener('click', () => {
        if (confirmCallback) confirmCallback();
        closeConfirm();
    });

    // Restaurar ejemplos iniciales en Supabase
    btnResetDemo.addEventListener('click', () => {
        openConfirm('¿Restaurar los 6 locales con los datos de ejemplo iniciales? Se reemplazarán las listas actuales.', async () => {
            const defaultState = getDefaultState();
            appState.stores = defaultState.stores;
            editingInline = null;
            saveLocalCache();
            render();

            await supabase.from('pedido_items').delete().neq('id', '');
            for (const s of defaultState.stores) {
                await supabase.from('locales').upsert({ id: s.id, name: s.name });
                if (s.items.length > 0) {
                    await supabase.from('pedido_items').insert(
                        s.items.map(i => ({
                            id: i.id,
                            store_id: s.id,
                            name: i.name,
                            qty: i.qty,
                            unit: i.unit
                        }))
                    );
                }
            }

            showToast('Datos restaurados');
        });
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeConfirm();
            closeRenameModal();
        }
    });
}

function renderTabs() {
    tabsContainer.innerHTML = '';

    appState.stores.forEach(store => {
        const isActive = appState.activeTab === store.id;
        const itemCount = store.items.length;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.onclick = () => {
            editingInline = null;
            appState.activeTab = store.id;
            saveLocalCache();
            render();
        };

        btn.className = `px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2 transition-all cursor-pointer ${
            isActive
                ? 'bg-white text-slate-900 shadow-sm font-semibold'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
        }`;

        btn.innerHTML = `
            <span>${escapeHtml(store.name)}</span>
            ${itemCount > 0
                ? `<span class="px-1.5 py-0.5 text-[11px] rounded-md font-bold ${
                    isActive ? 'bg-brand-600 text-white' : 'bg-slate-300/80 text-slate-700'
                  }">${itemCount}</span>`
                : ''
            }
        `;

        tabsContainer.appendChild(btn);
    });

    const divider = document.createElement('div');
    divider.className = 'w-px h-5 bg-slate-300 mx-1';
    tabsContainer.appendChild(divider);

    const isSummaryActive = appState.activeTab === 'consolidado';
    const summaryBtn = document.createElement('button');
    summaryBtn.type = 'button';
    summaryBtn.onclick = () => {
        editingInline = null;
        appState.activeTab = 'consolidado';
        saveLocalCache();
        render();
    };
    summaryBtn.className = `px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
        isSummaryActive
            ? 'bg-slate-900 text-white shadow-sm font-semibold'
            : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
    }`;
    summaryBtn.innerHTML = `
        <i data-lucide="layers" class="w-3.5 h-3.5"></i>
        <span>Resumen Total</span>
    `;
    tabsContainer.appendChild(summaryBtn);
}

function renderStoreView() {
    const store = getActiveStore();
    activeStoreTitle.textContent = store.name;

    const totalItems = store.items.length;
    storeCountBadge.textContent = `${totalItems} ${totalItems === 1 ? 'producto' : 'productos'}`;
    btnClearStore.disabled = totalItems === 0;

    itemsContainer.innerHTML = '';

    if (totalItems === 0) {
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    store.items.forEach((item, index) => {
        const isEditingQty = editingInline && editingInline.id === item.id && editingInline.field === 'qty';
        const isEditingName = editingInline && editingInline.id === item.id && editingInline.field === 'name';

        const li = document.createElement('li');
        li.className = 'group flex items-center justify-between gap-2 sm:gap-3 p-3.5 sm:px-5 bg-white hover:bg-slate-50/70 transition-colors';

        const leftHtml = `
            <div class="flex items-center gap-3 min-w-0 flex-1">
                <span class="w-6 text-xs font-semibold text-slate-400 text-right tabular-nums shrink-0">${index + 1}.</span>

                ${isEditingName ? `
                    <input type="text" id="inline-name-input-${item.id}" value="${escapeHtml(item.name)}"
                        class="w-full max-w-xs px-2.5 py-1 bg-white border-2 border-brand-500 rounded-lg text-sm sm:text-base font-medium text-slate-900 focus:outline-none"
                        onkeydown="handleInlineNameKey(event, '${item.id}')"
                        onblur="saveInlineName('${item.id}')">
                ` : `
                    <span onclick="startInlineEdit('${item.id}', 'name')" title="Clic para editar nombre"
                        class="text-sm sm:text-base font-medium text-slate-800 truncate cursor-pointer select-none px-2 py-0.5 -ml-2 rounded-lg hover:bg-slate-100 transition-colors">
                        ${escapeHtml(item.name)}
                    </span>
                `}
            </div>
        `;

        const unitOptions = AVAILABLE_UNITS.map(u =>
            `<option value="${u}" ${u === item.unit ? 'selected' : ''}>${u}</option>`
        ).join('');

        const rightHtml = `
            <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
                ${isEditingQty ? `
                    <div id="inline-qty-wrapper-${item.id}" class="flex items-center gap-1 bg-brand-50 p-1 rounded-xl border-2 border-brand-500 shadow-sm">
                        <input type="number" id="inline-qty-input-${item.id}" value="${item.qty}" step="any" min="0.01"
                            class="w-16 sm:w-20 px-2 py-1 bg-white border border-brand-200 rounded-lg text-xs sm:text-sm font-bold text-slate-900 text-center tabular-nums focus:outline-none"
                            onkeydown="handleInlineQtyKey(event, '${item.id}')"
                            onblur="handleInlineQtyBlur(event, '${item.id}')">
                        <select id="inline-unit-select-${item.id}"
                            class="px-2 py-1 bg-white border border-brand-200 rounded-lg text-xs sm:text-sm font-semibold text-brand-700 focus:outline-none cursor-pointer"
                            onkeydown="handleInlineQtyKey(event, '${item.id}')"
                            onblur="handleInlineQtyBlur(event, '${item.id}')">
                            ${unitOptions}
                        </select>
                    </div>
                ` : `
                    <button type="button" onclick="startInlineEdit('${item.id}', 'qty')" title="Clic para editar cantidad o medida"
                        class="px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold tabular-nums cursor-pointer transition-all bg-brand-50 text-brand-700 border border-brand-200/80 hover:bg-brand-100/80 hover:ring-2 hover:ring-brand-400/50 active:scale-95">
                        ${formatQty(item.qty)} ${escapeHtml(item.unit)}
                    </button>
                `}

                <button type="button" onclick="deleteItem('${item.id}')" title="Quitar producto"
                    class="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer">
                    <i data-lucide="x" class="w-4 h-4"></i>
                </button>
            </div>
        `;

        li.innerHTML = leftHtml + rightHtml;
        itemsContainer.appendChild(li);
    });

    if (editingInline) {
        if (editingInline.field === 'qty') {
            const qtyEl = document.getElementById(`inline-qty-input-${editingInline.id}`);
            if (qtyEl) {
                qtyEl.focus();
                qtyEl.select();
            }
        } else if (editingInline.field === 'name') {
            const nameEl = document.getElementById(`inline-name-input-${editingInline.id}`);
            if (nameEl) {
                nameEl.focus();
                nameEl.select();
            }
        }
    }
}

function renderConsolidatedView() {
    const totalsMap = new Map();

    appState.stores.forEach(store => {
        store.items.forEach(item => {
            const normalizedName = item.name.trim();
            const key = `${normalizedName.toLowerCase()}__${item.unit.toLowerCase()}`;

            if (!totalsMap.has(key)) {
                totalsMap.set(key, {
                    name: normalizedName,
                    unit: item.unit,
                    totalQty: 0,
                    breakdown: []
                });
            }

            const entry = totalsMap.get(key);
            entry.totalQty += Number(item.qty) || 0;
            entry.breakdown.push(`${store.name}: ${formatQty(item.qty)}`);
        });
    });

    summaryList.innerHTML = '';

    if (totalsMap.size === 0) {
        summaryEmpty.classList.remove('hidden');
        return;
    }

    summaryEmpty.classList.add('hidden');

    totalsMap.forEach(entry => {
        const li = document.createElement('li');
        li.className = 'p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2';
        li.innerHTML = `
            <div>
                <div class="text-sm sm:text-base font-semibold text-slate-900">${escapeHtml(entry.name)}</div>
                <div class="text-xs text-slate-500 mt-0.5">${escapeHtml(entry.breakdown.join('  •  '))}</div>
            </div>
            <span class="self-start sm:self-center px-3.5 py-1.5 rounded-xl text-sm font-bold bg-slate-900 text-white tabular-nums">
                ${formatQty(entry.totalQty)} ${escapeHtml(entry.unit)}
            </span>
        `;
        summaryList.appendChild(li);
    });
}

window.startInlineEdit = function(id, field) {
    editingInline = { id, field };
    render();
};

window.handleInlineQtyKey = function(event, id) {
    if (event.key === 'Enter') {
        event.preventDefault();
        saveInlineQty(id);
    } else if (event.key === 'Escape') {
        event.preventDefault();
        editingInline = null;
        render();
    }
};

window.handleInlineQtyBlur = function(event, id) {
    const wrapper = document.getElementById(`inline-qty-wrapper-${id}`);
    if (wrapper && event.relatedTarget && wrapper.contains(event.relatedTarget)) {
        return;
    }
    saveInlineQty(id);
};

window.saveInlineQty = async function(id) {
    if (!editingInline || editingInline.id !== id || editingInline.field !== 'qty') return;

    const qtyEl = document.getElementById(`inline-qty-input-${id}`);
    const unitEl = document.getElementById(`inline-unit-select-${id}`);
    if (!qtyEl || !unitEl) return;

    const newQty = parseFloat(String(qtyEl.value).replace(',', '.'));
    const newUnit = unitEl.value;

    editingInline = null;

    if (!isNaN(newQty) && newQty > 0) {
        const store = getActiveStore();
        store.items = store.items.map(item =>
            item.id === id ? { ...item, qty: newQty, unit: newUnit } : item
        );
        saveLocalCache();
        render();

        const { error } = await supabase
            .from('pedido_items')
            .update({ qty: newQty, unit: newUnit })
            .eq('id', id);

        if (error) {
            console.error('Error actualizando cantidad/unidad:', error);
            showToast('Error al actualizar en Supabase', 'error');
        }
    } else {
        showToast('La cantidad debe ser mayor a 0', 'error');
        render();
    }
};

window.handleInlineNameKey = function(event, id) {
    if (event.key === 'Enter') {
        event.preventDefault();
        saveInlineName(id);
    } else if (event.key === 'Escape') {
        event.preventDefault();
        editingInline = null;
        render();
    }
};

window.saveInlineName = async function(id) {
    if (!editingInline || editingInline.id !== id || editingInline.field !== 'name') return;

    const nameEl = document.getElementById(`inline-name-input-${id}`);
    if (!nameEl) return;

    const newName = nameEl.value.trim();
    editingInline = null;

    if (newName) {
        const store = getActiveStore();
        store.items = store.items.map(item =>
            item.id === id ? { ...item, name: newName } : item
        );
        saveLocalCache();
        render();

        const { error } = await supabase
            .from('pedido_items')
            .update({ name: newName })
            .eq('id', id);

        if (error) {
            console.error('Error actualizando nombre:', error);
            showToast('Error al actualizar en Supabase', 'error');
        }
    } else {
        render();
    }
};

window.deleteItem = async function(id) {
    if (editingInline && editingInline.id === id) editingInline = null;
    const store = getActiveStore();
    store.items = store.items.filter(item => item.id !== id);
    saveLocalCache();
    render();
    showToast('Producto eliminado');

    const { error } = await supabase
        .from('pedido_items')
        .delete()
        .eq('id', id);

    if (error) {
        console.error('Error eliminando producto:', error);
        showToast('Error al eliminar en Supabase', 'error');
    }
};

function closeRenameModal() {
    renameModal.classList.add('hidden');
    renameModal.classList.remove('flex');
}

function openConfirm(msg, callback) {
    modalMessage.textContent = msg;
    confirmCallback = callback;
    confirmModal.classList.remove('hidden');
    confirmModal.classList.add('flex');
}

function closeConfirm() {
    confirmModal.classList.add('hidden');
    confirmModal.classList.remove('flex');
    confirmCallback = null;
}

function copyToClipboard() {
    let textToCopy = '';

    if (appState.activeTab === 'consolidado') {
        const totalsMap = new Map();
        appState.stores.forEach(store => {
            store.items.forEach(item => {
                const key = `${item.name.trim().toLowerCase()}__${item.unit.toLowerCase()}`;
                if (!totalsMap.has(key)) {
                    totalsMap.set(key, { name: item.name.trim(), unit: item.unit, totalQty: 0 });
                }
                totalsMap.get(key).totalQty += Number(item.qty) || 0;
            });
        });

        if (totalsMap.size === 0) {
            showToast('No hay pedidos registrados para copiar', 'error');
            return;
        }

        const lines = ['*RESUMEN TOTAL DE PEDIDOS (6 LOCALES)*', ''];
        totalsMap.forEach(entry => {
            lines.push(`• ${entry.name}: ${formatQty(entry.totalQty)} ${entry.unit}`);
        });
        textToCopy = lines.join('\n');
    } else {
        const store = getActiveStore();
        if (store.items.length === 0) {
            showToast('La lista está vacía', 'error');
            return;
        }

        const lines = [`*PEDIDO — ${store.name.toUpperCase()}*`, ''];
        store.items.forEach(i => {
            lines.push(`• ${i.name}: ${formatQty(i.qty)} ${i.unit}`);
        });
        textToCopy = lines.join('\n');
    }

    try {
        const textarea = document.createElement('textarea');
        textarea.value = textToCopy;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        showToast('Pedido copiado al portapapeles');
    } catch (err) {
        showToast('No se pudo copiar la lista', 'error');
    }
}

function render() {
    renderTabs();

    if (appState.activeTab === 'consolidado') {
        storeView.classList.add('hidden');
        summaryView.classList.remove('hidden');
        renderConsolidatedView();
    } else {
        summaryView.classList.add('hidden');
        storeView.classList.remove('hidden');
        renderStoreView();
    }

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
        window.lucide.createIcons();
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    loadLocalCache();
    setupEvents();
    render();
    await syncFromSupabase();
});