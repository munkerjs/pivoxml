(function () {
	'use strict';

	var config = window.VST_ORDER_DISTRICTS || {};
	var districts = config.districts || {};
	var provinceByCode = config.provinceByCode || {};

	function provinceName(stateSelect) {
		if (!stateSelect) return '';
		var code = stateSelect.value;
		if (provinceByCode[code]) return provinceByCode[code];
		var option = stateSelect.options[stateSelect.selectedIndex];
		var label = option ? option.text.trim() : '';
		return Object.keys(districts).find(function (name) { return name.toLocaleLowerCase('tr-TR') === label.toLocaleLowerCase('tr-TR'); }) || '';
	}

	function refresh(address, preserve) {
		var state = document.getElementById('_' + address + '_state');
		var city = document.getElementById('_' + address + '_city');
		if (!state || !city || city.tagName !== 'SELECT') return;

		var previous = city.value;
		var name = provinceName(state);
		var options = districts[name] || [];
		city.replaceChildren();
		var placeholder = document.createElement('option');
		placeholder.value = '';
		placeholder.textContent = config.placeholder || 'İlçe seçin…';
		city.appendChild(placeholder);
		options.forEach(function (district) {
			var option = document.createElement('option');
			option.value = district;
			option.textContent = district;
			city.appendChild(option);
		});

		if (previous && options.indexOf(previous) === -1 && preserve) {
			var saved = document.createElement('option');
			saved.value = previous;
			saved.textContent = (config.savedPrefix || 'Kayıtlı değer') + ': ' + previous;
			city.appendChild(saved);
		}
		city.value = previous && (options.indexOf(previous) !== -1 || preserve) ? previous : '';
		city.dispatchEvent(new Event('change', { bubbles: true }));
	}

	function init() {
		refresh('billing', true);
		refresh('shipping', true);
		['billing', 'shipping'].forEach(function (address) {
			var state = document.getElementById('_' + address + '_state');
			if (state) state.addEventListener('change', function () { refresh(address, false); });
		});
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
	else init();
})();
